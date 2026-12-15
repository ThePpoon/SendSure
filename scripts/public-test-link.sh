#!/usr/bin/env bash
# Prints the newest sign-in (magic) link from the local mail catcher (Mailpit), rewritten to the public URL, so it
# opens from any device. Supabase builds the link with http://127.0.0.1:54321; only the host part is replaced.
#   scripts/public-test-link.sh [recipient@example.com]
set -euo pipefail
cd "$(dirname "$0")/.."
URL=$(cat .public-test/url 2>/dev/null) || { echo "public test server is not running" >&2; exit 1; }
MAILPIT=http://127.0.0.1:54324/api/v1
WHO="${1:-}"
Q=""; [ -n "$WHO" ] && Q="?query=to:$WHO"
ID=$(curl -fsS "$MAILPIT/search${Q:-?query=}" | python3 -I -c 'import json,sys; m=json.load(sys.stdin).get("messages",[]); print(m[0]["ID"] if m else "")')
[ -n "$ID" ] || { echo "no mail found" >&2; exit 1; }
curl -fsS "$MAILPIT/message/$ID" | python3 -I -c '
import json, re, sys, html
d = json.load(sys.stdin); url = sys.argv[1]
body = html.unescape((d.get("HTML") or "") + " " + (d.get("Text") or ""))
links = re.findall(r"http://127\.0\.0\.1:54321/auth/v1/verify[^\s\"<>)]*", body)
if not links: sys.exit("no sign-in link in the newest mail: " + d.get("Subject", ""))
print(links[0].replace("http://127.0.0.1:54321", url, 1))
' "$URL"
