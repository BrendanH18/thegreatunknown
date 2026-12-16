#!/bin/bash
# Run once per mode in a fresh extraction. A killed process must never
# leave a stale successful report or raw browser diagnostics behind.
set -euo pipefail
SECONDS=0
export PATH=/usr/bin:/bin
unset LD_PRELOAD LD_LIBRARY_PATH
umask 077
case "${1:-}" in
  hardware|reject|rehearse|reject-gl|rehearse-gl) ;;
  *) exit 2 ;;
esac
out="results-$1"
mkdir "$out"
temp=
finish() {
  if [ -n "$temp" ]; then rm -rf "$temp"; fi
  rm -f "$out/pending"
  (cd "$out" && {
    for file in summary.json flight.json orbit.png burn.png hole.png; do
      if [ -f "$file" ]; then sha256sum "./$file"; fi
    done
  } > CHECKSUMS)
}
trap finish EXIT
result=cpu-incomplete
if [ "$1" = hardware ]; then result=hardware-refused; fi
printf '{"schema":2,"mode":"%s","result":"%s","verified":false,"gpuDurationMs":null,"failure":"manifest"}\n' "$1" "$result" > "$out/summary.json"
test -z "$(find . ! -type d ! -type f -print -quit)"
test -z "$(find . -type f -links +1 -print -quit)"
timeout --kill-after=1s 20s sha256sum --quiet -c MANIFEST >/dev/null 2>&1
read -r rev < revision
[[ "$rev" =~ ^[0-9a-f]{40}$ ]]
failure() {
  printf '{"schema":2,"sha":"%s","mode":"%s","result":"%s","verified":false,"gpuDurationMs":null,"failure":"%s"}\n' "$rev" "$1" "$result" "$2" > "$out/summary.json"
}
if [ "$1" = hardware ]; then
  failure "$1" software-in-bundle
  test ! -e chrome/libvk_swiftshader.so
  test ! -e chrome/vk_swiftshader_icd.json
  failure "$1" manifest
  # The sealed hardware extraction must contain exactly the inventoried files.
  cmp -s <(find . -path "./$out" -prune -o -type f ! -path ./MANIFEST -print | LC_ALL=C sort) <(cut -c67- MANIFEST)
fi
failure "$1" startup
temp=$(mktemp -d /tmp/flight.XXXXXXXXXX)
remaining=$((175 - SECONDS))
test "$remaining" -gt 0
env -i PATH=/usr/bin:/bin HOME="$temp" LD_LIBRARY_PATH="$PWD/lib" \
  /usr/bin/timeout --kill-after=2s "${remaining}s" ./node profile.mjs "$1" >/dev/null 2>&1
