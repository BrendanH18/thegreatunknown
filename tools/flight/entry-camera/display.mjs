import { createFootDisplay } from '../earth-feet/index.mjs'
import { createPlumeDisplay as createGroundDisplay } from '../../worlds/plume-depth/index.mjs'

export { skiffEye } from '../earth-feet/index.mjs'

// The receiver borrows geometry from the flight. Never build a second ship.
export function createDisplay(scene) {
  const view = createGroundDisplay(scene, createFootDisplay)
  const ship = scene.main.getObjectByName('survey craft')
  const gear = ship.children.filter((child) => child.name === 'earth landing gear')
  const feet = gear[0]
  if (
    gear.length !== 1 ||
    !feet.castShadow ||
    feet.material !== ship.children[0].material ||
    !feet.geometry.index ||
    !view.stats().solar.gear
  ) {
    view.dispose()
    throw Error('Missing or inconsistent landing gear')
  }
  return view
}
