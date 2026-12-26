import { expect } from 'vitest'
import { createReservations } from './reservations'

// An adopted incumbent and the bound preview that will replace it.
export function pair() {
  const ledger = createReservations()
  function reserve() {
    const result = ledger.reserve('low')
    if (!result.ok) throw Error(result.reason)
    result.ticket.bind()
    return result.ticket
  }
  const previous = reserve()
  previous.presented(true)
  expect(previous.adopt().ok).toBe(true)
  return { ledger, previous, ticket: reserve() }
}
