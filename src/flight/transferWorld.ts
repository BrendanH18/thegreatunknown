import { createRandom } from '../core'
import type { FlightRecord, JobPool, OpenTransferWorld, Voyage } from '../core/contracts'
import { untilAborted } from '../core/untilAborted'
import { verifyBerth } from '../physics/ports'
import { createPilot } from '../ship'
import { createVoyage } from '../universe'
import { approaching } from './journeyOrbit'
import { planProblem } from './planning'

// Exercise the same restore checks as a passage without opening a view,
// retiring the active flight or touching the destination archive.
async function verifyStart(voyage: Voyage, record: FlightRecord, signal: AbortSignal) {
  const { system: star, journal, nodes, time } = record.voyage.snapshot
  const destination = await voyage.resolve(star.id, signal)
  signal.throwIfAborted()
  if (!destination?.available || destination.star.id !== star.id)
    throw new Error('Destination unavailable')
  const system = voyage.system(destination.star)
  if ('surface' in record && record.surface) {
    const [{ parkedStart }, { verifyParkedSupport }] = await untilAborted(signal, () =>
      Promise.all([import('./landingStart'), import('../physics/parkedSupport')]),
    )
    signal.throwIfAborted()
    const landing = await parkedStart(system, journal.seed, record, signal)
    try {
      verifyParkedSupport(landing.body, landing.ship, landing.surface, time)
    } finally {
      landing.map.dispose()
    }
    signal.throwIfAborted()
    return
  }
  if (system.star.id !== star.id) throw new Error('Wrong system')
  const ship = structuredClone(record.voyage.snapshot.ship)
  const approach = approaching(
    system,
    ship,
    time,
    journal.seed,
    'shipLog' in record && !!record.shipLog.berth,
  )
  if ('shipLog' in record && record.shipLog.berth) verifyBerth(system, ship, time, record.shipLog)
  if (nodes.length) {
    // Load recalculates the budget from the fuel and engine, even for older files.
    createPilot().refresh(ship, journal.upgrades.engine)
    const problem = planProblem(nodes, time, ship.deltaV)
    if (problem) throw new RangeError(problem)
  }
  if (approach) return { approach: true } as const
}

export function transferWorlds(jobs: JobPool): OpenTransferWorld {
  return async (mode, seed, signal, starter) => {
    const voyage = await createVoyage(mode, seed, createRandom(seed), jobs, signal, starter)
    return {
      authority: voyage.authority,
      verifyStart: (record, limit) =>
        verifyStart(voyage, record, limit ? AbortSignal.any([signal, limit]) : signal),
      dispose: () => voyage.dispose(),
    }
  }
}
