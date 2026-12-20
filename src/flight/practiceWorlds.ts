import type { Body, BodyKind } from '../core/contracts'

const solids = new Set<BodyKind>(['rocky', 'ice', 'ocean', 'desert', 'volcanic', 'lava'])

// Phobos's sphere of influence ends below its surface. At pad height
// the stepper would immediately hand the ship back to the Mars frame.
export function practiceWorld(body: Body) {
  return body.id !== 'phobos' && solids.has(body.kind)
}

export const practiceGap = 25
