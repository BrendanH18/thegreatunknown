import { relativeState } from '../core'
import type { Session } from '../core/contracts'
import { dustRange, scanRange } from '../game/payload'
import { measure } from './readings'

// These are distance cues only. Progression owns acceptance, including journal
// capacity, and a rejected command still gives the pilot its actual reason.
export function surveyReadout(
  scan: HTMLButtonElement,
  write: (selector: string, text: string) => void,
) {
  const offset = { position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 } }
  const bar = scan.querySelector<HTMLElement>('.surveyProgress')!
  let shown = -1
  return function update(session: Session, label: 'Scan' | 'Collect' | 'Inspect') {
    const { flight, journal, scanProgress, settings } = session
    const { target, primary, ship } = flight
    const progress = target && scanProgress > 0 ? Math.floor(scanProgress * 100) : -1
    if (progress !== shown) {
      shown = progress
      bar.hidden = progress < 0
      bar.style.transform = 'scaleX(' + Math.max(0, progress) / 100 + ')'
    }
    scan.classList.toggle('still', settings.reducedMotion)
    scan.classList.toggle('sampled', label === 'Inspect')
    write('.scan span', progress < 0 ? label : 'Cancel · ' + progress + '%')
    write('.centreLabel', target ? 'To centre' : 'No target')
    write('.heightLabel', target ? 'Height' : '')
    write('.datum', target ? 'over mean radius' : '')
    write(
      '.scan .temperature',
      target && label !== 'Scan' ? Math.round(target.body.temperature) + ' K' : '',
    )

    let centre = ''
    let height = ''
    let limit = ''
    if (target) {
      // Match Progression.near even across a sphere of influence. The primary's
      // ground clearance and the target's mean-radius height are independent.
      relativeState(target.frame, primary.frame, offset)
      const x = ship.position.x - offset.position.x
      const y = ship.position.y - offset.position.y
      const z = ship.position.z - offset.position.z
      const distance = Math.sqrt(x * x + y * y + z * z)
      const metres = distance - target.body.radius
      const valid =
        ship.frameId === primary.body.id && target.body.radius > 0 && Number.isFinite(metres)
      centre = valid ? measure(distance) : '—'
      height = valid ? measure(metres) : '—'
      if (label === 'Inspect') limit = 'Sample collected'
      else if (!valid) limit = 'Range unavailable'
      else {
        const max =
          label === 'Collect'
            ? dustRange(target.body)
            : scanRange(journal.upgrades.scanner, flight.outfit, flight.merit)
        const state = metres < 0 ? 'Below' : metres > max ? 'Too far' : 'In range'
        limit = state + ' · 0–' + max / 1000 + ' km'
      }
    }
    write('.range .centre', centre)
    write('.range .height', height)
    write('.surveyLimit', limit)
  }
}
