import type { ReturnSample } from '../return-guidance'

type Stamp = Pick<ReturnSample, 'tick' | 'time' | 'clearance'>
type Eye = Pick<Stamp, 'tick' | 'time'> & { shipClearance: number; clearance: number }

// Flight can run ahead by one unpublished slice. A change of lens is the
// only operation that can present a second image of the very same sample.
export function verifyPicture(
  previous: Stamp | undefined,
  next: Stamp,
  eye: Eye | null,
  cameraOnly: boolean,
) {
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
  if (cameraOnly) {
    if (previous !== next) throw Error('Camera changed the flight')
  } else if (previous && (next.tick <= previous.tick || next.time <= previous.time))
    throw Error('Stale flight view')
}

export function awaitingDecision(phase: string) {
  return phase === 'offer' || phase === 'checkpoint' || phase === 'gate'
}

export function canAdvance(phase: string, paused: boolean, done: boolean) {
  return !(paused || done || awaitingDecision(phase) || phase === 'ready')
}

type Permissions = Pick<ReturnSample, 'paused' | 'actions'>
// Never let a pending offer authorize a burn from an older picture.
export function interrupts(sample: Permissions, done: boolean) {
  if (done) return ['abort']
  const allowed = sample.paused ? 'resume' : 'pause'
  return sample.actions.filter((a) => a === allowed || a === 'abort')
}
