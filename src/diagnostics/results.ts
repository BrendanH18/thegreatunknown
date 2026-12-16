import { exportReport, interruptions, score, type Evidence } from './report'

function value(n: number, unit = '') {
  const round = [' fps', ' Hz', ' Mbit/s'].includes(unit) ? Math.floor : Math.ceil
  return n < 0 ? 'unknown' : round(n * 1000) / 1000 + unit
}

function terrainTiming(ms: number) {
  return value(ms, ' ms') + (ms > 50 ? ' · over 50 ms' : '')
}

/** Archives are never converted, scored, merged or offered for export.
 * Show only closed scenario names and numeric observations, never file text. */
export function archiveSummary(input: unknown) {
  if (
    !input ||
    typeof input !== 'object' ||
    !('scenarioVersion' in input) ||
    input.scenarioVersion !== 1 ||
    !('scenario' in input) ||
    typeof input.scenario !== 'string' ||
    !['startup', 'native', 'high', 'low', 'terrain', 'heap'].includes(input.scenario) ||
    !('result' in input)
  )
    return ''
  const result = input.result
  const prefix = ' Unverified ' + input.scenario + ' archive · '
  if (result === 'interrupted' || result === 'incomplete') return prefix + result + '.'
  if (!result || typeof result !== 'object') return ''
  const metric = (key: string, unit: string) => {
    const n: unknown = Reflect.get(result, key)
    return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1e12
      ? value(n, unit)
      : 'unknown'
  }
  return (
    prefix +
    (input.scenario === 'startup'
      ? metric('startupMs', ' ms') + ' · ' + metric('startupBytes', ' bytes')
      : metric('frames', ' frames') + ' · ' + metric('elapsedMs', ' ms')) +
    '.'
  )
}

function describe(data: Evidence) {
  const s = score(data)
  const o = data.owner
  const device = o.device === 'boat' ? 'Boat · software GPU' : o.device
  const lines = [`${device} · ${o.os} · ${o.browser} ${o.version}`]
  if (!o.attested) lines.push('Device unconfirmed')
  if (!o.normalPower) lines.push('Normal power and temperature unconfirmed')
  if (data.scenario === 'startup') {
    const r = data.result
    lines.push(
      `${value(r.startupMs, ' ms')} · ${value(r.startupBytes, ' bytes')} · ${r.cold ? 'cold' : 'cold load unverified'}`,
    )
    lines.push(
      `${r.freshContext ? 'Fresh context' : 'Context unverified'} · ${r.sameHost ? 'same host' : 'host unverified'}`,
      `Download speed ${value(r.mbps, ' Mbit/s')} · round-trip time ${value(r.rttMs, ' ms')}`,
      'Requires a fresh context and same-host ≥50 Mbit/s at ≤50 ms.',
    )
  } else {
    const r = data.result
    if (data.interruption) lines.push(interruptions[data.interruption])
    if (data.interruption === 'dimensions')
      lines.push(
        data.scenario === 'native'
          ? 'Check the browser window size.'
          : 'Required size · ' + (data.scenario === 'low' ? '1920×1080' : '2560×1440'),
      )
    lines.push(
      `Refresh ${value(s.hz ?? -1, ' Hz')}${'stable' in s && !s.stable ? ' · unstable' : ''}`,
    )
    if (!data.calibration) lines.push('Unloaded calibration unavailable')
    if (typeof r === 'string') lines.push(r)
    else if ('fps' in s) {
      if (r.issue) lines.push(`Partial measurements · ${r.issue}`)
      if (data.scenario === 'terrain' && r.traverse) {
        const t = r.traverse
        lines.push(
          `Lunar camera · ${r.terrain.length} level changes`,
          'Full traverse · 50 ms limit',
          `Longest interval between measured frames · ${terrainTiming(r.longestMs)}`,
          `Last frame to first drain · ${terrainTiming(t.finalIntervalMs)}`,
          `Peak synchronous work · ${terrainTiming(t.syncMs)} · ${t.syncSamples}/${r.frames} frames`,
          `Longest overlapping task · ${terrainTiming(t.taskMs)}`,
          `Long-task coverage · ${r.tasksCovered ? 'continuous' : 'unknown · browser probe missing or incomplete'}`,
        )
        if (t.syncSamples < r.frames) lines.push('Synchronous work missing for some frames.')
      }
      lines.push(
        `${r.width}×${r.height} · ${r.backend} · ${value(r.elapsedMs / 1000, ' s')} measured`,
        `${value(s.fps, ' fps')} · ${value(s.missedSlots)} missed slots · worst ${value(r.longestMs, ' ms')}`,
        `p95 (ms)   Frame ${value(r.intervalP95)} · Sim ${value(r.simulationP95)} · Draw ${value(r.submissionP95)}`,
        `GPU ${value(r.gpuP95, ' ms')} · ${r.gpuSamples}/${r.frames} samples${r.gpuInvalid ? ' · invalid timer' : ''}`,
      )
      if (r.gpuP95 < 0)
        lines.push(
          r.gpuInvalid
            ? 'GPU timer reset or returned invalid samples.'
            : r.gpuSamples
              ? 'GPU coverage below 95%.'
              : 'GPU timing unavailable in this run.',
        )
      if ('cadence' in s && s.cadence === 'refresh-limited')
        lines.push(
          'Display cadence was maintained below target. A faster display or owner decision is needed.',
        )
      if (data.scenario === 'native')
        lines.push(
          `Descriptive only · checklist ${data.manualConfirmed ? 'confirmed' : 'unconfirmed'}`,
        )
      if (data.scenario === 'heap') {
        lines.push(
          'baseline' in s
            ? `JS heap · ${s.baseline} → ${s.end} B · ${s.slope} B/min`
            : 'JS heap samples unavailable or incomplete. Use Chrome with default settings.',
        )
        if (r.minima.length && r.minima.every((bytes) => bytes === r.minima[0]))
          lines.push('All ten minima match. The browser may have rounded the readings.')
      }
    }
  }
  for (const [key, verdict] of Object.entries(s))
    if (key !== 'reason' && typeof verdict === 'string') lines.push(`${key} · ${verdict}`)
  if (data.scenario !== 'native')
    lines.push(
      ['low', 'heap'].includes(data.scenario)
        ? 'Requires integrated graphics and Chrome, including M-series.'
        : 'Requires M-series Mac with Safari or Chrome.',
      data.scenario === 'startup'
        ? 'Target ≤6 s and ≤15 MB.'
        : `Requires stable refresh near ${data.scenario === 'low' ? 30 : 60} Hz or faster. Missing probes remain unknown.`,
    )
  if ('slots' in s && s.slots && data.scenario === 'terrain' && typeof data.result !== 'string') {
    lines.push('Crossings · maximum 50 ms for each interval, sync and task.')
    for (const [i, e] of data.result.terrain.entries())
      lines.push(
        `Frame ${e.frame} · ${e.level < 0 ? 'globe' : 'LOD ' + e.level} at ${value(e.atMs, ' ms')} · intervals ${e.intervals.map((n) => value(n)).join('/')} ms (${s.slots[i]!.map((n) => value(n)).join('/')} slots) · sync ${value(e.syncMs, ' ms')} · task ${value(e.taskMs, ' ms')}`,
      )
  }
  return lines.join('\n')
}

export function report(parent: HTMLElement, data: Evidence, title: string, lifetime?: AbortSignal) {
  const block = document.createElement('article')
  const heading = document.createElement('h3')
  heading.textContent = title
  const output = document.createElement('p')
  output.textContent = describe(data)
  block.append(heading, output)
  if (lifetime) {
    const name = `flight-${data.scenario}-${parent.childElementCount + 1}.json`
    saveLinks(block, exportReport(data), name, lifetime)
  }
  parent.append(block)
}

export function saveLinks(block: HTMLElement, json: string, name: string, lifetime: AbortSignal) {
  const file = new File([json], name, { type: 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = name
  link.textContent = name.startsWith('packet-') ? 'Download packet' : 'Download JSON'
  lifetime.addEventListener('abort', () => URL.revokeObjectURL(link.href), { once: true })
  block.append(link)
  const files = [file]
  try {
    if (navigator.share && navigator.canShare?.({ files })) {
      const share = document.createElement('button')
      share.textContent = 'Share file'
      share.onclick = async () => {
        try {
          await navigator.share({ files })
        } catch {
          share.textContent = 'Share again'
        }
      }
      block.append(share)
    }
  } catch {
    /* Download remains available when sharing is restricted. */
  }
}
