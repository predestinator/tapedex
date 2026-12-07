#!/usr/bin/env bash
# No cron on this box: re-crawl and redeploy every 30 minutes until stopped.
cd "$(dirname "$0")/.."
while true; do
  bash bin/refresh.sh && echo "$(date -Is) ok" >> /tmp/tapedex-refresh.log || echo "$(date -Is) failed" >> /tmp/tapedex-refresh.log
  sleep 1800
done
