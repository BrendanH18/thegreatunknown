import type {
  Action,
  DeviceAction,
  DeviceAdapter,
  Dispatch,
  Dynamics,
  OrbitStepper,
  Propulsion,
} from '../../src/core/contracts'

type Assert<T extends true> = T
type Forbidden = 'save' | 'load' | 'new' | 'jump'

export type NavigationChecks = [
  Assert<Omit<Propulsion, 'cutoffSeconds'> extends Propulsion ? true : false>,
  Assert<{ cutoffSeconds: number } extends Pick<Propulsion, 'cutoffSeconds'> ? true : false>,
  Assert<{ cutoffSeconds: undefined } extends Pick<Propulsion, 'cutoffSeconds'> ? false : true>,
  Assert<Dispatch extends DeviceAdapter['dispatch'] ? true : false>,
  Assert<DeviceAdapter['dispatch'] extends Dispatch ? false : true>,
  Assert<Dynamics extends OrbitStepper ? true : false>,
  Assert<OrbitStepper extends Dynamics ? false : true>,
  Assert<Extract<DeviceAction['type'], Forbidden> extends never ? true : false>,
  Assert<Action extends DeviceAction ? false : true>,
  Assert<{ type: 'scan' } extends DeviceAction ? true : false>,
  Assert<{ type: 'panel'; panel: 'orbit' } extends DeviceAction ? true : false>,
]
