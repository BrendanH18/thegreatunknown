import type {
  AtlasSample,
  Authority,
  CreateAtlas,
  CreateVoyage,
  Neighbourhood,
  Voyage,
  VoyageRecord,
} from '../../src/core/contracts'
import type { createNeighbourhood } from '../../src/universe/neighbourhood'
import type { createAtlas } from '../../src/ui/atlas'
import type { readHistory } from '../../src/game/history'

type Assert<T extends true> = T
type W3 = Awaited<ReturnType<typeof createNeighbourhood>>
type W7 = Awaited<ReturnType<typeof readHistory>>
export type VoyageChecks = [
  Assert<W3 extends Neighbourhood ? true : false>,
  Assert<Awaited<ReturnType<CreateVoyage>> extends Voyage ? true : false>,
  Assert<Authority extends Parameters<typeof readHistory>[1] ? true : false>,
  Assert<W7['record'] extends VoyageRecord ? true : false>,
  Assert<typeof createAtlas extends CreateAtlas<HTMLElement> ? true : false>,
]

declare const authority: Authority
declare const atlas: AtlasSample
declare const record: VoyageRecord
// @ts-expect-error A lookup must be cancellable.
void authority.bodies(['earth'])
// @ts-expect-error No renderer or atlas may change the supplied selection.
atlas.current.position.z = 0
// @ts-expect-error History is append-only through an accepted transaction.
record.events.pop()
