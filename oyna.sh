#!/bin/sh
set -eu
cd "$(dirname "$0")"
if command -v python3 >/dev/null 2>&1; then
  echo "Oyunu tarayıcıda açın: http://127.0.0.1:8123/"
  echo "Durdurmak için Ctrl+C."
  exec python3 -m http.server 8123 --bind 127.0.0.1
elif command -v node >/dev/null 2>&1; then
  exec node sunucu.js
else
  echo "Python 3 veya Node.js gerekiyor." >&2
  exit 1
fi
