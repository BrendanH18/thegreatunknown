import type { Action, DeviceAction } from '../core/contracts'

// Keep the manual adapter and keyboard dispatch on the same allowlist.
// Additions to Action must be classified before either route can run.
const permitted = {
  cycleView: true,
  recenter: true,
  slower: true,
  faster: true,
  frameTarget: true,
  look: true,
  panel: true,
  view: true,
  hold: true,
  target: true,
  warp: true,
  burn: true,
  abortBurn: true,
  quote: true,
  engage: true,
  disengage: true,
  settings: true,
  control: true,
  rename: true,
  upgrade: true,
  pause: true,
  scan: true,
  collect: true,
  capture: true,
  debug: true,
  execute: true,
  new: false,
  save: false,
  load: false,
  jump: false,
  resumeVoyage: false,
  backupVoyage: false,
  prepareRecovery: false,
  recoverVoyage: false,
  listPreserved: false,
  exportPreserved: false,
} satisfies { [K in Action['type']]: K extends DeviceAction['type'] ? true : false }

export function deviceAllowed(action: Action): action is DeviceAction {
  return permitted[action.type] === true
}
