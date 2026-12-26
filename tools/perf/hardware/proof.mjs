import { readdirSync, statSync } from 'node:fs'

export const software =
  /swiftshader|software|llvmpipe|lavapipe|softpipe|swrast|warp|microsoft basic|virtualbox|virgl/i
const mixed = /\b(amd|intel|radeon|mesa|apple|qualcomm|vmware)\b/i

export function adapterVendor(adapter) {
  const text = adapter.description + ' ' + adapter.architecture
  return /^nvidia$/i.test(adapter.vendor) && !mixed.test(text) && !software.test(text)
    ? 'nvidia'
    : 'other'
}

// Raw driver strings never leave this classifier. Chromium's ANGLE wrapper
// exposes the physical vendor in parentheses on Linux.
export function identity(vendor, renderer) {
  const classify = (s, match) =>
    !s
      ? 'missing'
      : software.test(s)
        ? 'software'
        : !mixed.test(s) && match.test(s)
          ? 'nvidia'
          : 'other'
  return {
    vendor: classify(
      vendor,
      /^(?:Google Inc\. \(NVIDIA(?: Corporation)?\)|NVIDIA(?: Corporation)?)$/i,
    ),
    renderer: classify(renderer, /^ANGLE \(NVIDIA(?: Corporation)?, Vulkan [^,]*\bNVIDIA\b.+\)$/i),
  }
}

function clean(gl) {
  return gl?.vendor === 'nvidia' && gl.renderer === 'nvidia'
}

export function supported(info) {
  // CDP sometimes supplies a single 0:0 placeholder under headless Vulkan.
  // Accept that as unknown only with the independent device file proof.
  const d = info?.devices?.[0]
  return (
    !!d &&
    info.devices.length === 1 &&
    ((d.vendorId === 0 && d.deviceId === 0) || (d.vendorId === 0x10de && d.deviceId > 0)) &&
    clean(info.stack) &&
    info.gl === 'nvidia' &&
    info.webgl === 'enabled' &&
    (!info.webgl2 || info.webgl2 === 'enabled')
  )
}

// Link a single CDP GPU process to actual Linux NVIDIA control and card
// character devices. Do not read descriptor contents or export PIDs/paths.
export async function gpuProcess(browser) {
  const session = await browser.newBrowserCDPSession()
  try {
    const { processInfo } = await session.send('SystemInfo.getProcessInfo')
    const list = processInfo.filter((p) => p.type.toLowerCase() === 'gpu')
    if (list.length !== 1 || !Number.isSafeInteger(list[0].id) || list[0].id <= 0) return null
    const { id, cpuTime } = list[0]
    const dir = '/proc/' + id + '/fd/'
    const devices = new Set()
    try {
      for (const entry of readdirSync(dir)) {
        try {
          const stat = statSync(dir + entry)
          if (stat.isCharacterDevice() && Math.floor(stat.rdev / 256) === 195)
            devices.add(stat.rdev % 256)
        } catch {
          // Descriptors can close between listing and stat.
        }
      }
    } catch {
      // Missing process access cannot substantiate acceleration.
    }
    const cards = [...devices].filter((n) => n < 254)
    return { id, cpuTime, control: devices.has(255), card: cards.length === 1 ? cards[0] : null }
  } finally {
    await session.detach()
  }
}

export function processEvidence(before, after) {
  const stable =
    !!before &&
    !!after &&
    Number.isSafeInteger(before.id) &&
    before.id > 0 &&
    before.id === after.id
  const cpuAdvanced =
    stable &&
    Number.isFinite(before.cpuTime) &&
    Number.isFinite(after.cpuTime) &&
    before.cpuTime >= 0 &&
    after.cpuTime > before.cpuTime
  const bound =
    stable &&
    before.control === true &&
    after.control === true &&
    Number.isInteger(before.card) &&
    before.card >= 0 &&
    before.card < 254 &&
    before.card === after.card
  return { stable, cpuAdvanced, bound }
}

export function flightGL(start, end, graphics, finalGraphics, process, adapters) {
  return (
    adapters.length === 0 &&
    process.stable &&
    process.cpuAdvanced &&
    process.bound &&
    supported(graphics) &&
    supported(finalGraphics) &&
    graphics.devices[0].deviceId === finalGraphics.devices[0].deviceId &&
    [start, end].every(
      (s) =>
        s?.backend === 'webgl2' &&
        s.sameCanvas === true &&
        s.live === true &&
        s.mixed === false &&
        clean(s.unmasked),
    )
  )
}

// Node monotonic time, sampled before navigation and between the two
// measured input boundaries. Require more than a persistent idle workload.
export function activity(samples, start, first, last) {
  if (![start, first, last].every(Number.isFinite) || !(start < first && first < last)) return null
  if (
    samples.some(
      ({ at, busy, used }, i) =>
        !Number.isFinite(at) ||
        !Number.isInteger(busy) ||
        busy < 0 ||
        busy > 100 ||
        !Number.isSafeInteger(used) ||
        used < 0 ||
        (i && (at <= samples[i - 1].at || at - samples[i - 1].at > 1000)),
    )
  )
    return null
  const idle = samples.filter((s) => s.at < start)
  const load = samples.filter((s) => s.at >= first && s.at <= last)
  if (
    idle.length < 4 ||
    load.length < 2 ||
    idle.at(-1).at - idle[0].at < 500 ||
    start - idle.at(-1).at > 1000 ||
    load[0].at - first > 1000 ||
    last - load.at(-1).at > 1000
  )
    return null
  const idleBusy = Math.max(...idle.map((s) => s.busy))
  const idleMiB = Math.max(...idle.map((s) => s.used))
  const raised = load.filter((s) => s.busy > idleBusy && s.used > idleMiB)
  return {
    idleBusy,
    idleMiB,
    idleCount: idle.length,
    activeCount: load.length,
    increased: raised.length,
    verified: raised.length >= 2 && raised.at(-1).at - raised[0].at >= 150,
  }
}

export function timedInput(events) {
  if (events.length !== 4) return false
  return events.every(
    (e, i) =>
      e.stage === ['first', 'coast', 'second', 'cut'][i] &&
      e.down === (i % 2 === 0) &&
      e.trusted === true &&
      Number.isFinite(e.stamp) &&
      e.stamp >= 0 &&
      e.stamp <= e.at + 1 &&
      (!i || e.stamp > events[i - 1].stamp) &&
      Number.isFinite(e.at) &&
      Number.isFinite(e.hud) &&
      e.at >= 0 &&
      e.hud >= e.at &&
      (!i || e.at > events[i - 1].hud),
  )
}

// Base levels are delivered as bounded row transfers. Validate the ordered
// offsets as well as byte totals so a duplicate slice cannot mask a hole.
export function earthRows(uploads) {
  return [
    [4096, 4],
    [4096, 1],
    [2048, 4],
    [8192, 4],
    [8192, 1],
  ].map(([width, bpp]) => {
    let rows = 0
    for (const t of uploads) {
      if (
        t.mip !== 0 ||
        t.width !== width ||
        t.bytes !== width * t.height * bpp ||
        !['writeTexture', 'texSubImage2D'].includes(t.name)
      )
        continue
      if (t.y !== rows || !(Number.isSafeInteger(t.height) && t.height > 0)) return null
      rows += t.height
    }
    return rows === width / 2 ? { width, bpp, rows } : null
  })
}
