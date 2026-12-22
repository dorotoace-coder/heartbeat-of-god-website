"""Inspect new source lines without echoing matches into a public log."""

import re
import subprocess
import sys


def git(*args):
    return subprocess.check_output(["git", "diff", "--cached", "--no-ext-diff",
                                    "--no-textconv", "--diff-filter=ACMR", *args])


sensitive = re.compile(
    r"[\w.+-]+@(?!example\.(?:com|org|net|test)\b)[\w.-]+\.[a-z]{2,}\b"
    r"|https?://[^/\s]+/admin\b|[a-z]{20}\.supabase\.co\b"
    r"|\b(?:prj_|team_|ghp_|github_pat_|sb_secret_|[sr]k_live_|eyJ)[\w-]{12,}"
    r"|-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----"
    r"|\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b"
    r"|(?<!\w)\+(?:1|234)(?:[ ().-]*\d){10}\b",
    re.I,
)


def added_lines(patch):
    number = None
    for line in patch.splitlines():
        if line.startswith("@@ "):
            number = int(re.search(r"\+(\d+)", line)[1])
        elif number is not None and line.startswith("+"):
            yield number, line[1:]
            number += 1


def main():
    blocked = False
    for path in git("--name-only", "-z").decode().split("\0"):
        if not path:
            continue
        if path.lower().endswith((".pem", ".p12", ".key", ".dump", ".backup", ".env")):
            print(f"{path}: private artifact")
            blocked = True
            continue
        patch = git("--unified=0", "--", path).decode(errors="replace")
        if re.search(r"^Binary files ", patch, re.M) or path.startswith("public/"):
            print(f"{path}: review asset content and metadata privately before publishing")
        for number, line in added_lines(patch):
            if any(hit.group() != "info@heartbeatofgod.ca" for hit in sensitive.finditer(line)):
                print(f"{path}:{number}: review possible private data")
                blocked = True
    return int(blocked)


if __name__ == "__main__":
    sys.exit(main())
