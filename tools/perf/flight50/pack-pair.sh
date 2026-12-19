#!/bin/bash
# Boat only. Take two verified tools/perf/hardware/pack.sh directories.
# Store common binaries just once, then reconstruct two independent runs.
set -euo pipefail
umask 077
before=${1:?baseline directory}
after=${2:?candidate directory}
out=${3:?new absolute directory}
[[ "$before" = /* && "$after" = /* && "$out" = /* && ! -e "$out" && ! -e "$out.tar.gz" ]]
[[ $(cat "$before/revision") != "$(cat "$after/revision")" ]]
for root in "$before" "$after"; do
  (
    cd "$root"
    [[ $(cat revision) =~ ^[a-f0-9]{40}$ ]]
    test -z "$(find . ! -type d ! -type f -print -quit)"
    test -z "$(find . -type f -links +1 -print -quit)"
    cmp <(find . -type f ! -path ./MANIFEST -print | LC_ALL=C sort) <(cut -c67- MANIFEST)
    sha256sum --quiet -c MANIFEST
    if grep -Eiq 'swiftshader|nvidia|libcuda|libvulkan_lvp|\.map$|/(\.git|\.env)(/|$)' MANIFEST; then exit 1; fi
  )
done
for file in profile.mjs trace.mjs timing.mjs browser.mjs driver.mjs proof.mjs hole.mjs run.sh stack.json; do
  cmp "$before/$file" "$after/$file"
done
mkdir -p "$out/after"
cp -a "$before" "$out/before"
cp "$after/MANIFEST" "$out/after/"
while read -r digest path; do
  if ! grep -Fxq "$digest  $path" "$before/MANIFEST"; then
    (cd "$after" && cp -p --parents "$path" "$out/after/")
  fi
done < "$after/MANIFEST"
cd "$out"
cat > expand.sh <<'EXPAND'
set -euo pipefail
umask 077
while read -r digest path; do
  if [ ! -f "after/$path" ]; then
    (cd before && cp -p --parents "$path" ../after/)
  fi
done < after/MANIFEST
for side in before after; do
  (cd "$side" && sha256sum --quiet -c MANIFEST)
done
EXPAND
find . -mindepth 1 -print0 | LC_ALL=C grep -zEv '^\./[A-Za-z0-9_+-][A-Za-z0-9_+.-]*(/[A-Za-z0-9_+-][A-Za-z0-9_+.-]*)*$' && exit 1
test "$(du -sb . | cut -f1)" -lt 805000000
find . -type f ! -path ./MANIFEST -print0 | LC_ALL=C sort -z | xargs -0 sha256sum > MANIFEST
sha256sum --quiet -c MANIFEST
tar --format=ustar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner -cf - . | gzip -2n > "$out.tar.gz"
test "$(stat -c %s "$out.tar.gz")" -le 268435456
gzip -t "$out.tar.gz"
sha256sum "$out.tar.gz" MANIFEST
wc -c "$out.tar.gz" MANIFEST
