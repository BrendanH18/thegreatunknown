import type { DeviceAction, Dispatch, Scenario, Session } from '../core/contracts'

const warmup = 15 * 60
const duration = 60 * 60
const pan = Math.PI / 4 / (10 * 60)
const left: DeviceAction = { type: 'look', yaw: pan, pitch: 0 }
const right: DeviceAction = { type: 'look', yaw: -pan, pitch: 0 }
const earth = (record: { bodyId: string }) => record.bodyId === 'earth'

/** Script in completed W1 ticks. A new clock and route are made per pass. */
export function createReplay(mode: Exclude<Scenario, 'terrain'>, send: Dispatch) {
  const loops = mode === 'heap' ? 10 : 1
  const end = warmup + loops * duration
  const manual = mode === 'native'
  let ticks = 0
  let ended = false
  let seen = 0
  let previousComplete = true
  function step() {
    ticks++
    if (manual || ticks < warmup || ticks >= end) return
    const n = (ticks - warmup) % duration
    if (n === 0) {
      if (ticks !== warmup && seen !== 15) previousComplete = false
      seen = 0
    }
    if (n === 1200) {
      send({ type: 'target', id: 'earth' })
      send({ type: 'scan' })
    }
    if (n >= 1200 && n < 2400) send(n < 1800 ? left : right)
    if (n === 2400) send({ type: 'view', view: 'cockpit' })
    if (n === 3000) send({ type: 'view', view: 'chase' })
  }
  function check(session: Session, yaw: number) {
    if (manual || ended) return true
    if (session.panel !== 'flight' || session.flight.warp !== 1 || session.flight.paused)
      return false
    const n = Math.max(0, ticks - warmup)
    const t = n % duration
    // A render can cross a loop boundary by up to seven ticks. Missing
    // an entire stage is an invalid replay, never a successful fast run.
    if (ticks < end) {
      if (session.view !== (t >= 2400 && t < 3000 ? 'cockpit' : 'chase')) return false
      if (t < 1200) seen |= 1
      const turned = t < 1200 || t >= 2400 ? 0 : t < 1800 ? t - 1199 : 2399 - t
      if (Math.abs(yaw - turned * pan) > 1e-6) return false
      if (t >= 1200 && session.flight.target?.body.id !== 'earth') return false
      if (t >= 1800 && t < 2400 && session.journal.discoveries.some(earth)) seen |= 2
      if (t >= 2400 && t < 3000) seen |= 4
      if (t >= 3000) seen |= 8
    }
    if (ticks >= end) ended = true
    return previousComplete && (!ended || seen === 15)
  }
  return {
    step,
    check,
    get ticks() {
      return ticks
    },
    get loopIndex() {
      return manual ? 0 : Math.max(0, Math.min(loops - 1, Math.floor((ticks - warmup) / duration)))
    },
    get phase() {
      return manual ? 'measure' : ended ? 'drain' : ticks < warmup ? 'warmup' : 'measure'
    },
    get complete() {
      return ended
    },
  }
}
