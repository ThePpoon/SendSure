#!/usr/bin/env bash
# Stops what scripts/public-test.sh started (tunnel, server, stripe listen) and puts Supabase back on the
# repo's own config (localhost auth URLs). PUBLIC_TEST_KEEP_SUPABASE=1 leaves Supabase as it is.
set -uo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.local/bin:$PATH"
STATE=.public-test

for n in cloudflared server stripe; do
  if [ -f "$STATE/$n.pid" ]; then
    pid=$(cat "$STATE/$n.pid")
    if kill -0 "$pid" 2>/dev/null; then kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null; echo "stopped $n ($pid)"; fi
    rm -f "$STATE/$n.pid"
  fi
done

if [ -d "$STATE/work" ] && [ -z "${PUBLIC_TEST_KEEP_SUPABASE:-}" ]; then
  echo "restoring Supabase to the repo config (this restarts the local stack, data is kept)"
  npx supabase stop >"$STATE/supabase-stop.log" 2>&1 || true
  scripts/supabase-start.sh >"$STATE/supabase-start.log" 2>&1 && echo "Supabase back on localhost URLs" || echo "WARNING: supabase start failed, see $STATE/supabase-start.log"
fi
rm -rf "$STATE/work" "$STATE/site" "$STATE/url"
echo "done. Logs are kept in $STATE/"
