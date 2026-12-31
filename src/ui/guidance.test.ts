import { expect, it } from 'vitest'
import type { AutopilotDisplay, BurnStatus, Session } from '../core/contracts'
import { guidanceReadout } from './guidance'

const burn: BurnStatus = {
  phase: 'waiting',
  requested: 120,
  ignition: 1060,
  duration: 12.34,
  mainKg: 16,
  error: 72.456,
  axial: 72,
  pointing: Math.PI / 1800,
  spin: 0,
}
const idle: AutopilotDisplay = {
  engaged: false,
  request: null,
  title: '',
  phase: 'idle',
  label: '',
  until: null,
  steering: null,
  cap: 100_000,
  draft: null,
}
const moon: AutopilotDisplay = {
  ...idle,
  engaged: true,
  request: { program: 'transfer', targetId: 'moon' },
  title: 'Fly to Moon',
  phase: 'coasting',
  label: 'Capture at Moon',
  until: 1000 + 2 * 86400 + 4 * 3600 + 11 * 60 + 9,
}

function read(autopilot?: AutopilotDisplay, guidance: BurnStatus | null = null, flight = {}) {
  const planner: Session['planner'] = { state: 'idle', reason: '', impulses: 0, guidance }
  return guidanceReadout({
    flight: { time: 1000, warp: 1, paused: false, ...flight } as Session['flight'],
    planner,
    ...(autopilot && { autopilot }),
  })
}

it('stays out of the way until a burn or a program has the ship', () => {
  expect(read()).toBeNull()
  expect(read(idle)).toBeNull()
  // A draft in the dialog is not a program in charge.
  const draft = { request: moon.request!, state: 'ready', quote: null, reason: '' } as const
  expect(read({ ...idle, draft })).toBeNull()
  // Stale fields after a disengagement must not keep the box open.
  expect(read({ ...moon, engaged: false })).toBeNull()
})

it('distinguishes a fast batch from normal warp between long transfer coasts', () => {
  const flight = { warp: 100_000 }
  expect(read({ ...moon, fastCoast: 'active' }, null, flight)?.readings).toContainEqual([
    'Warp',
    'Fast',
  ])
  expect(read({ ...moon, fastCoast: 'armed' }, null, flight)?.readings).toContainEqual([
    'Warp',
    '100000×',
  ])
})

it('keeps the manual burn readings', () => {
  const manual = {
    program: 'Guidance',
    step: 'waiting',
    readings: [
      ['Ignition', '60.0 s'],
      ['Duration', '12.3 s'],
      ['Off axis', '0.10°'],
      ['Δv left', '72.46 m/s'],
    ],
  }
  expect(read(undefined, burn)).toEqual(manual)
  expect(read(idle, burn)).toEqual(manual)
  const firing = read(undefined, { ...burn, phase: 'burning' }, { paused: true, time: 1061 })!
  expect(firing.step).toBe('burning · Paused')
  expect(firing.readings[0]).toEqual(['Ignition', 'Firing'])
  expect(firing.readings[1]).toEqual(['Burn left', '11.3 s'])
  expect(read(undefined, burn, { time: 1100 })!.readings[0]).toEqual(['Ignition', '0.0 s'])
})

it('counts down in flight seconds only while firing and stops at zero', () => {
  const program = { ...moon, phase: 'burning' } as const
  const firing = { ...burn, phase: 'burning' } as const
  expect(read(program, burn, { time: 1059 })!.readings[1]).toEqual(['Duration', '12.3 s'])
  const left = (time: number) => read(program, firing, { time })!.readings[1]
  expect(left(1060)).toEqual(['Burn left', '12.3 s'])
  expect(left(1068)).toEqual(['Burn left', '4.3 s'])
  expect(left(1073)).toEqual(['Burn left', '0.0 s'])
})

it('counts down a coast at the current warp', () => {
  expect(read(moon, null, { warp: 10000 })).toEqual({
    program: 'Fly to Moon · Capture at Moon',
    step: 'coasting',
    readings: [
      ['Next event', 'T− 2 d 04:11:09'],
      ['Warp', '10000×'],
    ],
  })
  expect(read({ ...moon, until: null })!.readings[0]).toEqual(['Next event', '—'])
})

it('says it is planning rather than showing an old countdown', () => {
  expect(read({ ...moon, phase: 'planning' }, null, { paused: true })).toMatchObject({
    step: 'planning · Paused',
    readings: [
      ['Next event', 'Planning…'],
      ['Warp', '1×'],
    ],
  })
})

it('shows burn guidance under the program that commands it', () => {
  const firing = read({ ...moon, phase: 'burning' }, { ...burn, phase: 'burning' })!
  expect(firing.program).toBe('Fly to Moon · Capture at Moon')
  expect(firing.step).toBe('burning')
  expect(firing.readings).toEqual(read(undefined, { ...burn, phase: 'burning' })!.readings)
})

it('reads height and surface-relative speed while the program steers', () => {
  const steering = { phase: 'Braking', clearance: 15230, vertical: -42.71, lateral: 1634.2 }
  const down = { ...moon, title: 'Descend', label: 'Descend', phase: 'steering', steering } as const
  expect(read(down)).toEqual({
    // A single-leg program does not repeat itself.
    program: 'Descend',
    step: 'Braking',
    readings: [
      ['Clearance', '15.2 km'],
      ['Vertical', '-42.7 m/s'],
      ['Lateral', '1.634 km/s'],
    ],
  })
  expect(read({ ...down, title: '', label: '' })!.program).toBe('Autopilot')
})
