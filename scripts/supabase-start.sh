#!/usr/bin/env bash
# `supabase start`, with every published port bound to 127.0.0.1 (and ::1) instead of all interfaces.
#
# The Supabase CLI has no bind-address setting and publishes 54321-54327 on 0.0.0.0, i.e. to your whole LAN
# (Postgres with its default password, Studio, the mail catcher...). Docker bypasses ufw, so ufw rules do not
# help. Docker's own answer is a per-network default: the CLI reuses an existing network called
# supabase_network_<project_id>, so we create it first with host_binding_ipv4/ipv6 set. `supabase stop`
# removes the network, which is why every start goes through this script. No sudo needed.
#
#   scripts/supabase-start.sh [supabase start flags, e.g. --workdir DIR]
set -euo pipefail
cd "$(dirname "$0")/.."
PROJECT=$(sed -n 's/^project_id = "\(.*\)"/\1/p' supabase/config.toml | head -1)
[ -n "$PROJECT" ] || { echo "project_id not found in supabase/config.toml" >&2; exit 1; }
NET="supabase_network_$PROJECT"

bound() { docker network inspect "$NET" --format '{{index .Options "com.docker.network.bridge.host_binding_ipv4"}}' 2>/dev/null || true; }

if [ "$(bound)" != "127.0.0.1" ]; then
  # Missing, or created by a plain `supabase start` (ports on all interfaces): stop the stack, recreate the network.
  npx supabase stop >/dev/null 2>&1 || true
  docker network rm "$NET" >/dev/null 2>&1 || true
  docker network create --driver bridge \
    -o com.docker.network.bridge.host_binding_ipv4=127.0.0.1 \
    -o com.docker.network.bridge.host_binding_ipv6=::1 \
    --label "com.supabase.cli.project=$PROJECT" --label "com.docker.compose.project=$PROJECT" \
    "$NET" >/dev/null
fi
exec npx supabase start "$@"
