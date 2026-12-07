#!/usr/bin/env bash
# Crawl X Layer again and redeploy. Run from cron, e.g. every 30 minutes.
set -euo pipefail
cd "$(dirname "$0")/.."
node bin/crawl.mjs --base https://tapedex.surge.sh > /tmp/tapedex-crawl.out 2> /tmp/tapedex-crawl.err
bash bin/deploy.sh
