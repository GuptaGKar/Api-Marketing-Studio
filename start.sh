#!/usr/bin/env bash
# Starts the studio and opens it in your browser. Close this window to stop it.
#   ./start.sh            start now
#   ./start.sh --icon     add a "Balaji Studio" icon to your apps, so you never need to type this again
cd "$(dirname "$(readlink -f "$0")")" || exit 1

# An icon starts with fewer settings than a terminal, so Node and Claude are looked up in their usual places too.
export PATH="$HOME/.local/bin:$PATH"
good_node() { node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 18) ? 0 : 1)' 2>/dev/null; }
if ! good_node; then
  for bin in $(ls -d "${NVM_DIR:-$HOME/.nvm}"/versions/node/v*/bin 2>/dev/null | sort -rV); do
    PATH="$bin:$PATH"
    good_node && break
  done
fi
stop() { echo; echo "$1"; [ -t 0 ] && read -rp "Press Enter to close."; exit 1; }
good_node || stop "Please install Node.js 22.18 or newer from https://nodejs.org first."
command -v ffmpeg >/dev/null || stop "Please install FFmpeg first: sudo apt install ffmpeg"

if [ "$1" = "--icon" ]; then
  apps="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
  mkdir -p "$apps"
  cat > "$apps/balaji-studio.desktop" <<ICON
[Desktop Entry]
Type=Application
Name=Balaji Studio
Comment=Make and post your videos
Exec="$PWD/start.sh"
Icon=$PWD/films/app-screens/icon.png
Terminal=true
Categories=AudioVideo;
ICON
  echo "Done. Open your apps and search for \"Balaji\"."
  exit 0
fi

[ -z "$1" ] || stop "Use ./start.sh to start, or ./start.sh --icon to add the icon."
PORT="$(sed -n 's/^PORT=//p' .env 2>/dev/null | tr -d '"' | tail -1)"
export PORT="${PORT:-3000}"
address="http://localhost:$PORT"
ready() { curl -sf "$address/api/auth/session" 2>/dev/null | grep -q needsPasswordSetup; }
show() { command -v xdg-open >/dev/null && xdg-open "$address" >/dev/null 2>&1; }

if ready; then
  echo "The studio is already running at $address"
  show
  exit 0
fi
[ -d node_modules ] || npm install || stop "The parts it needs could not be downloaded. Check the internet and try again."
[ -f dist/index.html ] || npm run build || stop "The studio could not be prepared."
( for _ in $(seq 60); do ready && { show; break; }; sleep 1; done ) &
echo "Balaji Studio: keep this window open while you work. Close it to stop."
npm start || stop "The studio stopped. The reason is written above."
