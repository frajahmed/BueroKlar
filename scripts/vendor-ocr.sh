#!/usr/bin/env bash
# Kopiert die OCR-Dateien nach vendor/tesseract, damit die App sie selbst ausliefert (CSP erlaubt nur 'self').
set -euo pipefail

TARGET="$(cd "$(dirname "$0")/.." && pwd)/vendor/tesseract"
WORKDIR="$(mktemp -d)"
trap 'rm -rf "$WORKDIR"' EXIT

cd "$WORKDIR"
npm init -y >/dev/null
npm install --silent tesseract.js tesseract.js-core @tesseract.js-data/deu

mkdir -p "$TARGET"
cp node_modules/tesseract.js/dist/tesseract.min.js "$TARGET/"
cp node_modules/tesseract.js/dist/worker.min.js "$TARGET/"
cp node_modules/tesseract.js-core/tesseract-core*.js node_modules/tesseract.js-core/tesseract-core*.wasm "$TARGET/"
cp "$(find node_modules/@tesseract.js-data/deu -name 'deu.traineddata.gz' | head -n 1)" "$TARGET/"

echo "OCR-Dateien liegen in $TARGET"
