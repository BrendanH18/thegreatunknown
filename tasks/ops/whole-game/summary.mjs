// Produce a reviewable CSV for each independent production comparison.
// node tasks/ops/whole-game/summary.mjs TEST DIRECTORY SHA BOAT ORDER.csv LOG [LOG...]
// Each source round has a name like gl-high-orig1. The ordinary, pilot
// and played drivers put journey.json or flight.json in subdirectories.
import assert from 'node:assert/strict'
import { log } from 'node:console'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { argv } from 'node:process'
const [, , kind, dir, head, host, orderFile, ...logs] = argv
assert(['ordinary', 'pilot', 'timed', 'holds', 'played'].includes(kind))
assert(/^[0-9a-f]{40}$/.test(head))
assert(host && orderFile && logs.length)
const journey = kind === 'ordinary' || kind === 'pilot'
const revisions = {
  orig: '1d4c80302094dbb777f11f4a331d0afe69cdf2db',
  last: 'c9b0e49254a99924245ca04e599e3af657da6a94',
  now: head,
}
assert.equal(new Set(Object.values(revisions)).size, 3)

function load(name) {
  const file = journey
    ? join(name, 'journey.json')
    : kind === 'played'
      ? join(name, 'flight.json')
      : name + '.json'
  return JSON.parse(readFileSync(join(dir, file), 'utf8'))
}
const records = new Map()
let pending
let lastEnd = ''
for (const path of logs) {
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const match = /^(BEGIN|PASS|FAIL) (\S+) ((?:orig|last|now)\d+)(?: (\d\d:\d\d:\d\d))?$/.exec(
      line,
    )
    if (!match) continue
    const [, action, setting, source, at] = match
    const name = setting + '-' + source
    if (action === 'BEGIN') {
      assert(!pending && !records.has(name) && at >= lastEnd, line)
      pending = { name, at, setting, source }
    } else {
      assert(pending?.name === name && action === 'PASS' && at >= pending.at, line)
      const { revision, browser } = load(name)
      assert(revision && browser)
      records.set(name, { ...pending, finish: at, revision, browser })
      lastEnd = at
      pending = null
    }
  }
}
assert(!pending)
for (const file of readdirSync(dir)) assert(records.has(file.replace(/\.json$/, '')), file)
const matched = new Map()
function read(setting, key, round) {
  const file = setting + '-' + key + round
  const record = records.get(file)
  assert(record && !record.selected, file)
  record.selected = true
  const data = load(file)
  assert.equal(data.revision, revisions[key], file)
  const setup = [data.browser, data.renderer]
  if (!matched.has(setting)) matched.set(setting, setup)
  assert.deepEqual(setup, matched.get(setting))
  const size = setting.endsWith('high') ? [960, 600] : [390, 844]
  if (kind === 'played') {
    assert.equal(data.preset, setting)
    assert.equal(data.frames, 60)
    assert.match(data.renderer, /SwiftShader/)
    assert.equal(data.finished.length, 60)
    assert.deepEqual([data.width, data.height], size)
    assert.equal(data.clickTiming, 'capture-to-enabled')
    const { times, ms, finished, frames } = data
    assert.equal(times.length, frames)
    assert(times.every((t, i) => t >= (times[i - 1] ?? 0) && t <= ms))
    assert(finished.every((t, i) => t >= 0 && t + times[i] <= ms + 1e-6))
    assert.equal(data.fps, (1000 * frames) / ms)
    const sorted = finished.toSorted((a, b) => a - b)
    assert.equal(data.completionMedianMs, sorted[Math.ceil(frames * 0.5) - 1])
    assert.equal(data.completionP95Ms, sorted[Math.ceil(frames * 0.95) - 1])
    return {
      readyMs: data.readyMs,
      fps: data.fps,
      completionMs: data.completionMedianMs,
      p95Ms: data.completionP95Ms,
      ignitionMs: data.thrustMs,
      moonMs: data.moonMs,
      returnToMoonMs: data.returnToMoonMs,
      burnPlanMs: data.burnPlanMs,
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
    const { seconds, simSeconds, lost, ticksPerSecond, frames, interim } = data.stats
    assert(seconds >= 12 && simSeconds > 0 && frames > 0)
    assert.deepEqual(
      data.keys.map((k) => k.edge),
      ['keydown', 'keyup'],
    )
    const rows = data.rows.filter((r) => r.thrust === '100%' && r.at < data.keys[1].at)
    const a = rows[0],
      b = rows.at(-1)
    assert(a.at >= data.keys[0].at && a.fuel !== b.fuel && rows.every((r) => r.rate === '1×'))
    assert.equal(seconds, (b.at - a.at) / 1000)
    assert.equal(simSeconds, (b.ticks - a.ticks) / 60)
    assert.equal(ticksPerSecond, (b.ticks - a.ticks) / seconds)
    assert.equal(lost, b.dropped - a.dropped)
    assert.equal(frames, b.draws - a.draws)
    assert.equal(interim, b.interim - a.interim)
    const gap = Math.max(...rows.slice(1).map((r, i) => r.at - rows[i].at)) / 1000
    assert(Math.abs(simSeconds + lost - seconds) <= gap, file)
    return {
      seconds,
      simSeconds,
      lost,
      ticksPerSecond,
      submissionsPerSecond: frames / seconds,
      interim,
    }
  }
  assert.equal(data.thrust, '0%')
  assert.equal(data.rate, '1×')
  if (journey) {
    assert.deepEqual(
      data.steps.map((s) => s.step),
      ['burn', 'cut', 'cockpit', 'chase', 'chart', 'return', 'pause', 'resume'],
    )
    let elapsed = data.activeMs
    assert(Number.isFinite(elapsed) && elapsed > 0)
    for (const step of data.steps) {
      assert(Number.isFinite(step.elapsedMs) && step.elapsedMs > elapsed)
      elapsed = step.elapsedMs
    }
    assert(elapsed <= data.resumeMs)
    if (kind === 'ordinary') assert(data.resumeMs < data.screenshotMs)
    else assert(data.flightReadyMs > 0 && data.flightReadyMs <= data.activeMs + 10)
    return {
      readyMs: data.activeMs,
      resumeMs: data.resumeMs,
      actionsMs: data.resumeMs - data.activeMs,
      ...(kind === 'ordinary'
        ? { screenshotMs: data.screenshotMs }
        : { flightReadyMs: data.flightReadyMs }),
    }
  }
  assert.equal(data.failed, false)
  assert.deepEqual(
    data.rows.map((r) => r.value),
    ['100%', '0%', 'cockpit', 'chase', 'Paused', '1×'],
  )
  const times = data.rows.map((r) => r.observed - r.start)
  for (const [i, row] of data.rows.entries()) {
    const prior = data.rows[i - 1]
    assert(
      row.index > (prior?.index ?? 0) &&
        row.start >= (prior?.observed ?? 0) &&
        row.draw >= row.start &&
        row.observed >= row.draw &&
        row.index <= data.draws,
    )
  }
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
function rounds(setting) {
  const first = [1, 2, 3]
  const second = [4, 5, 6]
  if (kind === 'ordinary')
    return [
      [7, 8, 9, 10, 11, 12],
      [4, 5, 6, 7, 8, 9],
    ]
  if (kind === 'pilot') return [first, first]
  if (kind === 'holds') return [second, second]
  if (kind === 'played') return [first, setting === 'high' ? [3, 4, 5] : first]
  return setting === 'gl-high'
    ? [
        [5, 6, 7],
        [2, 3, 4],
      ]
    : [second, first]
}

// The full-detail WebGL2 series is unpaired. For the other tests the
// three builds must have run together, even where their suffixes differ.
function checkOrder(setting, base, candidate) {
  if (kind === 'played') return
  const slots = [...records.values()].filter((r) => r.selected && r.setting === setting)
  const orders = new Set()
  for (const [i, round] of base.entries()) {
    const group = slots.slice(i * 3, i * 3 + 3).map((r) => r.source)
    assert.deepEqual(group.toSorted(), ['last' + round, 'now' + candidate[i], 'orig' + round])
    orders.add(group.map((id) => id.replace(/\d+$/, '')).join(' '))
  }
  assert.equal(orders.size, base.length)
}
function median(values) {
  const a = values.toSorted((x, y) => x - y)
  return (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2
}
const versions = ['original', 'previous', 'current']
const count = kind === 'ordinary' ? 6 : 3
const labels = versions.flatMap((v) => Array.from({ length: count }, (_, i) => v + '_' + (i + 1)))
log(
  ['test', 'setting', 'metric', ...versions, ...versions.map((v) => v + '_rounds'), ...labels].join(
    ',',
  ),
)
for (const setting of settings) {
  // The frozen-display guard landed during the first run of the full
  // suite. Select complete, fresh comparisons and verify every build ID.
  const [base, candidate] = rounds(setting)
  const groups = [
    base.map((n) => read(setting, 'orig', n)),
    base.map((n) => read(setting, 'last', n)),
    candidate.map((n) => read(setting, 'now', n)),
  ]
  checkOrder(setting, base, candidate)
  for (const metric of Object.keys(groups[0][0])) {
    const series = groups.map((samples) => samples.map((x) => x[metric]))
    const all = series.flat()
    assert(
      all.every((v) => Number.isFinite(v) && v >= 0),
      metric,
    )
    log(
      [
        kind,
        setting,
        metric,
        ...series.map(median),
        base.join(' '),
        base.join(' '),
        candidate.join(' '),
        ...all,
      ].join(','),
    )
  }
}
const order = ['test,host,setting,source,start_utc,end_utc,revision,browser,decision']
for (const r of records.values()) {
  const version = r.source.replace(/\d+$/, '')
  if (!r.selected) {
    // The only excluded candidate is the integration before the display cap.
    assert.notEqual(r.revision, head, r.name)
    const expected =
      version === 'now' ? '15aaad0677d4809d8fa89409688a70217829e0a1' : revisions[version]
    assert.equal(r.revision, expected, r.name)
  }
  const why = r.selected
    ? 'included'
    : version === 'now'
      ? 'pre-cap runtime'
      : Number(r.source.slice(version.length)) <= 3 && kind !== 'holds'
        ? 'earlier baseline'
        : 'pre-cap comparison'
  order.push(
    [kind, host, r.setting, r.source, r.at, r.finish, r.revision, r.browser, why].join(','),
  )
}
writeFileSync(orderFile, order.join('\n') + '\n')
