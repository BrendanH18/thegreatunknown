// Produce a reviewable CSV for each independent production comparison.
// node tasks/ops/whole-game/summary.mjs <ordinary|timed|holds|played> <directory> <current SHA>
// Directory entries are <setting>-{orig,last,now}<round>.json. The ordinary
// and played drivers instead put journey.json or flight.json in subdirectories.
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { argv } from 'node:process'
const [, , kind, dir, head] = argv
assert(['ordinary', 'timed', 'holds', 'played'].includes(kind))
assert(/^[0-9a-f]{40}$/.test(head))
const revisions = {
  orig: '1d4c80302094dbb777f11f4a331d0afe69cdf2db',
  last: 'c9b0e49254a99924245ca04e599e3af657da6a94',
  now: head,
}

function read(setting, key, round) {
  const name = setting + '-' + key + round
  const file =
    kind === 'ordinary'
      ? join(name, 'journey.json')
      : kind === 'played'
        ? join(name, 'flight.json')
        : name + '.json'
  const data = JSON.parse(readFileSync(join(dir, file), 'utf8'))
  assert.equal(data.revision, revisions[key], file)
  if (kind === 'played') {
    assert.equal(data.preset, setting)
    assert.equal(data.frames, 60)
    assert.match(data.renderer, /SwiftShader/)
    assert.equal(data.finished.length, 60)
    return {
      fps: data.fps,
      completionMs: data.completionMedianMs,
      p95Ms: data.completionP95Ms,
      ignitionMs: data.thrustMs,
      moonMs: data.moonMs,
    }
  }
  const [engine, preset] = setting.split('-')
  assert.equal(data.engine, engine)
  assert.equal(data.preset, preset)
  assert.equal(data.backend, engine === 'gpu' ? 'webgpu' : 'webgl2')
  assert.deepEqual(
    data.viewport,
    preset === 'high' ? { width: 960, height: 600 } : { width: 390, height: 844 },
  )
  assert.equal(data.hidden, false)
  if (kind === 'holds') {
    const { seconds, simSeconds, lost, ticksPerSecond, frames } = data.stats
    assert(seconds >= 12 && simSeconds > 0 && frames > 0)
    return { seconds, simSeconds, lost, ticksPerSecond, submissionsPerSecond: frames / seconds }
  }
  assert.equal(data.thrust, '0%')
  assert.equal(data.rate, '1×')
  if (kind === 'ordinary') {
    assert.equal(data.steps.length, 8)
    return {
      readyMs: data.activeMs,
      resumeMs: data.resumeMs,
      actionsMs: data.resumeMs - data.activeMs,
      screenshotMs: data.screenshotMs,
    }
  }
  assert.equal(data.failed, false)
  assert.deepEqual(
    data.rows.map((r) => r.value),
    ['100%', '0%', 'cockpit', 'chase', 'Paused', '1×'],
  )
  const times = data.rows.map((r) => r.observed - r.start)
  return {
    readyMs: data.ready,
    completeMs: data.elapsed,
    actionsMs: data.elapsed - data.ready,
    ignitionMs: times[0],
    cutMs: times[1],
    cockpitMs: times[2],
    chaseMs: times[3],
    pauseMs: times[4],
    resumeMs: times[5],
  }
}

const settings =
  kind === 'played' ? ['high', 'low'] : ['gl-high', 'gl-low', 'gpu-high', 'gpu-low', 'webkit-low']
function median(values) {
  const a = values.toSorted((x, y) => x - y)
  return (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2
}
const versions = ['original', 'previous', 'current']
const count = kind === 'ordinary' ? 6 : 3
const labels = versions.flatMap((v) => Array.from({ length: count }, (_, i) => v + '_' + (i + 1)))
log(['test', 'setting', 'metric', ...versions, ...labels].join(','))
for (const setting of settings) {
  // The frozen-display guard landed during the first run of the full
  // suite. Select complete, fresh comparisons and verify every build ID.
  const base =
    kind === 'ordinary'
      ? [7, 8, 9, 10, 11, 12]
      : kind === 'timed' && setting === 'gl-high'
        ? [5, 6, 7]
        : kind === 'played'
          ? [1, 2, 3]
          : [4, 5, 6]
  const candidate =
    kind === 'ordinary'
      ? [4, 5, 6, 7, 8, 9]
      : kind === 'timed'
        ? setting === 'gl-high'
          ? [2, 3, 4]
          : [1, 2, 3]
        : kind === 'played'
          ? setting === 'high'
            ? [3, 4, 5]
            : [1, 2, 3]
          : [4, 5, 6]
  const groups = [
    base.map((n) => read(setting, 'orig', n)),
    base.map((n) => read(setting, 'last', n)),
    candidate.map((n) => read(setting, 'now', n)),
  ]
  for (const metric of Object.keys(groups[0][0])) {
    const series = groups.map((samples) => samples.map((x) => x[metric]))
    const all = series.flat()
    assert(
      all.every((v) => Number.isFinite(v) && v >= 0),
      metric,
    )
    log([kind, setting, metric, ...series.map(median), ...all].join(','))
  }
}
