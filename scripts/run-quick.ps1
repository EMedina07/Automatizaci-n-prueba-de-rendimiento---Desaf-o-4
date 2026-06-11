$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$env:K6_WEB_DASHBOARD = "true"
$env:K6_WEB_DASHBOARD_EXPORT = "results/report.html"

k6 run --env PROFILE=quick src/performance-test.js
