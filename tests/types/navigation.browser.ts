import type { Action, DeviceAction, Dynamics, OrbitStepper } from '../../src/core/contracts'

type Assert<T extends true> = T
type Forbidden = 'save' | 'load' | 'new' | 'jump'

export type NavigationChecks = [
  Assert<Dynamics extends OrbitStepper ? true : false>,
  Assert<OrbitStepper extends Dynamics ? false : true>,
  Assert<Extract<DeviceAction['type'], Forbidden> extends never ? true : false>,
  Assert<Action extends DeviceAction ? false : true>,
  Assert<{ type: 'scan' } extends DeviceAction ? true : false>,
  Assert<{ type: 'panel'; panel: 'orbit' } extends DeviceAction ? true : false>,
]
