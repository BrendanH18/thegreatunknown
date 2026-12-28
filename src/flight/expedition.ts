import type {
  Body,
  ExcursionDisplay,
  Expedition,
  FieldSample,
  FieldSite,
  Journal,
  LandingCommand,
  LandingMap,
  LandingSite,
  Surface,
  Traverse,
  WalkPose,
} from '../core/contracts'
import { sampleLimit, samplingRadius } from '../core/field'
import { createFieldSites, createFieldStakes } from '../game/fieldSites'
import { createTraverse } from '../physics/traverse'
import { siteBearing, siteDistance } from '../planet/footing'

export interface FieldOptions {
  seed?: number
  journal?: Journal
  legacyLanding?: string | null
  expedition?: Expedition
}

type Live = { -readonly [Key in keyof ExcursionDisplay]: ExcursionDisplay[Key] }
const neutral = { forward: 0, strafe: 0, turn: 0, brisk: false }
const axis = (n: number) => (Number.isFinite(n) ? Math.max(-1, Math.min(1, n)) : 0)
const outOfReach = 'Move within ' + samplingRadius + ' m to collect'

/** The visit log and the walker have different lifetimes. Only the samples
 * travel to the next world. The ship remains the origin for boarding. */
export function createExpedition(surface: Surface, map: LandingMap, options: FieldOptions) {
  const seed = options.seed ?? 1
  const journal = options.journal
  const legacy = options.legacyLanding
  const samples: FieldSample[] = options.expedition?.samples.slice() ?? []
  const input = { ...neutral }
  let walk: Traverse | undefined
  let display: Live | null = null
  let sites: FieldSite[] = []
  let stakes: ReturnType<typeof createFieldStakes> | undefined
  let radius = 0
  let message = ''
  let recorded = false

  function release() {
    Object.assign(input, neutral)
  }
  function close() {
    release()
    walk?.dispose()
    walk = undefined
    display = null
    sites = []
    stakes = undefined
    message = ''
  }
  function update() {
    if (!walk || !display) return
    const d = display
    const target = sites[d.selected]
    d.walker = walk.pose
    if (stakes) d.stakes = stakes(walk.pose)
    d.shipDistance = walk.shipDistance
    d.shipBearing = walk.shipBearing
    d.speed = walk.speed
    d.canBoard = walk.canBoard
    d.distance = target ? siteDistance(radius, walk.pose, target) : walk.shipDistance
    d.bearing = target ? siteBearing(walk.pose, target) : walk.shipBearing
    d.canSample =
      !!target &&
      !target.sampled &&
      d.distance <= samplingRadius &&
      recorded &&
      samples.length < sampleLimit
    // A shortcut can arrive mid-stride. Walking into reach need not send a new input.
    if (d.canSample && message === outOfReach) message = ''
    d.message =
      walk.blocked ||
      (!recorded ? 'Visit log full · sampling unavailable' : '') ||
      (samples.length >= sampleLimit ? 'Field log full' : '') ||
      message
  }
  function open(body: Body, ship: LandingSite, saved?: WalkPose) {
    if (walk) return
    const candidate = createTraverse(body, surface, map, ship, saved)
    try {
      sites = createFieldSites(seed, body, surface, map, ship, samples).slice()
      radius = body.radius
      stakes = createFieldStakes(radius, ship, sites, samples)
      recorded = !journal || journal.visited.includes(body.id) || legacy === body.id
      let selected = -1
      let nearest = Infinity
      for (let i = 0; i < sites.length; i++) {
        const site = sites[i]!
        const distance = siteDistance(radius, candidate.pose, site)
        if (saved && site.sampled && distance <= samplingRadius) {
          selected = -1
          break
        }
        if (!site.sampled && distance < nearest) {
          nearest = distance
          selected = i
        }
      }
      message = !sites.length ? 'No survey sites here · explore on foot' : ''
      walk = candidate
      display = {
        walker: candidate.pose,
        speed: 0,
        shipDistance: 0,
        shipBearing: 0,
        canBoard: false,
        sites,
        stakes: stakes(candidate.pose),
        selected,
        distance: 0,
        bearing: 0,
        canSample: false,
        message,
      }
      update()
    } catch (error) {
      candidate.dispose()
      stakes = undefined
      walk = undefined
      display = null
      sites = []
      throw error
    }
  }
  function command(c: LandingCommand, time: number) {
    if (!walk || !display) return
    switch (c.type) {
      case 'walk':
        input.forward = axis(c.forward)
        input.strafe = axis(c.strafe)
        input.turn = axis(c.turn)
        input.brisk = c.brisk === true
        if (input.forward || input.strafe || input.turn) message = ''
        break
      case 'guide':
        if (!Number.isInteger(c.index) || c.index < -1 || c.index >= sites.length) return
        display.selected = c.index
        message = ''
        break
      case 'face':
        walk.face(display.bearing)
        message = ''
        break
      case 'sample': {
        const index = display.selected
        const site = sites[index]
        if (!site) {
          message = sites.length ? 'Choose a site to collect a sample' : 'No survey sites here'
          break
        }
        if (site.sampled) {
          message = 'Already sampled · choose another site or return to the ship'
          break
        }
        if (!display.canSample) {
          message = outOfReach
          break
        }
        const { latitude, longitude, altitude, kind } = site
        samples.push(
          Object.freeze({ bodyId: walk.pose.bodyId, latitude, longitude, altitude, kind, time }),
        )
        sites[index] = { ...site, sampled: true }
        message = site.finding
        break
      }
      case 'board':
        if (walk.canBoard) return close()
        display.selected = -1
        message = 'Return to the ship to board'
        break
      default:
        return
    }
    update()
  }
  return {
    open,
    command,
    release,
    get display() {
      return display
    },
    get samples(): readonly FieldSample[] {
      return samples
    },
    step(seconds: number) {
      if (!walk) return
      walk.step(seconds, input)
      update()
    },
    snapshot(): Expedition {
      return { walker: walk ? { ...walk.pose } : null, samples: samples.slice() }
    },
    stats: () => ({
      outside: !!walk,
      samples: samples.length,
      sites: sites.length,
      selected: display?.selected ?? -1,
      ...walk?.stats(),
    }),
    dispose: close,
  }
}
