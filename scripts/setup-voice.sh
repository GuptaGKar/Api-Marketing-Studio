#!/usr/bin/env bash
# Installs the free offline Hindi voices (Kokoro, Apache-2.0) inside .studio-data/tools/voice.
# Nothing is installed system-wide. Run again at any time; finished steps are skipped.
set -euo pipefail
cd "$(dirname "$0")/.."

DIR=".studio-data/tools/voice"
BASE="https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
mkdir -p "$DIR"

if [ ! -x "$DIR/venv/bin/python" ]; then
  echo "1/3 Creating a private Python environment..."
  python3 -m venv "$DIR/venv"
fi
echo "2/3 Installing the voice engine (about 1 minute)..."
"$DIR/venv/bin/pip" install --quiet --disable-pip-version-check -r tools/voice/requirements.txt

fetch() { # name url sha256
  if [ -f "$DIR/$1" ] && echo "$3  $DIR/$1" | sha256sum --check --status; then return; fi
  echo "    Downloading $1..."
  curl --fail --location --progress-bar --output "$DIR/$1.part" "$2"
  echo "$3  $DIR/$1.part" | sha256sum --check --status || { echo "Download of $1 is damaged. Please run this again."; rm -f "$DIR/$1.part"; exit 1; }
  mv "$DIR/$1.part" "$DIR/$1"
}
echo "3/3 Getting the voice model (about 120 MB)..."
fetch kokoro.int8.onnx "$BASE/kokoro-v1.0.int8.onnx" 6e742170d309016e5891a994e1ce1559c702a2ccd0075e67ef7157974f6406cb
fetch voices.bin "$BASE/voices-v1.0.bin" bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d
echo "Hindi voices are ready."
