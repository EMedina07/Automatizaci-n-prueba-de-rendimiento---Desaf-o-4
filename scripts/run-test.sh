#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

export K6_WEB_DASHBOARD=true
export K6_WEB_DASHBOARD_EXPORT=results/report.html

k6 run src/performance-test.js
