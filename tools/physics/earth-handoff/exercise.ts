import { openingReaction } from '../../../src/ship/departure'
import type { EarthFrame } from '../../flight/earth-link'

export function paid(previous: EarthFrame, x: EarthFrame, gate: EarthFrame) {
  const { stats: a, ticks, time } = x.contact
  return (
    x.tick === previous.tick + 1 &&
    ticks === previous.contact.ticks + 1 &&
    x.tick === gate.tick + ticks &&
    x.time === gate.time + ticks / 60 &&
    time === x.time &&
    x.generation === gate.generation &&
    x.ship.frameId === 'earth' &&
    x.ship.hold === 'target' &&
    !x.ship.landed &&
    x.ship.fuel === x.fuel &&
    x.fuel > 1000 &&
    x.fuel < previous.fuel &&
    x.throttle > 0 &&
    x.throttle === x.controls.throttle &&
    x.shield.temperatureK === x.temperature &&
    x.ablator === previous.ablator &&
    x.shield.shieldKg === x.ablator &&
    x.ship.dryMass === 5976 + x.ablator &&
    x.shield.integrity === x.ship.integrity &&
    !x.controls.strafe &&
    !x.controls.surge &&
    !x.controls.lift &&
    !x.controls.pitch &&
    !x.controls.roll &&
    !x.controls.yaw &&
    x.integrity === 1 &&
    a.separationSeconds > 0 &&
    a.padClearance > 0 &&
    !a.hull &&
    !a.loadedPads &&
    a.contactSeconds === 0 &&
    x.contact.local.velocity.z > 0 &&
    ((a.firstLoad < 0 && !a.eastNs && !a.northNs && !a.upNs) ||
      (previous.phase === 'departing' &&
        previous.ship.landed &&
        previous.permitted &&
        previous.contact.ticks === previous.firstPermit &&
        openingReaction(a)))
  )
}
