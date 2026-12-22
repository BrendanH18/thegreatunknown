#!/usr/bin/env bash
set -euo pipefail

browsers=("$@")
if (( ${#browsers[@]} == 0 )); then
  browsers=(chromium webkit chrome firefox msedge)
fi

# Job 157500506216 spent 13 minutes fetching 21 MB of fonts. A trickling
# download never trips apt's timeout. Keep Azure as a fallback when the
# hosted runner already lists the main Ubuntu archive.
mirrors=/etc/apt/apt-mirrors.txt
if [[ ${RUNNER_ENVIRONMENT:-} == github-hosted && -f $mirrors ]] &&
  grep -Eq '^https?://archive\.ubuntu\.com/ubuntu/?[[:space:]]+priority:' "$mirrors" &&
  grep -Eq '^https?://azure\.archive\.ubuntu\.com/' "$mirrors"; then
  sudo sed -Ei '\|^https?://azure\.archive\.ubuntu\.com/|s/priority:[0-9]+/priority:99/' "$mirrors"
fi

install_browsers() {
  pnpm exec playwright install --with-deps "${browsers[@]}"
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
