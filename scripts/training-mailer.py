# /// script
# requires-python = ">=3.10"
# dependencies = ["psycopg[binary]==3.2.13"]
# ///
"""Deterministic training notifications for the ministry coordinator."""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr
from urllib.parse import urlencode, urlparse


def load_env(path: str | None) -> None:
    if not path:
        return
    for line in Path(path).read_text().splitlines():
        if line.strip().startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def required(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        raise ValueError("Missing configuration: " + name)
    return value


def build_message(row: dict, sender: str, site: str) -> EmailMessage:
    if "\n" in sender or "\r" in sender:
        raise ValueError("Invalid sender")
    origin = urlparse(site)
    if origin.scheme != "https" or not origin.netloc or origin.username or origin.password:
        raise ValueError("Configure an HTTPS ministry site")
    course_link = site.rstrip("/") + "/admin?" + urlencode({"view": "training", "course": row["module_id"]})
    approved = row["kind"] == "course_approved"
    if row["kind"] not in ("course_approved", "quiz_result"):
        raise ValueError("Unrecognised notification")
    result = "Your course assessment has been approved. Congratulations!" if approved else (
        "Your saved knowledge-check result is " + str(row["correct"]) + " out of " + str(row["total"]) + "."
    )
    next_step = "Open your course to review your progress and agree your next step with your leader." if approved else (
        "If you have passed, your leader will review attendance and practical service. You can review the lessons and try again when needed."
    )
    message = EmailMessage()
    message["From"] = formataddr(("Heartbeat of God · Training", sender))
    message["To"] = row["email"]
    message["Subject"] = "Your training update"
    message["Message-ID"] = "<training-" + str(row["message_id"]) + "@" + origin.hostname + ">"
    message.set_content(
        "Hello,\n\n" + result + "\n\nCourse: " + row["title"] + "\n\n" + next_step +
        "\n\nOpen your course securely:\n" + course_link +
        "\n\nManage training emails under My welcome & journey in Pulse OS." +
        "\n\nPrepared by Gabriel, the ministry assistant, for the training team.\n"
    )
    return message


def smtp_connection():
    sender = required("HBG_EMAIL_ADDRESS")
    password = required("HBG_EMAIL_PASSWORD")
    host = os.environ.get("HBG_EMAIL_SMTP_HOST", "smtp.gmail.com")
    port = int(os.environ.get("HBG_EMAIL_SMTP_PORT", "587"))
    context = ssl.create_default_context()
    if port == 465:
        smtp = smtplib.SMTP_SSL(host, port, context=context, timeout=20)
    else:
        smtp = smtplib.SMTP(host, port, timeout=20)
        smtp.starttls(context=context)
    smtp.login(sender, password)
    return smtp


def deliver(connection, smtp, rows: list[dict], sender: str, site: str) -> dict:
    counts = {"sent": 0, "failed": 0, "cancelled": 0}
    for row in rows:
        with connection.cursor() as cursor:
            cursor.execute("select public.training_mail_can_send(%s,%s)", (row["message_id"], row["claim_id"]))
            permitted = cursor.fetchone()[0]
        outcome = "cancelled"
        if permitted:
            outcome = "failed"
            try:
                smtp.send_message(build_message(row, sender, site))
                outcome = "sent"
            except (OSError, smtplib.SMTPException, ValueError):
                # A failed SMTP response can still follow successful delivery.
                # Keep the claim terminal and require an operator to investigate.
                pass
        with connection.cursor() as cursor:
            cursor.execute("select public.training_mail_finish(%s,%s,%s)", (row["message_id"], row["claim_id"], outcome))
        counts[outcome] += 1
    return counts


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["preview", "send", "smtp-check"])
    parser.add_argument("--env-file")
    args = parser.parse_args()
    load_env(args.env_file)
    if args.action == "smtp-check":
        with smtp_connection():
            print("SMTP connection verified. No messages sent.")
        return 0
    live = args.action == "send"
    if live and os.environ.get("HBG_TRAINING_MAILER_SEND") != "1":
        raise ValueError("Training email delivery is disabled")
    import psycopg
    from psycopg.rows import dict_row
    site = os.environ.get("HBG_TRAINING_SITE_URL", "https://heartbeatofgod.ca").strip()
    sender = required("HBG_EMAIL_ADDRESS") if live else ""
    # Establish SMTP before claiming any mail, so configuration failures leave it queued.
    smtp = smtp_connection() if live else None
    try:
        with psycopg.connect(required("HBG_OPS_DSN"), autocommit=True) as connection:
            with connection.cursor(row_factory=dict_row) as cursor:
                cursor.execute("select * from public.training_due_messages(%s,%s)", (not live, 20))
                rows = cursor.fetchall()
            print(json.dumps(deliver(connection, smtp, rows, sender, site) if live else {"due": len(rows)}))
    finally:
        if smtp is not None:
            smtp.quit()
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception:
        print("Training mailer could not complete. Check its configuration and delivery log.")
        raise SystemExit(1)
