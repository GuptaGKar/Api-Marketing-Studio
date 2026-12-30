#!/usr/bin/env bash
# Puts the studio on a temporary Cloudflare link, so you can open it on your phone or anywhere else.
# The link works while this runs, changes every time, and closes by itself after 24 hours. Close this window to stop it.
cd "$(dirname "$(readlink -f "$0")")" || exit 1
export PATH="$HOME/.local/bin:$PATH"
command -v cloudflared >/dev/null || { echo "Please install cloudflared first: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/"; exit 1; }
PORT="$(sed -n 's/^PORT=//p' .env 2>/dev/null | tr -d '"' | tail -1)"
address="http://localhost:${PORT:-3000}"
log=".studio-data/share.log"
: > "$log"
chmod 600 "$log"
ready() { curl -sf "$address/api/auth/session" 2>/dev/null | grep -q needsPasswordSetup; }
if ! ready; then
  # If the studio stops, for example after an update, it is started again behind the same link.
  ( while true; do BROWSER=true DISPLAY= WAYLAND_DISPLAY= ./start.sh < /dev/null >> "$log" 2>&1; sleep 3; done ) &
  studio=$!
  for _ in $(seq 60); do ready && break; sleep 1; done
  ready || { echo "The studio could not be started. See $log"; exit 1; }
fi
# --config /dev/null: other tunnels you may have on this computer are not touched.
timeout 24h cloudflared tunnel --no-autoupdate --config /dev/null --url "$address" >> "$log" 2>&1 &
tunnel=$!
trap 'kill $tunnel $studio 2>/dev/null' EXIT INT TERM
for _ in $(seq 40); do
  link="$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$log" | head -1)"
  [ -n "$link" ] && break
  sleep 1
done
[ -n "$link" ] || { echo "Cloudflare did not give a link. See $log"; exit 1; }
echo "Your link: $link"
code="$(grep -oE 'setup code from another device: [0-9a-f]+' "$log" | tail -1 | grep -oE '[0-9a-f]+$')"
[ -n "$code" ] && echo "First time only: it asks for this setup code: $code"
wait $tunnel
