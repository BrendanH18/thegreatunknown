import assert from 'node:assert/strict'

const max = (a, value) => Math.max(...a.map((r, i) => value(r, a[i - 1] ?? r, a[a.length - 1 - i])))
const delta = (a, b) => Math.hypot(a.dx - b.dx, a.dy - b.dy)
const color = (a, b) => Math.max(...a.rgb.map((v, i) => Math.abs(v - b.rgb[i])))
const centered = ({ dx, dy, error }, limit) =>
  Number.isFinite(dx) &&
  Number.isFinite(dy) &&
  Number.isFinite(error) &&
  Math.abs(Math.hypot(dx, dy) - error) < 1e-9 &&
  error < limit

function summarize(rows, backend) {
  const frames = rows.length
  const timing = (k) => {
    const a = rows
      .slice(k === 'interval' ? 1 : 0)
      .map((r) => r[k])
      .sort((a, b) => a - b)
    assert.ok(a.every((v) => Number.isFinite(v) && v >= 0))
    return [a[Math.floor(a.length / 2)], a[Math.ceil(a.length * 0.95) - 1], a.at(-1)]
  }
  for (const [i, r] of rows.entries()) {
    assert.equal(r.backend, backend)
    assert.equal(r.seed, 1)
    assert.equal(r.draws, i + (r.h ? 2 : 1))
    assert.ok(
      centered(r.plate, 0.8) &&
        Number.isFinite(r.localError) &&
        Number.isFinite(r.plate.sizeError) &&
        r.plate.sizeError < 1.6 &&
        r.plate.holes === 0,
      JSON.stringify(r),
    )
  }
  const jitter = max(rows, (r, p) => delta(r.plate, p.plate))
  const local = max(rows, (r) => r.localError)
  assert.ok(jitter < 1.45 && local < (rows[0].h ? 0.00005 : 0.0003))
  return {
    frames,
    rebases: rows.at(-1).rebases,
    local,
    jitter,
    error: max(rows, (r) => r.plate.error),
    submit: timing('submitMs'),
    interval: timing('interval'),
  }
}

function groundProof(rows, trials, requireArc) {
  const near = rows.filter((r) => r.h <= 10.1)
  assert.deepEqual(
    near.map((r) => r.h),
    [10, 10.003, 10.02, 10.1, 10.1, 10.02, 10.003, 10],
  )
  const patches = near.map((r) => r.ground)
  for (const [i, p] of patches.entries()) {
    assert.equal(p.unexpected, 0, 'ground contrast outside C1205 envelope')
    if (!requireArc)
      assert.equal(p.arc, 0, `polar arc on ${i < 4 ? 'outbound' : 'inbound'} ${near[i].h} m`)
    assert.ok(
      p.sampled > 6000 && p.peak <= 34 && p.background < 8 && p.arc <= 130,
      JSON.stringify(p),
    )
    if (p.arc)
      assert.ok(p.sectors >= 3 && p.meanRadius >= 0.55 && p.meanRadius <= 0.67, JSON.stringify(p))
  }
  if (requireArc) {
    for (const p of [patches[0], patches.at(-1)])
      assert.ok(p.arc >= 50 && p.peak >= 20, 'missing historical 10 m arc')
  }
  const cases = new Set()
  for (const { offset, rgb, dx, dy, length, thickness, unexpected } of trials) {
    assert.ok(unexpected >= length * thickness, 'missed ground fault')
    cases.add([offset, rgb, dx, dy, length, thickness].join())
  }
  assert.equal(cases.size, 144)
  return {
    finding: patches.some((p) => p.arc) ? 'polar contrast (C1205)' : 'no excursion above threshold',
    arcs: patches.map((p) => p.arc),
    controls: cases.size,
    outbound: patches[0],
    inbound: patches.at(-1),
    peak: max(patches, (p) => p.peak),
    background: max(patches, (p) => p.background),
  }
}

export function check({ rows, control, orbit, seed }, backend, { requireArc = false } = {}) {
  assert.equal(rows.length, 679)
  assert.equal(orbit.length, 49)
  const sweep = summarize(rows, backend)
  const coast = summarize(orbit, backend)
  assert.equal(seed, 1)
  assert.ok(
    control.shift.plate.error > 2 &&
      control.depth.plate.blue > 1000 &&
      control.seam.plate.holes > 60,
  )
  for (const [i, r] of orbit.entries()) {
    assert.equal(r.ms, i * 12.5)
    const epoch = 21074220 + Math.max(0, i / 80 - 1 / 60)
    assert.ok(Math.abs(r.time - epoch) < 5e-9)
    assert.equal(r.tick, Math.floor(i * 0.75))
    assert.equal(r.alpha, (i * 0.75) % 1)
    assert.equal(r.frame, i >= 16 && i < 32 ? 'sun' : 'earth')
    assert.ok(
      Number.isFinite(r.positionError) &&
        Number.isFinite(r.timeError) &&
        r.positionError < 0.00001 &&
        r.timeError < 5e-9,
    )
  }
  const mid = (rows.length - 1) / 2
  assert.equal(rows[0].h, 10)
  assert.equal(rows[mid].h, 149597870700)
  assert.ok(rows.some((r) => r.h === 384400000))
  assert.ok(sweep.rebases > 400)
  const loading = rows.findIndex((r) => r.maps === 'loading')
  assert.ok(
    loading > mid && rows[loading - 1].maps === 'disposed' && rows[loading + 1].maps === 'ready',
  )
  assert.ok(rows[loading - 1].earthDetail === 'none' && rows[loading].earthDetail === 'compact')
  assert.ok(rows[loading].px >= 4 && rows[loading].px <= 4.2)
  for (const [i, r] of rows.entries()) {
    assert.equal(r.time, 42 + i / 60)
    const other = rows[2 * mid - i]
    assert.equal(r.h, other.h)
    // A cold return can retain the disc through 4 px, then draw a loading globe.
    if (r.px > 4.2 || r.px < 3) assert.ok(color(r, other) <= 2)
    if (r.marker) assert.ok(delta(r.marker, other.marker) <= 0.5)
    assert.equal(r.frame, r.h < 5000 ? 'local/earth/0' : r.h < 3e8 ? 'earth' : 'sun')
    assert.ok(!i || i > mid || (r.h > rows[i - 1].h && r.h / rows[i - 1].h < 1.12))
    assert.ok(r.gaps === 0 && r.rgb[2] > 80, JSON.stringify(r))
    if (r.marker)
      assert.ok(
        centered(r.marker, 0.9) &&
          Number.isFinite(r.marker.sizeError) &&
          r.marker.sizeError < 1.7 &&
          !r.marker.holes,
        JSON.stringify(r),
      )
    if (r.globe)
      assert.ok(
        centered(r.globe, 2) && Math.abs(r.globe.span - 2 * Math.max(1.1, r.px)) < 3.5,
        JSON.stringify(r),
      )
  }
  const markers = rows.filter((r) => r.marker)
  assert.ok(markers.length >= 40)
  // Test actual centre RGB through the transition in each direction.
  // A hard cut would skip the intermediate colours even with both draws present.
  const fade = rows.filter((r) => r.px >= 2.8 && r.px <= 10.5)
  for (const leg of [rows.slice(0, mid), rows.slice(mid).reverse()]) {
    const band = leg.filter((r) => r.px > 4.2 && r.px < 9.9)
    assert.ok(band.length >= 45 && band.every((r) => r.details === 2 && r.points === 1))
    assert.ok(band.filter((r) => r.rgb[0] > 105 && r.rgb[0] < 140 && r.rgb[2] > 175).length >= 9)
    assert.ok(band[0].rgb[0] - band.at(-1).rgb[0] > 40)
  }
  const step = max(fade, color),
    drift = max(rows, (r, p, s) => color(r, s))
  const plateReturn = max(rows, (r, p, s) => delta(r.plate, s.plate))
  const globeReturn = max(rows, (r, p, s) => (r.globe ? delta(r.globe, s.globe) : 0))
  assert.ok(
    step < 45 && drift < 45 && plateReturn <= 0.5 && globeReturn <= 1,
    JSON.stringify({ step, drift, plateReturn, globeReturn }),
  )
  return {
    sweep,
    coast,
    ground: groundProof(rows, control.ground, requireArc),
    coldRadius: rows[loading].px,
    markers: markers.length,
    markerError: max(markers, (r) => r.marker.error),
    globeError: max(rows, (r) => r.globe?.error ?? 0),
    positionError: max(orbit, (r) => r.positionError),
    step,
    drift,
    plateReturn,
    globeReturn,
  }
}
