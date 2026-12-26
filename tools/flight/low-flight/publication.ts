import type { ReturnSample } from '../return-guidance'

type Stamp = Pick<ReturnSample, 'tick' | 'time' | 'clearance'>
type Eye = Pick<Stamp, 'tick' | 'time'> & { shipClearance: number; clearance: number }

export function verifyPicture(next: Stamp, eye: Eye | null) {
  if (
    !eye ||
    !Number.isSafeInteger(next.tick) ||
    next.tick < 0 ||
    !Number.isFinite(next.time) ||
    eye.tick !== next.tick ||
    eye.time !== next.time ||
    !(eye.clearance > 0 && Number.isFinite(eye.clearance)) ||
    !(next.clearance > 0 && Math.abs(eye.shipClearance - next.clearance) < 1e-5)
  )
    throw Error('View and instruments disagree')
}

export function awaitingDecision(phase: string) {
  return phase === 'offer' || phase === 'checkpoint' || phase === 'gate'
}

export function canAdvance(phase: string, paused: boolean, done: boolean) {
  return !(paused || done || awaitingDecision(phase) || phase === 'ready')
}
