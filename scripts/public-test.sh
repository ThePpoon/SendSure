#!/usr/bin/env bash
# Starts a public HTTPS test server for SendSure: Cloudflare quick tunnel -> ONE local port that serves the
# production site build, the API (/api) and a narrow same-origin proxy to local Supabase auth/REST.
# Stripe stays in test mode; webhooks arrive through `stripe listen`. Stop with scripts/public-test-stop.sh.
#
# Needs: Docker, cloudflared (~/.local/bin), the stripe CLI (logged in), node_modules, a filled .env.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.local/bin:$PATH"

STATE=.public-test
PORT="${PUBLIC_TEST_PORT:-8790}"
mkdir -p "$STATE"

say() { printf '\n== %s\n' "$*"; }
die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
alive() { [ -f "$STATE/$1.pid" ] && kill -0 "$(cat "$STATE/$1.pid")" 2>/dev/null; }
# Detached (own process group), so the stop script can end the whole tree.
spawn() { local name=$1; shift; setsid nohup "$@" >"$STATE/$name.log" 2>&1 </dev/null & echo $! >"$STATE/$name.pid"; }

# scripts/public-test.sh restart-server: restart only the server (for new env such as EXTENSION_ORIGINS), same URL.
if [ "${1:-}" = "restart-server" ]; then
  alive cloudflared && [ -f "$STATE/url" ] || die "public test server is not running"
  if alive server; then kill -TERM -- "-$(cat "$STATE/server.pid")" 2>/dev/null || true; sleep 1; fi
  WHSEC=$(stripe listen --print-secret 2>/dev/null) || die "stripe CLI not logged in"
  PUBLIC_URL="$(cat "$STATE/url")" PORT="$PORT" SITE_DIR="$PWD/$STATE/site" STRIPE_WEBHOOK_SECRET="$WHSEC" spawn server node_modules/.bin/tsx scripts/public-server.ts
  for _ in $(seq 1 30); do
    curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1 && { echo "server restarted on $(cat "$STATE/url")"; exit 0; }
    sleep 1
  done
  tail -8 "$STATE/server.log" >&2; die "server did not come up"
fi

for c in cloudflared stripe docker curl; do command -v "$c" >/dev/null || die "$c not found"; done
[ -f .env ] || die ".env missing"
[ -d node_modules ] || die "run npm install first"
for n in cloudflared server stripe; do alive "$n" && die "already running ($n). Run scripts/public-test-stop.sh first"; done
ss -tln | grep -q "127.0.0.1:$PORT " && die "port $PORT is in use"
grep -q '^STRIPE_SECRET_KEY=sk_test_' .env || die "STRIPE_SECRET_KEY in .env is not a test key"

say "1/6 Cloudflare quick tunnel -> http://127.0.0.1:$PORT (only this port is exposed)"
URL=""
# Cloudflare sometimes answers the account-less tunnel request with 429; wait and try again.
for attempt in 1 2 3 4 5 6; do
  spawn cloudflared cloudflared tunnel --no-autoupdate --url "http://127.0.0.1:$PORT"
  for _ in $(seq 1 45); do
    URL=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$STATE/cloudflared.log" | grep -v '^https://api\.' | head -1 || true)
    [ -n "$URL" ] && break
    alive cloudflared || break
    sleep 1
  done
  [ -n "$URL" ] && break
  grep -E 'failed|error|ERR' "$STATE/cloudflared.log" | tail -2 >&2 || true
  echo "tunnel attempt $attempt failed, retrying in $((attempt * 20)) s" >&2
  alive cloudflared && kill -TERM -- "-$(cat "$STATE/cloudflared.pid")" 2>/dev/null
  rm -f "$STATE/cloudflared.pid"
  sleep $((attempt * 20))
done
[ -n "$URL" ] || die "no tunnel URL after several attempts, see $STATE/cloudflared.log"
echo "$URL" >"$STATE/url"
echo "public URL: $URL"

say "2/6 Supabase auth: site URL and redirect URLs -> $URL (restarts the local stack, data is kept)"
# A throwaway work dir with the same project_id: supabase/config.toml in the repo is never edited.
rm -rf "$STATE/work"; mkdir -p "$STATE/work/supabase"
ln -s "$PWD/supabase/migrations" "$STATE/work/supabase/migrations"
[ -f supabase/seed.sql ] && ln -s "$PWD/supabase/seed.sql" "$STATE/work/supabase/seed.sql"
python3 -I - "$URL" <<'PY'
import re, sys
url = sys.argv[1]
s = open('supabase/config.toml').read()
s = re.sub(r'(?m)^site_url = .*$', f'site_url = "{url}/app/"', s)
s = re.sub(r'(?m)^additional_redirect_urls = .*$', f'additional_redirect_urls = ["{url}/app/", "{url}/en/app/"]', s)
open('.public-test/work/supabase/config.toml', 'w').write(s)
PY
npx supabase stop >"$STATE/supabase-stop.log" 2>&1 || true
scripts/supabase-start.sh --workdir "$STATE/work" >"$STATE/supabase-start.log" 2>&1 || { tail -5 "$STATE/supabase-start.log" >&2; die "supabase start failed"; }
echo "Supabase up with auth URLs for $URL"

say "3/6 Production build of the site (Supabase URL = the public origin)"
rm -rf "$STATE/site"
VITE_SUPABASE_URL="$URL" npm run -s site:build >"$STATE/site-build.log" 2>&1 || { tail -8 "$STATE/site-build.log" >&2; die "site build failed"; }
mv site/dist "$STATE/site"
echo "built into $STATE/site"

say "4/6 Stripe webhooks: stripe listen -> http://localhost:$PORT/api/stripe/webhook"
WHSEC=$(stripe listen --print-secret 2>/dev/null) || die "stripe CLI not logged in? run: stripe login"
[ -n "$WHSEC" ] || die "stripe listen --print-secret returned nothing"
# The events server/billing.ts handles (newer Stripe CLIs refuse to listen without an explicit list).
EVENTS="checkout.session.completed,customer.subscription.created,customer.subscription.updated,customer.subscription.deleted,customer.subscription.paused,customer.subscription.resumed,invoice.paid,invoice.payment_failed"
spawn stripe stripe listen --events "$EVENTS" --forward-to "localhost:$PORT/api/stripe/webhook"
sleep 4
alive stripe || { tail -5 "$STATE/stripe.log" >&2; die "stripe listen exited"; }

say "5/6 Server: site + API + narrow Supabase proxy on 127.0.0.1:$PORT"
PUBLIC_URL="$URL" PORT="$PORT" SITE_DIR="$PWD/$STATE/site" STRIPE_WEBHOOK_SECRET="$WHSEC" spawn server node_modules/.bin/tsx scripts/public-server.ts
for _ in $(seq 1 30); do
  curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1 && break
  alive server || { tail -8 "$STATE/server.log" >&2; die "server exited"; }
  sleep 1
done
curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null || die "server did not come up"

say "6/6 Check through the tunnel"
OK=""
for _ in $(seq 1 40); do
  curl -fsS "$URL/api/health" >/dev/null 2>&1 && { OK=1; break; }
  sleep 2
done
[ -n "$OK" ] || die "$URL/api/health not reachable yet (DNS for a new tunnel can take a minute); see $STATE/cloudflared.log"

say "Listening sockets (ss -tlnp)"
ss -tlnp 2>/dev/null | grep -vE '127\.0\.0\.(53|54):53|:631 '

cat <<MSG

  PUBLIC URL:  $URL
  Console:     $URL/app/
  Email links: http://127.0.0.1:54324 (Mailpit, this machine only)
  Stop:        scripts/public-test-stop.sh

  Only the tunnel -> 127.0.0.1:$PORT path is public. Supabase ports (54321-54327) are NOT in the tunnel,
  and are bound to 127.0.0.1 only (scripts/supabase-start.sh), so they are not reachable from your LAN either.
MSG
