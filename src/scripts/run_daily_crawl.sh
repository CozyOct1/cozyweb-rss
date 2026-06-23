#!/bin/bash
# Daily crawl script for NetEase Smart articles.
# Runs at Beijing time 08:00 via crontab, crawling articles from the last 24 hours.
# Logs are written to src/crawler/data/crawl_cron.log with rotation.

set -euo pipefail

PROJECT_ROOT="/data/workspace/cozyweb-homepage"
UV="/home/ubuntu/.local/bin/uv"
LOG_DIR="${PROJECT_ROOT}/src/crawler/data"
LOG_FILE="${LOG_DIR}/crawl_cron.log"

# Ensure uv is in PATH for crontab environment
export PATH="/home/ubuntu/.local/bin:${PATH:-}"

# Rotate log if it exceeds 5MB
if [ -f "$LOG_FILE" ]; then
    size=$(stat -c%s "$LOG_FILE" 2>/dev/null || echo 0)
    if [ "$size" -gt 5242880 ]; then
        mv "$LOG_FILE" "${LOG_FILE}.old"
    fi
fi

echo "=== Crawl started at $(date '+%Y-%m-%d %H:%M:%S %Z') ===" >> "$LOG_FILE"

cd "$PROJECT_ROOT"

# Run the crawler: --hours 24 for last 24h, --seed-source both for HTML+JSONP
$UV run python src/crawler/crawl_netease_smart_daily.py \
    --hours 24 \
    --seed-source both \
    --pages 2 \
    >> "$LOG_FILE" 2>&1

EXIT_CODE=$?
echo "=== Crawl finished at $(date '+%Y-%m-%d %H:%M:%S %Z') with exit code ${EXIT_CODE} ===" >> "$LOG_FILE"
exit $EXIT_CODE