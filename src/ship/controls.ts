import type { Controls } from '../core/contracts'

export function zeroControls(): Controls {
  return { throttle: 0, pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, surge: 0 }
}

export function validControls(c: Readonly<Controls>) {
  return (
    c.throttle >= 0 &&
    c.throttle <= 1 &&
    Math.abs(c.pitch) <= 1 &&
    Math.abs(c.yaw) <= 1 &&
    Math.abs(c.roll) <= 1 &&
    Math.abs(c.strafe) <= 1 &&
    Math.abs(c.lift) <= 1 &&
    Math.abs(c.surge) <= 1
  )
}
