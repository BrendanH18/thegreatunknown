import { prepareDelivery } from './contactDeliveryTicket'
import type { Owner, Expected } from './surfaceSessionAdmission'

// Private C2006 hooks. Without preparation, opening is the original cold path.
export { openContact } from './contactDelivery'

export function prepareContact(owner: Owner, expected: Expected, signal: AbortSignal) {
  return prepareDelivery(owner, expected, signal, true)
}
