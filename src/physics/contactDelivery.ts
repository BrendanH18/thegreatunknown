import { readyContact } from './contactDeliveryTicket'
import { createSurfaceSession } from './surfaceSession'

export { prepareContact } from './contactDeliveryTicket'

/** Private C2006 binding. Keep drawing the measured endpoint until resolved.
 * An explicit preparation for the same owner and signal is used once. */
export async function openContact(
  owner: Parameters<typeof createSurfaceSession>[0],
  expected: Parameters<typeof createSurfaceSession>[1],
  signal: AbortSignal,
) {
  const ticket = await readyContact(owner, expected, signal)
  return createSurfaceSession(owner, expected, ticket)
}
