import { createFootDisplay } from '../earth-feet/index.mjs'
import { createPlumeDisplay as createGroundDisplay } from '../../worlds/plume-depth/index.mjs'

// The receiver borrows geometry from the flight. Never build a second ship.
export const createDisplay = (scene) => createGroundDisplay(scene, createFootDisplay)
