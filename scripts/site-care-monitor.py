# /// script
# requires-python = ">=3.10"
# dependencies = ["psycopg[binary]==3.2.13"]
# ///
"""Read-only health and stale-event check for the ministry coordinator. No model or writes."""
import argparse
import importlib.util
import json
import os
from pathlib import Path
import urllib.error
import urllib.request


def check_pages(origin, opener=urllib.request.urlopen):
    results = {}
    for path, expected in [("/", "Heartbeat"), ("/login", "Opening sign in"), ("/programs", "Programs")]:
        try:
            with opener(urllib.request.Request(origin + path, headers={"User-Agent": "MinistrySiteCare/1.0"}), timeout=20) as response:
                text = response.read(2_000_000).decode("utf-8", errors="replace")
                results[path] = response.status == 200 and expected.lower() in text.lower()
        except (OSError, urllib.error.URLError):
            results[path] = False
    return results


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--env-file")
    args = parser.parse_args()
    # Share the reviewed, non-printing environment loader only; never call its sender.
    spec = importlib.util.spec_from_file_location("training_mailer", Path(__file__).with_name("training-mailer.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    module.load_env(args.env_file)
    import psycopg
    pages = check_pages("https://heartbeatofgod.ca")
    with psycopg.connect(module.required("HBG_OPS_DSN"), autocommit=True) as connection:
        with connection.cursor() as cursor:
            cursor.execute("select public.site_care_summary()")
            summary = cursor.fetchone()[0]
    print(json.dumps({"pages": pages, "event_review": summary}))
    return 0 if all(pages.values()) else 1


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception:
        print(json.dumps({"status": "check_failed", "action": "Operator should inspect connectivity and configuration"}))
        raise SystemExit(1)
