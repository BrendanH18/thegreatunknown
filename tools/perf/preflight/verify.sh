#!/bin/bash
# Boat CPU controls only. Run after pack.sh, using the same absolute path.
set -euo pipefail
out=${1:?packed directory}
[[ "$out" = /* ]]
for path in /dev/nvidiactl /dev/nvidia0 /usr/bin/nvidia-smi /usr/local/nvidia/bin/nvidia-smi; do
  test ! -e "$path"
done
dest=${2:-"$PWD/artifacts/w4/m8-release"}
[[ "$dest" = /* ]]
mkdir -p "$dest"
test ! -e "$dest/MANIFEST"
modes=(hardware integrity revision untracked contaminated reject rehearse reject-gl rehearse-gl)
for mode in "${modes[@]}"; do
  test ! -e "$dest/results-$mode"
done
node --test tools/perf/preflight/*.test.mjs tests/m8-hardware/*.test.mjs
python3 -IB tools/perf/preflight/archive.py "$out" "$(git rev-parse HEAD)"
extracted=$(mktemp -d)
trap 'rm -rf "$extracted"' EXIT
tar -xzf "$out.tar.gz" -C "$extracted"
(
  cd "$extracted"
  sha256sum --quiet -c MANIFEST
  test -z "$(find . -type l -print -quit)"
  if grep -Eiq 'swiftshader|nvidia|\.map$|(^|/)(\.env|\.git)(/|$)' MANIFEST; then exit 1; fi
  cp MANIFEST "$dest"
  # No real hardware exists in this CPU sandbox. The sterile archive must
  # refuse it before any flight or browser launch, even with inherited hints.
  if VK_DRIVER_FILES=/mock/DO_NOT_EXPORT bash run.sh hardware; then exit 1; fi
  mv results-hardware "$dest/"
  touch untracked
  if bash run.sh hardware; then exit 1; fi
  mv results-hardware "$dest/results-untracked"
  rm untracked
  rev=$(cat revision)
  printf 'changed\n' > revision
  if bash run.sh hardware; then exit 1; fi
  mv results-hardware "$dest/results-revision"
  printf '%s\n' "$rev" > revision
  sha256sum --quiet -c MANIFEST
  printf 'corrupt\n' >> site/worlds/earth/lights-8192.bin
  if bash run.sh hardware; then exit 1; fi
  mv results-hardware "$dest/results-integrity"
)
(
  src=$(dirname "$(node -p "require('@playwright/test').chromium.executablePath()")")
  mkdir "$extracted/cpu"
  tar -xzf "$out.tar.gz" -C "$extracted/cpu"
  cd "$extracted/cpu"
  cp "$src"/{libvk_swiftshader.so,vk_swiftshader_icd.json} chrome/
  if bash run.sh hardware; then exit 1; fi
  mv results-hardware "$dest/results-contaminated"
  failed=0
  for mode in reject rehearse reject-gl rehearse-gl; do
    SECONDS=0
    status=0
    bash run.sh "$mode" || status=$?
    cp -r "results-$mode" "$dest/"
    printf '%s exit=%d seconds=%d\n' "$mode" "$status" "$SECONDS"
    if [ "$status" != 0 ]; then failed=1; fi
  done
  test "$failed" = 0
)
for mode in "${modes[@]}"; do
  (cd "$dest/results-$mode" && sha256sum -c CHECKSUMS)
done
node --input-type=module - "$dest" <<'NODE'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const results = (mode) => {
  const text = readFileSync(process.argv[2] + '/results-' + mode + '/summary.json', 'utf8')
  assert.doesNotMatch(text, /DO_NOT_EXPORT|\/home\/|\/tmp\/|--use-angle|LD_LIBRARY_PATH/)
  const r = JSON.parse(text)
  assert.equal(r.verified,false)
  return r
}
const absent = results('hardware')
assert.equal(absent.failure,'missing-icd')
assert.equal(absent.attempts, undefined)
assert.equal(results('integrity').failure,'manifest')
assert.equal(results('untracked').failure,'manifest')
assert.equal(results('revision').failure,'manifest')
assert.equal(results('contaminated').failure,'software-in-bundle')
const reject = results('reject')
assert.equal(reject.rejected,true)
assert.deepEqual(reject.attempts.map(a=>a.choice),['angle','surfaceless','angle-gl','surfaceless-gl','swiftshader'])
assert(reject.attempts.slice(0,2).every(a=>a.failure))
const full = results('rehearse')
assert.equal(full.vulkan.drivers[0].status,'cpu')
assert.equal(full.attempts[0].visible,true)
assert.equal(full.completed,true)
assert.equal(full.pixels.length,2)
assert.equal(full.sha,absent.sha)
assert.equal(full.result,'cpu-webgpu')
const refusal=results('reject-gl')
assert.equal(refusal.rejected,true)
assert.equal(refusal.result,'cpu-rejected')
assert.equal(refusal.canvas.unmasked.renderer,'software')
const gl=results('rehearse-gl')
assert.equal(gl.result,'cpu-webgl2')
assert.equal(gl.completed,true)
assert.equal(gl.sha,absent.sha)
assert.equal(gl.pixels.length,2)
for(const report of [gl,full]){
  assert.equal(report.canvas.sameCanvas,true)
  assert.equal(report.backend,report.requestedBackend)
  assert.equal(report.backend,report.canvas.backend)
  assert.equal(report.backend,report.startup.backend)
  assert.equal(report.finalCanvas.sameCanvas,true)
  assert.equal(report.inputs.length,4)
  assert.equal(report.orbit.length,3)
  assert(report.largeCopies.some(c=>c.width===8192))
  assert.equal(report.gpuDurationMs,report.timer.observedP95Ms)
  assert.equal(report.hole.completed,true)
  console.log(report.result,report.orbit,report.stages,report.inputs)
}
console.log('CPU-only checks passed', full.sha, absent.vulkan, reject.attempts, full.pixels)
NODE
for mode in rehearse rehearse-gl; do
  node tools/perf/preflight/results.mjs "$dest/results-$mode" "$(git rev-parse HEAD)" "$mode"
done
if node tools/perf/preflight/results.mjs "$dest/results-hardware" "$(git rev-parse HEAD)" hardware 2>/dev/null; then exit 1; fi
