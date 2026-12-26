import type { AtlasSample, Authority, Neighbourhood, VoyageRecord } from '../../src/core/contracts'
import type { createNeighbourhood } from '../../src/universe/neighbourhood'

type Assert<T extends true> = T
type W3 = Awaited<ReturnType<typeof createNeighbourhood>>
export type VoyageChecks = [Assert<W3 extends Neighbourhood ? true : false>]

declare const authority: Authority
declare const atlas: AtlasSample
declare const record: VoyageRecord
// @ts-expect-error A lookup must be cancellable.
void authority.bodies(['earth'])
// @ts-expect-error No renderer or atlas may change the supplied selection.
atlas.current.position.z = 0
// @ts-expect-error History is append-only through an accepted transaction.
record.events.pop()
