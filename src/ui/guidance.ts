import type { AutopilotDisplay, BurnStatus, Session } from '../core/contracts'
import { countdown, measure, write, writeReading } from './readings'

export type Reading = readonly [label: string, value: string]
export interface GuidanceReadout {
  readonly program: string
  readonly step: string
  readonly readings: readonly Reading[]
}

const burnReadings = (burn: BurnStatus, time: number): readonly Reading[] => [
  [
    'Ignition',
    burn.phase === 'burning' ? 'Firing' : Math.max(0, burn.ignition - time).toFixed(1) + ' s',
  ],
  burn.phase === 'burning'
    ? ['Burn left', Math.max(0, burn.ignition + burn.duration - time).toFixed(1) + ' s']
    : ['Duration', burn.duration.toFixed(1) + ' s'],
  ['Off axis', ((burn.pointing * 180) / Math.PI).toFixed(2) + '°'],
  ['Δv left', burn.error.toFixed(2) + ' m/s'],
]

function programReadings(auto: AutopilotDisplay, flight: Session['flight']): readonly Reading[] {
  const { steering, until } = auto
  if (steering)
    return [
      ['Clearance', measure(steering.clearance)],
      ['Vertical', measure(steering.vertical, true)],
      ['Lateral', measure(steering.lateral, true)],
    ]
  const next =
    auto.phase === 'planning' ? 'Planning…' : until === null ? '—' : countdown(until - flight.time)
  return [
    ['Next event', next],
    ['Warp', auto.fastCoast === 'active' ? 'Fast' : flight.warp + '×'],
  ]
}

export const engaged = (auto: AutopilotDisplay | undefined) => (auto?.engaged ? auto : undefined)

/** Null when the pilot has the ship. Burn guidance keeps its own figures in either case. */
export function guidanceReadout({
  flight,
  planner,
  autopilot,
}: Pick<Session, 'flight' | 'planner' | 'autopilot'>): GuidanceReadout | null {
  const burn = planner?.guidance
  const auto = engaged(autopilot)
  const paused = flight.paused ? ' · Paused' : ''
  if (!auto && burn && planner?.coasting)
    return {
      program: 'Burn armed',
      step: (flight.warp === 1 ? 'waiting' : 'coasting') + paused,
      readings: [
        ['Ignition', countdown(burn.ignition - flight.time)],
        ['Warp', flight.warp + '×'],
      ],
    }
  if (!auto)
    return burn
      ? {
          program: 'Guidance',
          step: burn.phase + paused,
          readings: burnReadings(burn, flight.time),
        }
      : null
  const title = auto.title || 'Autopilot'
  return {
    program: auto.label && auto.label !== title ? title + ' · ' + auto.label : title,
    step: (burn?.phase ?? auto.steering?.phase ?? auto.phase) + paused,
    readings: burn ? burnReadings(burn, flight.time) : programReadings(auto, flight),
  }
}

/** Only the heading is a live region. The figures are there on demand. */
export function guidanceBox(box: HTMLElement) {
  const program = box.querySelector('.program')!
  const step = box.querySelector('.step')!
  const command = box.querySelector('.abort')!
  const rows = Array.from(box.querySelectorAll('div'), (row) => ({
    row,
    label: row.querySelector('small')!,
    value: row.querySelector('span')!,
  }))
  return (session: Session) => {
    const readout = guidanceReadout(session)
    if (box.hidden === !!readout) box.hidden = !readout
    if (!readout) return
    const auto = engaged(session.autopilot)
    const kind = session.planner?.coasting
      ? 'coasting'
      : auto
        ? session.planner?.guidance
          ? 'burning'
          : auto.phase
        : ''
    if ((box.dataset.auto ?? '') !== kind) {
      if (kind) box.dataset.auto = kind
      else delete box.dataset.auto
    }
    const name = auto ? 'Autopilot' : 'Burn guidance'
    if (box.ariaLabel !== name) box.ariaLabel = name
    write(program, readout.program)
    write(step, readout.step)
    // Where Abort burn takes two lines, Disengage breaks at the soft hyphen.
    write(command, auto ? 'Dis\u00adengage' : 'Abort burn')
    const spoken = auto ? 'Disengage' : null
    if (command.ariaLabel !== spoken) command.ariaLabel = spoken
    rows.forEach(({ row, label, value }, i) => {
      const reading = readout.readings[i]
      if (row.hidden === !!reading) row.hidden = !reading
      if (!reading) return
      write(label, reading[0])
      writeReading(value, reading[1])
    })
  }
}
