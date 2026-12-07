#!/usr/bin/env bash
# Publish web/ to surge (static). Skips the crawler's local cache.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=$(mktemp -d)
cp -r web/. "$OUT/" && rm -f "$OUT/data/verify-cache.json"
echo "tapedex.surge.sh" > "$OUT/CNAME"
surge "$OUT" tapedex.surge.sh >/dev/null
rm -rf "$OUT"
echo "deployed https://tapedex.surge.sh/"
