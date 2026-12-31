import type {
  Body,
  Discovery,
  FieldSample,
  Flight,
  GravitySource,
  Mission,
  MissionBoard,
  MissionBrief,
  MissionKind,
  MissionOrder,
  MissionProof,
  MissionReport,
  MissionScene,
  MissionStep,
  PortId,
  ReturnTarget,
} from '../core/contracts'
import { boardingRadius, coordinates, sampleLimit, samplingRadius } from '../core/field'
import {
  baselineDegrees,
  bearingSteps,
  climbSteps,
  missionDone,
  missionPlans,
  nextPort,
  readingAngle,
  sampleAngle,
  transectDegrees,
} from '../core/missions'
import { highOrbitAltitude, highOrbitFeeKg, pilotRange, portIds, portNames } from '../core/ports'
import { departureProblem, floorRadius, jumpArrival, parkingRadius } from '../autopilot/orbits'
import { firstHop, hopBetween, leastTransfer } from '../autopilot/route'
import { apsisSpeed } from '../physics/kepler'
import { inner, norm } from '../physics/vectors'
import { engineExhaust } from '../ship/burn'
import { needsSurveyTurn, orbitStep } from './missionBearing'
import {
  aboveGround,
  ascentStep,
  climbSchedule,
  gentleLabel,
  handHint,
  handRule,
  idealMargin,
  jumpLeadsBack,
  lastLeg,
  launchAdvice,
  orbitOutOfReach,
  returnRoute,
  returnWarning,
  service,
  transferMargin,
  wantsTank,
  wayUp,
} from './missionLaunch'
import { canCoastForReading, inOrbit, separation } from './missionOrbit'
import { canScanAboveAir, missionOffers, needsReturnPlan } from './missionOffers'
import { dustRange, relayDiscountPercent, scanRange, spectrometerBonusPercent } from './payload'

const purpose: Record<MissionKind, string> = {
  survey: 'Start a record of this world. Pair its first scan with a sample of orbital dust.',
  shakedown:
    'Equip the next survey. The Spectrometer extends scan range. The Relay saves fuel between stars.',
  baseline: 'How does the star’s height above the horizon change as you travel around this world?',
  field:
    'How uneven is the ground? Compare the heights of two field sites and bring both samples into orbit.',
  return:
    'Revisit an earlier discovery. Measure the star’s angle to the horizon and the time since your first scan.',
  delivery:
    'How quickly can a fresh field sample reach the station above it? Time the trip from collection to docking.',
  transect:
    'Does the ground rise or fall farther from camp? Compare a new site with the last sample taken here before this mission.',
  circuit: 'Time the trip between two stations so crews can plan future sample transfers.',
  voyage:
    'How long does a survey under another star take? Bring back dust and mark your return with a scan.',
}

function elapsed(seconds: number) {
  if (seconds > 0 && seconds < 0.1) return 'under 0.1 s'
  if (seconds < 60) return +seconds.toFixed(1) + ' s'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return minutes + ' min ' + Math.floor(seconds % 60) + ' s'
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return hours + ' h ' + (minutes % 60) + ' min'
  return Math.floor(hours / 24) + ' d ' + (hours % 24) + ' h'
}

function elevation(degrees: number) {
  if (!degrees) return 'on the horizon'
  const angle = Math.abs(degrees)
  const label = angle < 0.1 ? 'under 0.1' : angle.toFixed(1)
  return label + '° ' + (degrees > 0 ? 'above' : 'below') + ' the horizon'
}

function heightChange(a: FieldSample, b: FieldSample) {
  const difference = b.altitude - a.altitude
  const metres = Math.abs(difference)
  if (metres < 0.1) return 'The two heights differ by less than 0.1 m.'
  return `The new site is ${metres.toFixed(1)} m ${difference > 0 ? 'higher' : 'lower'}.`
}

// The second stop on a circuit and the dust on a voyage are away from the anchor.
function stepBody(order: MissionOrder, index: number, first?: MissionProof) {
  if (index === 1) {
    if (order.kind === 'circuit') return nextPort[order.bodyId as PortId]
    if (order.kind === 'voyage') return first?.bodyId
  }
  return order.bodyId
}

// An ordinary release leaves the pilot deep in Jupiter's gravity well.
// Even an ideal impulse at periapsis must lift the far side to the SOI.
// This can rule out a direct transfer, never promise an affordable one.
export function needsStormwatchLift({ primary, orbit, ship }: Flight) {
  const { body, soi } = primary
  const { periapsis, apoapsis } = orbit
  if (body.id !== 'jupiter' || !apoapsis || apoapsis >= soi) return false
  return (
    apsisSpeed(body.mu, periapsis, soi) - apsisSpeed(body.mu, periapsis, apoapsis) > ship.deltaV
  )
}

const liftKm = (highOrbitAltitude / 1000).toLocaleString('en-CA')
const stormwatchPlan =
  'A full tank won’t reach Saturn from Stormwatch. Choose Service ship → Quote high orbit → Confirm departure. ' +
  `The tug charges ${highOrbitFeeKg} kg of fuel to reach ${liftKm} km above Jupiter. Saturn can take over two hours at maximum warp. Choose Fast → to shorten long coasts.`

const boundOrbit =
  'Keep the entire orbit clear of terrain and air. Hovering or docking won’t count.'

function instruction(
  order: MissionOrder,
  type: MissionProof['type'],
  index: number,
  name: string,
  travel: string,
  body?: Body,
  reference?: FieldSample,
): MissionStep {
  const { kind } = order
  switch (type) {
    case 'discover':
      return kind === 'voyage'
        ? {
            label: 'Scan a new world in another system',
            hint: 'Galaxy → Browse stars → Survey targets, or Regions once that list is empty. Check fuel for both jumps. After arrival, target an unscanned planet or moon and choose Scan.',
          }
        : {
            label: 'Make the first scan',
            hint: 'Select this world in Target, then Scan. Stay in range without pausing until the scan finishes.',
          }
    case 'dust': {
      // A voyage may not have chosen a world yet. A mission's home system
      // may also be out of view. Never guess the height from its name.
      const label = kind === 'voyage' ? 'Collect dust at the new world' : 'Collect orbital dust'
      if (!body) return { label, hint: `Target ${name}. Choose Collect in the range shown.` }
      const km = dustRange(body) / 1000
      const air = body.atmosphere?.top
      return {
        label: kind === 'voyage' ? label : `${label} within ${km} km`,
        hint: air
          ? `Target ${name}. Stay above ${Math.ceil(air / 1000)} km to avoid the atmosphere. Choose Collect within ${km} km.`
          : `Target ${name}. Choose Collect at a height of 0–${km} km above its mean surface.`,
      }
    }
    case 'reading':
      if (kind === 'baseline' && index === 1)
        return {
          label: `Take a second reading at least ${baselineDegrees}° away`,
          hint: 'Coast only in a clear orbit with the engine off. Watch the angle at time warp, then slow to 1× and choose Scan. Turning the ship in place won’t count.',
        }
      return {
        label: kind === 'baseline' ? 'Take a first reading' : `Return to ${name} and scan`,
        hint:
          travel +
          'Target this world. In free flight above the atmosphere, choose Scan at 1× and stay in range.',
      }
    case 'sample':
      if (kind === 'transect')
        return {
          label: `Sample at least ${transectDegrees}° from camp`,
          hint: `Reference site ${reference ? coordinates(reference) : 'in Field log'}. Plan a new landing with Mark. Step outside and Collect sample. Closer samples stay in the Field log.`,
        }
      return index
        ? {
            label: 'Sample a different site',
            hint: 'Choose another uncollected site. Use Face target, walk to the marker and Collect sample.',
          }
        : {
            label: 'Collect a new field sample',
            hint: `Flights → Landing controls. Land, Step outside and choose a site. Walk within ${samplingRadius} m and choose Collect sample.`,
          }
    case 'orbit':
      return {
        label: 'Return to a bound orbit',
        hint:
          travel ||
          'Guide to ship → Board → Launch. On airless worlds try Auto → To orbit. ' + boundOrbit,
      }
    case 'dock': {
      const port = portNames[stepBody(order, index) as PortId]
      const approach =
        kind === 'circuit' && order.bodyId === 'jupiter'
          ? 'If distant, choose Quote transfer and confirm the transfer or tow. Use Guided approach, then Capture when ready.'
          : 'Use Quote transfer if distant, then Guided approach. Choose Capture when ready.'
      return {
        label: `Dock at ${port}`,
        hint: travel + 'Flights → Space stations. ' + approach,
      }
    }
    case 'depart':
      return {
        label: 'Depart with an instrument',
        hint: 'In Space stations, fit the Spectrometer or Relay, then Depart. Left with the standard payload? Dock again to refit.',
      }
  }
}

function measurement(proof: MissionProof, scene: MissionScene, name: string, m: Mission) {
  switch (proof.type) {
    case 'reading':
      return `${(proof.height / 1000).toFixed(1)} km up · ${proof.speed.toFixed(1)} m/s · Star ${elevation(proof.elevation)}`
    case 'sample': {
      const site = scene.samples[proof.index]!
      const camp = m.reference === null ? '' : ' · Camp ' + coordinates(scene.samples[m.reference]!)
      return (
        `#${proof.index + 1} ${site.kind} · ${coordinates(site)} · Ground height ${site.altitude.toFixed(1)} m` +
        camp
      )
    }
    case 'dock':
      return `${portNames[proof.bodyId as PortId]} · Visit ${proof.call}`
    case 'depart':
      return proof.payload === 'relay' ? 'Relay fitted' : 'Spectrometer fitted'
    case 'discover':
    case 'dust':
    case 'orbit':
      return `${name} · ${elapsed(proof.time - m.started)} after acceptance`
  }
}

function result(m: Mission, scene: MissionScene, firstScan?: number) {
  const [a, b, c] = m.proofs
  if (!a) return
  switch (m.kind) {
    case 'survey':
      return `Collected orbital dust ${elapsed(b!.time - a.time)} after the first scan.`
    case 'shakedown':
      if (b?.type === 'depart') {
        const effect =
          b.payload === 'relay'
            ? `The Relay cuts jump fuel and cooldown by ${relayDiscountPercent}% with a drive.`
            : `The Spectrometer increases scan range and speed by ${spectrometerBonusPercent}%.`
        return `${elapsed(b.time - a.time)} from capture to departure. ` + effect
      }
      return
    case 'baseline':
      if (a.type === 'reading' && b?.type === 'reading')
        return `Readings ${readingAngle(a, b).toFixed(1)}° apart. Star elevation went from ${a.elevation.toFixed(1)}° to ${b.elevation.toFixed(1)}°.`
      return
    case 'return':
      if (a.type === 'reading') {
        const when =
          firstScan === undefined ? '' : ' · ' + elapsed(a.time - firstScan) + ' since discovery'
        return 'Star ' + elevation(a.elevation) + when + '.'
      }
      return
    case 'field':
      if (a.type === 'sample' && b?.type === 'sample')
        return (
          heightChange(scene.samples[a.index]!, scene.samples[b.index]!) +
          ' Both samples reached orbit.'
        )
      return
    case 'delivery':
      return `From collection to capture at ${portNames[m.bodyId as PortId]} in ${elapsed(b!.time - a.time)}.`
    case 'transect':
      if (a.type === 'sample' && m.reference !== null) {
        const camp = scene.samples[m.reference]!
        const site = scene.samples[a.index]!
        return `${sampleAngle(camp, site).toFixed(3)}° from camp. ${heightChange(camp, site)}`
      }
      return
    case 'circuit':
      return `${portNames[a.bodyId as PortId]} to ${portNames[b!.bodyId as PortId]} in ${elapsed(b!.time - a.time)} between captures.`
    case 'voyage':
      return `Returned with dust. The trip from acceptance to the final scan took ${elapsed(c!.time - m.started)}.`
  }
}

/** Index the paused flight once, including while remote names are still arriving. */
export function buildMissionBoard(
  scene: MissionScene,
  targets: readonly ReturnTarget[],
  notice: string,
  searching: boolean,
): MissionBoard {
  const { flight, journal, ledger, merit } = scene
  const { local, returns } = missionOffers(scene, targets)
  const star = flight.sources[0]?.body
  const discoveries = new Map<string, Discovery>()
  for (const d of journal.discoveries) discoveries.set(d.bodyId, d)
  const localBodies = new Map<string, Body>()
  const places = new Map<string, ReturnTarget>()
  if (star) {
    for (const { body } of flight.sources) {
      localBodies.set(body.id, body)
      places.set(body.id, {
        bodyId: body.id,
        name: discoveries.get(body.id)?.name ?? body.name,
        systemId: star.id,
        system: star.id === 'sun' ? 'Sol' : star.name,
      })
    }
  }
  for (const target of targets) places.set(target.bodyId, target)
  const name = (id: string) => places.get(id)?.name ?? discoveries.get(id)?.name ?? id
  // Target displays the alias. The flight computer lists the original local name.
  function travelTo(id: string, systemId: string) {
    if (systemId !== star?.id) return 'Review the return jump and fuel cost in Galaxy. '
    if (flight.excursion) return 'Board and launch into orbit. '
    if (flight.ship.landed) return 'Launch into orbit. '
    if (id === flight.primary.body.id) return ''
    const localName = localBodies.get(id)?.name
    return localName ? `Use Autopilot → Fly to… → ${localName}. ` : 'Fly to the selected world. '
  }
  function route(order: MissionOrder, index: number, first?: MissionProof) {
    if (order.kind === 'voyage' && !index && !('filed' in order)) return
    const id = stepBody(order, index, first)
    // From another star the next station may still be unvisited. The
    // verified first stop can guide the pilot to the same system.
    const place =
      order.kind === 'circuit' && order.systemId !== star?.id
        ? places.get(order.bodyId)
        : id && places.get(id)
    if (!place || (place.systemId !== order.systemId && !(order.kind === 'voyage' && index === 1)))
      return
    const { bodyId, systemId } = place
    const nearby = systemId === star?.id
    if (nearby && !localBodies.has(bodyId)) return
    if (
      nearby &&
      bodyId === flight.primary.body.id &&
      (flight.target?.body.id === bodyId ||
        !['discover', 'reading', 'dust'].includes(missionPlans[order.kind].steps[index]!))
    )
      return
    const label = nearby ? 'Target ' + place.name : 'Find ' + place.system + ' in Galaxy'
    return { label, bodyId, systemId }
  }
  function brief(order: MissionOrder | Mission | MissionReport): MissionBrief {
    const { kind, bodyId, systemId } = order
    const plan = missionPlans[kind]
    const m = 'proofs' in order ? order : undefined
    const completed = m?.proofs.length ?? 0
    const done = m && missionDone(m)
    const lift =
      kind === 'circuit' &&
      bodyId === 'jupiter' &&
      !done &&
      (!completed || needsStormwatchLift(flight))
    const place = places.get(bodyId)
    const system = place?.systemId === systemId ? place.system : systemId === 'sun' ? 'Sol' : ''
    const reference =
      kind !== 'transect'
        ? undefined
        : m
          ? scene.samples[m.reference!]
          : scene.samples.findLast((s) => s.bodyId === bodyId)
    let climbing = false
    const steps = plan.steps.map((type, i) => {
      const proof = m?.proofs[i]
      const id = stepBody(order, i, m?.proofs[0])
      const travel =
        id && (type === 'reading' || type === 'dock' || (type === 'orbit' && systemId !== star?.id))
          ? travelTo(id, systemId)
          : ''
      const step = instruction(
        order,
        type,
        i,
        id ? name(id) : 'the new world',
        travel,
        id ? localBodies.get(id) : undefined,
        reference,
      )
      if (m && i === completed && (type !== 'sample' || id !== flight.primary.body.id)) {
        if (flight.excursion)
          return {
            ...step,
            hint: 'Return to the ship to review the next step.',
            detail: missionHint(scene),
          }
        const advice = launchAdvice(scene, m, type, id === flight.primary.body.id)
        if (advice) {
          climbing = true
          return { ...step, ...advice }
        }
      }
      if (lift && i === 1)
        return {
          ...step,
          hint: 'After the lift, check the estimate in Autopilot → Fly to… → Saturn.',
          ...(m && completed === 1 && { detail: missionHint(scene) }),
        }
      if (proof && m) return { ...step, detail: measurement(proof, scene, name(proof.bodyId), m) }
      if (m && i === completed) {
        const detail = missionHint(scene)
        // The ship is on its way up. Boarding and launching are done.
        if (type !== 'orbit' || id !== flight.primary.body.id || flight.ship.landed)
          return { ...step, detail }
        return { ...step, detail, hint: handHint(scene) ? handRule(scene) : boundOrbit }
      }
      return step
    })
    const destination = name(bodyId)
    const catalogueName = place?.catalogueName ?? localBodies.get(bodyId)?.name
    let warning = ''
    const next = done ? undefined : plan.steps[completed]
    const here = bodyId === flight.primary.body.id
    // Warn about a landing only while there is still a sample to land for.
    if (here && next === 'sample') {
      warning = returnWarning(scene)
      if (
        bodyId === 'moon' &&
        !completed &&
        !flight.ship.landed &&
        (!warning || returnRoute(scene).refuel)
      )
        warning +=
          ' For a lunar round trip, refuel at Far Lantern, move clear and use Autopilot → Change altitude to reach a 104 km orbit.'
    }
    if (m && next === 'orbit') warning = wayBack(scene, m, destination, system)
    if (!done && !climbing && bodyId === 'earth' && kind === 'circuit')
      warning =
        ' Refuel at Meridian and move clear before flying to the Moon. Lunar field missions are available there.'
    const summary = done ? result(m, scene, discoveries.get(bodyId)?.time) : undefined
    const link =
      climbing ||
      (m && flight.ship.landed && !done) ||
      (done && !('filed' in order)) ||
      (lift && completed === 1)
        ? undefined
        : route(order, done ? 0 : completed, m?.proofs[0])
    return {
      kind,
      bodyId,
      systemId,
      title: plan.title,
      destination,
      ...(kind === 'return' && catalogueName && catalogueName !== destination && { catalogueName }),
      system,
      description: lift && !climbing ? stormwatchPlan : purpose[kind] + warning,
      reward: plan.reward,
      steps,
      completed,
      ...(summary && { result: summary }),
      ...('filed' in order && { filed: order.filed }),
      ...(link && { route: link }),
    }
  }
  return {
    merit,
    notice,
    searching,
    active: ledger.active && brief(ledger.active),
    offers: local.map(brief),
    returns: returns.map(brief),
    reports: ledger.reports.map(brief).reverse(),
  }
}

function fieldHint(scene: MissionScene, m: Mission) {
  const { flight, samples, landingOpen } = scene
  if (samples.length >= sampleLimit) return 'Field log full · Check Missions'
  const walk = flight.excursion
  const camp = m.reference !== null ? samples[m.reference] : undefined
  if (!walk) {
    if (flight.ship.landed) return landingOpen ? 'Step outside' : 'Landing controls → Step outside'
    if (m.bodyId === 'moon' && flight.altitude > 300_000)
      return flight.ship.fuel < 14_000
        ? 'Refuel at Far Lantern before descent'
        : 'Autopilot → Change altitude to 104 km'
    // Say so again before the pilot leaves orbit.
    if (inOrbit(flight)) {
      const { via, refuel, engine, tight } = returnRoute(scene)
      if (via === 'none') return 'Don’t land · No way back to orbit'
      if (refuel)
        return m.bodyId === 'moon'
          ? 'Refuel at Far Lantern before descent'
          : 'No return to orbit on this fuel · See Missions'
      if (via !== 'orbit' || engine > scene.journal.upgrades.engine)
        return 'No return to orbit on one tank · See Missions'
      if (tight) return 'Tight fuel for the return · See Missions'
    }
    if (camp) return `Land at least ${transectDegrees}° from camp`
    if (landingOpen) return 'Land on clear ground to collect a sample'
    return 'Land via Flights → Landing controls'
  }
  const site = walk.sites[walk.selected]
  // The walking route contains at most four sites, separate from the field log.
  if (walk.sites.every((s) => s.sampled)) return 'No new sites · Land elsewhere'
  if (!site || site.sampled) return 'Choose an uncollected field site'
  if (camp) {
    const angle = sampleAngle(camp, site)
    if (angle < transectDegrees) return `Too close · Sample at least ${transectDegrees}° away`
  }
  return walk.canSample ? 'Collect sample' : `Face target · Walk within ${samplingRadius} m`
}

function ascentHint({ flight }: MissionScene) {
  const { position, velocity } = flight.ship
  return ascentStep(flight, inner(position, velocity) / norm(position))
}

/** Advice for a ship without the fuel for orbit from here. */
function shortOfOrbit(scene: MissionScene) {
  const { flight, journal } = scene
  const { ship, primary } = flight
  // Service opens only above the terrain and air.
  if (journal.mode === 'sandbox') {
    if (!aboveGround(flight)) return
    if (wantsTank(flight)) return service
  }
  const circular = Math.sqrt(primary.body.mu / norm(ship.position))
  const speed = norm(ship.velocity)
  const slow = journal.mode === 'sandbox' && speed < circular / 4
  if (!slow && ship.deltaV + speed >= circular) return
  const way = wayUp(scene)
  if (way === 'jump') return 'Galaxy · Jump away and back'
  if (way === 'none') return orbitOutOfReach
}

/** Ask for the steps Fly to wants first, rather than a course it refuses. */
function transferHint({ primary, orbit, sources, reliefBound }: Flight, target: GravitySource) {
  const { body } = primary
  const hazard = body.radius + Math.max(body.atmosphere?.top ?? 0, reliefBound ?? 0)
  // A path that leaves this world can already be on its way there.
  if (
    (orbit.apoapsis ?? Infinity) < primary.soi &&
    departureProblem(primary, orbit, hazard, floorRadius(body, null))
  )
    return 'Autopilot → Change altitude, then Fly to…'
  const from = sources.find((source) => source.body.id === body.id)
  const to = sources.find((source) => source.body.id === target.body.id)
  if (from && to && !hopBetween(from, to) && body.kind !== 'star')
    return 'Autopilot → Fly to the parent planet first'
  return 'Autopilot → Fly to the target'
}

/** How the next transfer to this world compares with a full tank, from its ideal
 * cost. Sol has stations on the way to its outer worlds. */
function reach({ flight, journal }: MissionScene, id: string) {
  const { sources, primary, ship } = flight
  const to = sources.find(({ body }) => body.id === id)
  const from = sources.find(({ body }) => body.id === primary.body.id)
  if (!to || !from || from.body.kind === 'star') return
  const direct = hopBetween(from, to)
  if (sources[0]!.body.id === 'sun' && (!direct || portIds.some((port) => port === id))) return
  const stop = direct ? to : firstHop(sources, from, to)
  const parking = stop && parkingRadius(stop, null)
  if (!parking) return
  const r = norm(ship.position)
  const cost = leastTransfer(sources, from, stop, r, parking)
  const tank = (engine: number, fuel = 18_000) =>
    engineExhaust(engine) * Math.log1p(fuel / ship.dryMass)
  const engine = journal.upgrades.engine
  // Sandbox can refuel between burns. Nothing is out of reach for good.
  const sandbox = journal.mode === 'sandbox'
  const high = primary.body.radius + highOrbitAltitude
  const lofted = primary.body.id === 'jupiter' && r > high / 2
  if (primary.body.id === 'jupiter' && cost > tank(engine)) {
    // Stormwatch's tug starts long transfers far above Jupiter. That helps
    // towards the outer moons and other planets, not towards the inner moons.
    const lifted = leastTransfer(sources, from, stop, high, parking)
    const left = (level: number) => tank(level, 18_000 - highOrbitFeeKg)
    if (!lofted && transferMargin * lifted <= left(engine)) return 'lift'
    if (hopBetween(from, stop) === 'child') {
      // A moon close to Jupiter costs less from the station than from up here.
      if (lofted) return 'far'
      // Fresh from the station with the best engine, nothing is left to add.
      if (!sandbox && engine === 3 && ship.fuel >= 17_900) return 'never'
    } else if (!lofted) {
      // Pluto takes the best engine and a good window. Mercury and Venus are
      // too far even from up there.
      if (idealMargin * lifted <= left(3)) return engine === 3 ? 'lift' : 'far'
      return sandbox ? 'far' : 'never'
    }
  }
  if (!sandbox && idealMargin * cost > tank(3)) return 'never'
  if (cost > (sandbox ? tank(engine) : ship.deltaV)) return 'far'
  // The tug's fee is no reason to go back down for fuel.
  const full = lofted ? 17_900 - highOrbitFeeKg : 17_900
  if (transferMargin * cost > ship.deltaV && ship.fuel < full) return 'refuel'
}

/** What is left of the trip once the samples are aboard. */
function wayBack(scene: MissionScene, m: Mission, destination: string, system: string) {
  const { flight, journal } = scene
  const { sources, primary } = flight
  if (sources[0]?.body.id !== m.systemId)
    return ` Let the drive cool, then jump back${system && ' to ' + system}. If the jump arrives at another world, refuel there and fly back to ${destination}.`
  const sandbox = journal.mode === 'sandbox'
  if (primary.body.id === m.bodyId) {
    if (inOrbit(flight) || wayUp(scene) !== 'jump') return ''
    const arrival = jumpArrival(sources)?.body
    return (
      (sandbox
        ? ' Refuel once clear, then jump away and back.'
        : ' Jump away and back once clear.') +
      (arrival && arrival.id !== m.bodyId ? lastLeg(arrival.name, destination) : '')
    )
  }
  const range = reach(scene, m.bodyId)
  if (range === 'lift')
    return ` ${destination} is out of range on one tank from here. Dock at Stormwatch and choose Service ship → Quote high orbit → Confirm departure. The tug charges ${highOrbitFeeKg} kg of fuel. Then use Autopilot → Fly to… → ${destination}. The samples stay aboard.`
  if (range === 'never')
    return ` ${destination} is out of range on one tank from here. Choose Abandon mission to take another. The samples stay aboard.`
  if (range === 'far')
    return sandbox
      ? ` ${destination} is out of range on one tank from here. Refuel in open space between burns, or choose Abandon mission to take another. The samples stay aboard.`
      : ` ${destination} is out of range on the fuel aboard. Refuel first. A better engine also helps. The samples stay aboard.`
  if (
    !range &&
    hopBetween(primary, sources.find(({ body }) => body.id === m.bodyId) ?? primary) === null
  )
    return ''
  return ` ${range ? 'Refuel, then use' : 'Use'} Autopilot → Fly to… → ${destination}. Check the estimate first. If it is refused, wait for a better window.`
}

function dockHint({ flight }: MissionScene, id: PortId) {
  const station = flight.station
  if (station?.id === id && station.range > pilotRange) return 'Space stations → Quote transfer'
  if (!station?.selected || station.id !== id) return 'Flights → Space stations · ' + portNames[id]
  if (station.ready) return 'Capture at ' + portNames[id]
  return 'Guided approach · Capture when ready'
}

function scanHint(
  scene: MissionScene,
  type: 'discover' | 'dust' | 'reading',
  first?: MissionProof,
) {
  const { flight, journal, shipLog, merit } = scene
  const { ship, primary, altitude, target } = flight
  const selected = target?.body.id === primary.body.id
  if (altitude < 0) return bearingSteps.climb
  if (type === 'dust') {
    if (!selected) return 'Target this world to collect dust'
    const limit = dustRange(primary.body)
    return altitude > limit
      ? `Approach within ${limit / 1000} km for dust`
      : `Collect orbital dust · Within ${limit / 1000} km`
  }
  let bearing = ''
  if (type === 'reading') {
    if (ship.heat >= 1) return 'Let the ship cool before scanning'
    if (
      flight.density > 0 ||
      altitude <= (primary.body.atmosphere?.top ?? 0) ||
      (flight.clearance ?? altitude) <= 0
    )
      return 'Climb clear of terrain and air'
    if (first?.type === 'reading') {
      const angle = separation(flight, first)
      // Don't round an unfinished pass up to the required separation.
      const shown = +angle.toFixed(1)
      if (angle < baselineDegrees && !canCoastForReading(flight)) return bearingSteps.check
      if (angle < baselineDegrees)
        return shown === baselineDegrees
          ? `Keep coasting · Just under ${baselineDegrees}°`
          : `Coast · ${shown}° of ${baselineDegrees}°`
      bearing = shown + '° · '
    }
    if (flight.warp !== 1 || flight.rails) return bearing + 'Return to 1× to scan'
  }
  const covered = scene.landingOpen && type === 'reading' && first?.type === 'reading'
  if (!selected) return bearing + (covered ? 'Close panel → Target' : bearingSteps.target)
  if (type === 'discover' && !canScanAboveAir(scene)) return 'Upgrade scanner to stay above air'
  const limit = scanRange(journal.upgrades.scanner, shipLog.outfit, merit)
  if (altitude > limit) return bearing + `Approach within ${limit / 1000} km`
  if (covered) return bearing + 'Close panel → Scan at 1×'
  return bearing + (type === 'discover' ? 'Scan this world' : bearingSteps.scan)
}

/** Called in flight. Only the active proofs, current instruments and one indexed camp are needed. */
export function missionHint(scene: MissionScene): string {
  const m = scene.ledger.active
  if (!m) return ''
  if (missionDone(m))
    return scene.shipLog.berth ? 'Missions → File report' : 'Flights → Missions → File report'
  const { flight, shipLog } = scene
  const { ship, excursion, primary } = flight
  if (!(ship.integrity > 0)) return ''
  const index = m.proofs.length
  const next = missionPlans[m.kind].steps[index]!
  const id = stepBody(m, index, m.proofs[0])!
  const here = id === primary.body.id
  const homeSystem = flight.sources[0]?.body.id === m.systemId
  const forShepherd = m.kind === 'circuit' && m.bodyId === 'jupiter' && index === 1
  const range = next === 'orbit' && !here && homeSystem ? reach(scene, id) : undefined
  const lift = forShepherd || range === 'lift'
  if (shipLog.berth) {
    if (next === 'depart' && shipLog.berth.bodyId === id)
      return shipLog.outfit.payload === 'standard'
        ? 'Fit Spectrometer or Relay, then Depart'
        : 'Depart with your instrument'
    if (next === 'sample' && here && id === 'moon') return 'Service ship → Depart → Move clear'
    if (lift && shipLog.berth.bodyId === 'jupiter')
      return ship.fuel < 18_000
        ? 'Service ship → Quote high orbit'
        : 'Quote high orbit → Confirm departure'
    return 'Depart the station'
  }
  if (flight.station?.selected && here && next === 'sample' && id === 'moon')
    return 'Move clear before lowering orbit'
  if (lift && flight.station?.selected && flight.station.id === 'jupiter')
    return dockHint(scene, 'jupiter')
  if (flight.station?.selected && !(here && (next === 'dock' || next === 'depart')))
    return 'Close station to use flight controls'
  if (next !== 'sample' || !here) {
    if (excursion)
      return excursion.canBoard
        ? 'Board the ship'
        : `Guide to ship · Board within ${boardingRadius} m`
    const advice = launchAdvice(scene, m, next, here)
    if (advice) return advice.detail
  }
  if (m.kind === 'voyage' && next === 'discover')
    return homeSystem
      ? 'Browse stars → Survey targets or Regions'
      : 'Target a new planet or moon · Scan'
  if (!(m.kind === 'voyage' && next === 'dust') && !homeSystem) {
    if (scene.journal.cooldown > 0)
      return 'Drive cooling · ' + Math.ceil(scene.journal.cooldown) + ' s in flight'
    return 'Missions · Find the return system in Galaxy'
  }
  if (!here) {
    if (forShepherd && needsStormwatchLift(flight))
      return 'Space stations · Dock again at Stormwatch'
    if (range === 'lift') return 'Space stations · Dock at Stormwatch'
    if (next === 'dock')
      return (
        'Fly to ' + id[0]!.toUpperCase() + id.slice(1) + ' · Dock at ' + portNames[id as PortId]
      )
    if (next === 'dust' && flight.target?.body.id === id)
      return `Collect dust within ${dustRange(flight.target.body) / 1000} km`
    if (next === 'discover' && flight.target?.body.id === id) return 'Scan the target when in range'
    if (next === 'dust' && m.kind === 'voyage') return 'Return to the new world for dust'
    if (range === 'never') return 'Out of range on one tank · Abandon mission'
    if (range === 'far') return 'Out of range on this tank · See Missions'
    if (range === 'refuel' && scene.journal.mode === 'sandbox' && aboveGround(flight))
      return service
    return flight.target?.body.id === id
      ? transferHint(flight, flight.target)
      : 'Flights → Missions · Set target'
  }
  switch (next) {
    case 'dock':
      return dockHint(scene, id as PortId)
    case 'depart':
      return flight.station?.selected
        ? dockHint(scene, id as PortId)
        : 'Space stations · Dock again to refit'
    case 'orbit': {
      const { apoapsis } = flight.orbit
      const top = primary.body.atmosphere?.top
      if (id !== 'earth') {
        if (needsSurveyTurn(flight)) return orbitStep(flight)
        if (apoapsis === null || apoapsis >= primary.soi) return 'Orbit · Plan a bound path'
        if (!top || !needsReturnPlan(flight))
          return (
            handHint(scene) ??
            ascentHint(scene) ??
            shortOfOrbit(scene) ??
            `Raise the low point above ${top ? 'air and ' : 'the '}terrain`
          )
      }
      if (flight.altitude <= (top ?? 0) || flight.density > 0) {
        const gentle = climbSchedule(scene)
        if (ship.fuel > 0 && gentle && flight.altitude < gentle.height)
          return 'Level · ' + gentleLabel(gentle)
        const clear = id === 'earth' ? 120 : Math.ceil(top! / 1000)
        return ship.fuel > 0
          ? `Level · Full throttle past ${clear} km`
          : 'Out of fuel · Coast clear or reload'
      }
      if (flight.controls.throttle > 0) return 'Cut thrust · Coast above the air'
      if (!jumpLeadsBack(scene))
        return ascentHint(scene) ?? shortOfOrbit(scene) ?? climbSteps.sideways + ' to clear the air'
      return scene.journal.mode === 'sandbox'
        ? 'Refuel if needed · Jump away and back'
        : 'Galaxy · Jump away and back'
    }
    case 'sample':
      return fieldHint(scene, m)
    default:
      return scanHint(scene, next, m.proofs[0])
  }
}
