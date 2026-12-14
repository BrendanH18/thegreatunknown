import { exportReport, interruptions, score, type Evidence } from './report'

function value(n: number, unit = '') {
  const round = [' fps', ' Hz', ' Mbit/s'].includes(unit) ? Math.floor : Math.ceil
  return n < 0 ? 'unknown' : round(n * 1000) / 1000 + unit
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
    lines.push(
      `Refresh ${value(s.hz ?? -1, ' Hz')}${'stable' in s && !s.stable ? ' · unstable' : ''}`,
    )
    if (!data.calibration) lines.push('Unloaded calibration unavailable')
    if (typeof r === 'string') lines.push(r)
    else if ('fps' in s) {
      if (r.issue) lines.push(`Partial measurements · ${r.issue}`)
      if (data.scenario === 'terrain')
        lines.push(`Long-task coverage · ${r.tasksCovered ? 'continuous' : 'unknown'}`)
      lines.push(
        `${r.width}×${r.height} · ${r.backend} · ${value(r.elapsedMs / 1000, ' s')} measured`,
        `${value(s.fps, ' fps')} · ${value(s.missedSlots)} missed slots · worst ${value(r.longestMs, ' ms')}`,
        `p95 (ms)   Frame ${value(r.intervalP95)} · Sim ${value(r.simulationP95)} · Draw ${value(r.submissionP95)}`,
        `GPU ${value(r.gpuP95, ' ms')} · ${r.gpuSamples}/${r.frames} samples${r.gpuInvalid ? ' · invalid timer' : ''}`,
      )
      if (data.scenario === 'native')
        lines.push(
          `Descriptive only · checklist ${data.manualConfirmed ? 'confirmed' : 'unconfirmed'}`,
        )
      if (data.scenario === 'heap')
        lines.push(
          'baseline' in s
            ? `JS heap · ${s.baseline} → ${s.end} B · ${s.slope} B/min`
            : 'JS heap samples unavailable',
        )
      if ('slots' in s)
        for (const [i, e] of r.terrain.entries())
          lines.push(
            `LOD ${e.level} at ${value(e.atMs, ' ms')} · intervals ${e.intervals.map((n) => value(n)).join('/')} ms (${s.slots![i]!.map((n) => value(n)).join('/')} slots) · sync ${value(e.syncMs, ' ms')} · task ${value(e.taskMs, ' ms')}`,
          )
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
    const json = exportReport(data)
    const name = `flight-${data.scenario}-${parent.childElementCount + 1}.json`
    const file = new File([json], name, { type: 'application/json' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(file)
    link.download = name
    link.textContent = 'Download JSON'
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
  parent.append(block)
}
