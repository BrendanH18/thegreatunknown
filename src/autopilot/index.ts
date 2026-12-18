import type { AutopilotProgram, AutopilotRequest, Body } from '../core/contracts'
import { createFlightPlan } from './flightPlan'
import { createOrbital } from './orbital'
import { createSurface } from './surface'
import { createTransfer } from './transfer'

/** Names are only needed for the title and refusals. */
export function createProgram(
  request: AutopilotRequest,
  bodies: readonly Body[],
): AutopilotProgram {
  switch (request.program) {
    case 'transfer':
      return createTransfer(request, bodies)
    case 'plan':
      return createFlightPlan()
    case 'descend':
    case 'ascend':
      return createSurface(request)
    default:
      return createOrbital(request, bodies)
  }
}
