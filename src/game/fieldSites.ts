import type {
  Body,
  Coordinates,
  CreateFieldSites,
  FieldSample,
  FieldSite,
  LandingSite,
  Random,
  SampleKind,
  WalkPose,
} from '../core/contracts'
import { boardingRadius, gearRadius, radioRange, sampleKinds, samplingRadius } from '../core/field'
import { createRandom } from '../core/random'
import { createWalkGround, findEgress, maxWalkGrade } from '../physics/walkGround'
import { offsetPoint, siteBearing, siteDistance } from '../planet/footing'

type Notes = Record<SampleKind, [name: string, finding: string, alternate: string]>

const lunar: Notes = {
  vein: [
    'Glass vein',
    'A thread of impact glass welds two pale rocks together.',
    'A black seam splits into hairline cracks filled with glass.',
  ],
  fragment: [
    'Breccia chip',
    'One lunar pebble holds shards of three different rocks.',
    'Dark basalt encloses a white chip of highland rock.',
  ],
  core: [
    'Regolith core',
    'A buried stripe of orange glass beads cuts through grey dust.',
    'Pale grains lie under a thin blanket of powdered basalt.',
  ],
  ridge: [
    'Ejecta ridge',
    'Tiny impact pits cover the crest but spare its underside.',
    'Splashes of once-molten rock all point the same way.',
  ],
}

const ice: Notes = {
  vein: [
    'Frost vein',
    'Clear ice seals a crack through older, cloudy layers.',
    'A dark thread of grit follows the bend in a frozen crack.',
  ],
  fragment: [
    'Ice shard',
    'A speck of black rock sits inside a clear ice crystal.',
    'The broken edge reveals a row of pinhead bubbles.',
  ],
  core: [
    'Layered ice',
    'A band of buried dust divides two generations of ice.',
    'Loose frost gives way to dense blue ice below the crust.',
  ],
  ridge: [
    'Pressure ridge',
    'One sheet of ice has ridden up over another.',
    'Matching stripes on two ice slabs line up across a split.',
  ],
}

// On worlds with a known surface deposit, let the core tell a more
// specific story than the general ice observations.
const iceCores: Record<string, Notes['core']> = {
  enceladus: [
    'Salty ice',
    'Salt crystals cluster along the edges of frozen droplets.',
    'A thin seam of salt follows a crack through clean ice.',
  ],
  titan: [
    'Amber crust',
    'Amber hydrocarbon grains cling to a slab of water ice.',
    'A dark film of hydrocarbons separates two icy layers.',
  ],
  iapetus: [
    'Carbon layer',
    'A dusting of carbon hides bright water ice beneath.',
    'Black carbon grains collect in the hollows of the ice.',
  ],
  triton: [
    'Nitrogen frost',
    'Dark grains hang in a layer of frozen nitrogen.',
    'A skin of nitrogen frost covers much harder water ice.',
  ],
  pluto: [
    'Methane frost',
    'Buried methane frost glints under a cap of nitrogen ice.',
    'Thin stripes of methane frost run through nitrogen ice.',
  ],
}

const desert: Notes = {
  vein: [
    'Pale vein',
    'White crystals line a fracture under the red dust.',
    'A pale mineral seam branches through rust-stained rock.',
  ],
  fragment: [
    'Basalt chip',
    'A fresh break exposes black rock under a rusty rind.',
    'One face is polished smooth. Dust fills pits on the other.',
  ],
  core: [
    'Dust core',
    'Fine red powder hides a bed of coarse black sand.',
    'A hard crust caps alternating layers of sand and dust.',
  ],
  ridge: [
    'Sand ripple',
    'The heaviest grains collect at the lip of each ripple.',
    'A second set of buried ripples runs across the first.',
  ],
}

const volcanic: Notes = {
  vein: [
    'Mineral vent',
    'Yellow crystals coat the walls of a narrow vent.',
    'Mineral bands trace the old edge of a sealed vent.',
  ],
  fragment: [
    'Cinder',
    'The cinder is mostly hollow, a shell around a gas pocket.',
    'A glassy skin wraps a knot of tiny gas bubbles.',
  ],
  core: [
    'Ash core',
    'A coarse bed of cinders separates two fine ash falls.',
    'Ash trapped below a flow still holds its original layers.',
  ],
  ridge: [
    'Flow front',
    'A fold in the cooled crust traps a second, darker flow.',
    'Stretched bubbles mark the direction the lava once ran.',
  ],
}

const ocean: Notes = {
  vein: [
    'Crystal vein',
    'Clear crystals grew inward from both sides of a crack.',
    'A white vein crosses pebbles cemented into solid rock.',
  ],
  fragment: [
    'Rounded stone',
    'Water wore this stone smooth before it split in two.',
    'A polished pebble carries a single band of pale quartz.',
  ],
  core: [
    'Sediment core',
    'Fine silt covers a bed of water-rounded gravel.',
    'A thin sand layer interrupts a long stretch of dark clay.',
  ],
  ridge: [
    'Ripple marks',
    'A ripple pattern survives in a slab of hardened sand.',
    'Curved tracks in the rock show where a current shifted.',
  ],
}

const rock: Notes = {
  vein: [
    'Mineral seam',
    'A ribbon of dark crystals cuts across a much older seam.',
    'Two halves of a broken seam have slipped out of line.',
  ],
  fragment: [
    'Rock splinter',
    'Bright metal flecks glint along the broken edge.',
    'A pale inclusion stands out against the dark stone.',
  ],
  core: [
    'Rock core',
    'A sheet of fine grit fills a gap between solid layers.',
    'The deeper grains are larger and tightly interlocked.',
  ],
  ridge: [
    'Split ridge',
    'A single layer bends sharply just below the crest.',
    'Parallel fractures divide the stone into narrow blades.',
  ],
}

function notes(body: Body) {
  if (body.id === 'moon') return lunar
  switch (body.kind) {
    case 'ice':
      return Object.hasOwn(iceCores, body.id) ? { ...ice, core: iceCores[body.id]! } : ice
    case 'desert':
      return desert
    case 'volcanic':
      return volcanic
    case 'ocean':
      return ocean
    default:
      return rock
  }
}

function describe(
  random: Random,
  findings: Notes,
  kind: SampleKind,
  { latitude, longitude }: Coordinates,
) {
  const area = Math.round(latitude * 100) + '/' + (Math.round((longitude + 360) * 100) % 36_000)
  const [name, a, b] = findings[kind]
  const finding = random.fork(kind + '/' + area).next() < 0.5 ? a : b
  return { name, finding }
}

/** Reconstruct the field note from the saved coordinates even after the crew
 * has left the landing site. No extra player text or terrain access needed. */
export function sampleReport(seed: number, body: Body, sample: FieldSample) {
  const stream = createRandom(seed).fork('field/' + body.id)
  const { finding } = describe(stream, notes(body), sample.kind, sample)
  return { world: body.name, finding }
}

// Non-overlapping ranges leave room for a small change in the restored
// gear position. The first feature is straight ahead on leaving the ship.
const bands = [
  { near: 15, span: 4, turn: 0 },
  { near: 30, span: 6, turn: 50 },
  { near: 46, span: 8, turn: 104 },
  { near: 64, span: 10, turn: -104 },
]
// Match the sixteen exit bearings in findEgress. A change of exit after
// settling can reorder the alternatives but keeps the same candidate set.
const detours = Array.from({ length: 16 }, (_, i) => (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 22.5)
const furthest = Math.max(...bands.map(({ near, span }) => near + span))

function turnBetween(from: number, to: number) {
  return ((to - from + 540) % 360) - 180
}

// Match only sites on this outing's route. Other logged outcrops keep
// their stakes independently, without taking a slot away from a new site.
function collected(
  radius: number,
  ship: Coordinates,
  range: number,
  kind: SampleKind,
  candidates: Coordinates[],
  samples: readonly FieldSample[],
) {
  // Near a pole a centimetre of drift can reverse local east. There the
  // seeded range still identifies the ring. Prefer the closest match.
  const polar = radius * Math.cos((ship.latitude * Math.PI) / 180) < range
  let match: FieldSample | undefined
  let best = polar ? Infinity : samplingRadius
  for (const sample of samples) {
    if (
      sample.kind !== kind ||
      Math.abs(siteDistance(radius, ship, sample) - range) > samplingRadius
    )
      continue
    for (const candidate of candidates) {
      const distance = siteDistance(radius, sample, candidate)
      if (distance <= best) {
        match = sample
        best = distance
      }
    }
  }
  return match
}

const stakeRange = 110
const stakeLimit = 12

/** Reuse the logged coordinates when a second landing moves the route.
 * Keep the closest stakes as the pilot walks, even well away from the ship. */
export function createFieldStakes(
  radius: number,
  ship: LandingSite,
  sites: readonly FieldSite[],
  samples: readonly FieldSample[],
) {
  const previous = samples.filter((sample) => {
    if (sample.bodyId !== ship.bodyId) return false
    const range = siteDistance(radius, ship, sample)
    if (range <= gearRadius || range > radioRange + stakeRange) return false
    return !sites.some(
      (site) =>
        site.sampled && site.latitude === sample.latitude && site.longitude === sample.longitude,
    )
  })
  const closest: FieldSample[] = []
  const ranges = new Float64Array(stakeLimit)
  let refreshed = -Infinity
  return (walker: WalkPose) => {
    if (walker.distance - refreshed < 4) return closest
    refreshed = walker.distance
    closest.length = 0
    for (const sample of previous) {
      const range = siteDistance(radius, walker, sample)
      if (range > stakeRange) continue
      let i = closest.length
      while (i > 0 && ranges[i - 1]! > range) {
        if (i < stakeLimit) {
          ranges[i] = ranges[i - 1]!
          closest[i] = closest[i - 1]!
        }
        i--
      }
      if (i < stakeLimit) {
        ranges[i] = range
        closest[i] = sample
      }
    }
    return closest
  }
}

export const createFieldSites: CreateFieldSites = (seed, body, surface, map, ship, samples) => {
  if (ship.bodyId !== body.id) return []
  const ground = createWalkGround(body, surface, map)
  let exit: WalkPose
  try {
    exit = findEgress(body, ship, ground)
  } catch (error) {
    if (error instanceof RangeError) return []
    throw error
  }

  const { radius } = body
  const probe = { latitude: 0, longitude: 0 }

  // Test the guided walk from the boots, and the straight return to boarding
  // range. Good endpoints alone can hide a ledge, a channel or the ship.
  function clear(from: Coordinates, height: number, to: Coordinates, margin = 0) {
    const stopShort = to === ship ? boardingRadius - 0.5 : 0
    const length = siteDistance(radius, from, to) - stopShort
    const heading = siteBearing(from, to)
    const steps = Math.ceil(length / 0.5)
    const stride = length / steps
    for (let i = 1; i <= steps; i++) {
      offsetPoint(radius, from, heading, i * stride, probe)
      if (siteDistance(radius, ship, probe) <= gearRadius + 0.2 + margin) return false
      const next = ground(probe)
      if (next.hazard || Math.abs(next.height - height) > stride * maxWalkGrade) return false
      height = next.height
    }
    return true
  }

  const nearby = samples.filter(
    (sample) =>
      sample.bodyId === body.id &&
      siteDistance(radius, ship, sample) <= furthest + 2 * samplingRadius,
  )
  const random = createRandom(seed).fork('field/' + body.id)
  const first = Math.floor(random.next() * sampleKinds.length)
  const side = random.next() < 0.5 ? -1 : 1
  const outward = siteBearing(ship, exit)

  // A different exit or a polar restore can put the gear between the
  // boots and a collected site. Check a short way around it on either side.
  function aroundGear(point: Coordinates, bearing: number) {
    const halfway = outward + turnBetween(outward, bearing) / 2
    const via = { latitude: 0, longitude: 0 }
    for (const turn of [0, 30, -30]) {
      offsetPoint(radius, ship, halfway + turn, 18, via)
      const { height, hazard } = ground(via)
      if (!hazard && clear(exit, exit.altitude, via) && clear(via, height, point)) return true
    }
    return false
  }

  const plans = bands.map((band, index) => {
    const kind = sampleKinds[(first + index) % sampleKinds.length]!
    const range = band.near + band.span * random.next()
    const heading = outward + side * (band.turn ? band.turn + 8 * random.next() - 4 : 0)
    const candidates = detours.map((turn) =>
      offsetPoint(radius, ship, heading + turn, range, { latitude: 0, longitude: 0 }),
    )
    const saved = collected(radius, ship, range, kind, candidates, nearby)
    if (saved) candidates.unshift(saved)
    return { kind, candidates, saved }
  })

  const sites: FieldSite[] = []
  const findings = notes(body)
  const bearings = plans.flatMap(({ saved }) => (saved ? [siteBearing(ship, saved)] : []))
  for (const { kind, candidates, saved } of plans) {
    for (const point of candidates) {
      const bearing = siteBearing(ship, point)
      // Never offer a fresh collection on top of an old one, even when
      // moving the ship has brought a different kind into the same place.
      if (
        point !== saved &&
        (nearby.some((sample) => siteDistance(radius, point, sample) <= 2 * samplingRadius) ||
          bearings.some((other) => Math.abs(turnBetween(other, bearing)) < 25))
      )
        continue
      const { height, hazard } = ground(point)
      if (hazard) continue
      if (!clear(exit, exit.altitude, point) && (point !== saved || !aroundGear(point, bearing)))
        continue
      if (!clear(point, height, ship)) continue
      // A pilot can stop at the near edge of the last marker. Allow the
      // whole sampling radius when checking gear clearance on the next leg.
      const previous = sites.at(-1)
      if (previous && point !== saved && !clear(previous, previous.altitude, point, samplingRadius))
        continue
      const { latitude, longitude } = point
      const { name, finding } = describe(random, findings, kind, point)
      sites.push({
        kind,
        latitude,
        longitude,
        altitude: height,
        name,
        finding,
        sampled: point === saved,
      })
      if (point !== saved) bearings.push(bearing)
      break
    }
  }
  return sites
}
