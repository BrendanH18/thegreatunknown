#!/usr/bin/env bash
set -euo pipefail

browsers=("$@")
if (( ${#browsers[@]} == 0 )); then
  browsers=(chromium webkit chrome firefox msedge)
fi

install_browsers() {
  sfw pnpm exec playwright install --with-deps "${browsers[@]}"
}

log=$(mktemp)
trap 'rm -f "$log"' EXIT
if install_browsers 2>&1 | tee "$log"; then
  exit 0
else
  status=("${PIPESTATUS[@]}")
fi

# Never retry a broken pipeline, a signal or an unexpected exit status.
if [[ ${status[1]} != 0 ]]; then exit "${status[1]}"; fi
if [[ ${status[0]} != 1 ]]; then exit "${status[0]}"; fi
node tests/ci/apt-mirror.ts "$log"
echo '::warning::apt index changed during sync. Retrying browser prerequisites once in 15 seconds.'
sleep 15
install_browsers
