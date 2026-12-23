#!/usr/bin/env bash
# Prints what this machine offers to the build. Usage: npm run doctor
cd "$(dirname "$0")/.." || exit 1
echo "node     $(node -v)"
echo "npm      $(npm -v)"
echo "chrome   $("${CHROME_BIN:-/usr/bin/google-chrome}" --version 2>/dev/null || echo 'not found, set CHROME_BIN')"
echo "cpus     $(nproc)"
echo "memory   $(free -h | awk '/^Mem:/ {print $7 " available of " $2}')"
exec node tools/doctor-webgl.mjs
