$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

k6 run --env PROFILE=smoke src/performance-test.js
