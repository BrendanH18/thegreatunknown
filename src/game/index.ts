import { relativeState } from '../core'
import type { Flight, Journal, Mode, Outcome, Progression } from '../core/contracts'
import {
  dataAward,
  items,
  nameKey,
  price,
  validateJournal,
  validId,
  validName,
  validStar,
} from './validation'

export { createSaveStore } from './storage'

const accept = (message: string): Outcome => ({ accepted: true, message })
const reject = (message: string): Outcome => ({ accepted: false, message })

function objective(j: Journal) {
  if (j.mode === 'sol') {
    if (!j.discoveries.some((d) => d.bodyId === 'earth')) return 'Scan Earth'
    if (!j.sampled.includes('earth')) return 'Collect orbital dust within 500 km of Earth'
    if (!j.discoveries.some((d) => d.bodyId === 'moon'))
      return 'Target the Moon and plan a prograde transfer'
    if (!j.sampled.includes('moon'))
      return 'Burn retrograde for lunar capture and collect dust within 500 km'
  }
  if (!j.discoveries.length)
    return j.mode === 'sandbox' ? 'Sandbox · Select a survey target' : 'Scan your starting world'
  if (!j.upgrades.jump) return 'Collect dust and unlock jump · 2 data + 1 resource'
  return 'Chart another world or jump to a new star'
}

export function createProgression(mode: Mode, seed: number, saved?: Journal): Progression {
  const level = mode === 'sandbox' ? 3 : 0
  const j =
    saved === undefined
      ? {
          mode,
          seed,
          discoveries: [],
          visited: [],
          sampled: [],
          data: 0,
          resources: 0,
          cooldown: 0,
          objective: 'Survey',
          upgrades: { engine: level, scanner: level, shield: level, jump: level },
        }
      : { ...structuredClone(saved) }
  validateJournal(j)
  if (j.mode !== mode || j.seed !== seed) throw new RangeError('Wrong flight')
  j.objective = objective(j)
  const visited = new Set(j.visited)
  const offset = { position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 } }
  let scanning: string | null = null
  let progress = 0
  let disposed = false

  function visit(id: string) {
    if (visited.has(id) || !validId(id)) return
    visited.add(id)
    j.visited = [...visited]
  }

  function cancel(reason?: string) {
    if (reason && scanning) j.objective = `${reason} · ${objective(j)}`
    scanning = null
    progress = 0
  }

  // Use the targeted body's mean surface, even across an SOI boundary.
  function near({ primary, target, ship }: Flight, metres: number) {
    if (!target || primary.body.id !== ship.frameId || !(target.body.radius > 0)) return false
    relativeState(target.frame, primary.frame, offset)
    const x = ship.position.x - offset.position.x
    const y = ship.position.y - offset.position.y
    const z = ship.position.z - offset.position.z
    const height = Math.sqrt(x * x + y * y + z * z) - target.body.radius
    return height >= 0 && height <= metres
  }

  function discover(f: Flight) {
    const b = f.target!.body
    const used = (name: string) => j.discoveries.some((d) => nameKey(d.name) === nameKey(name))
    let name = b.name.normalize('NFC')
    for (let n = j.discoveries.length + 1; !validName(name) || used(name); n++) name = 'World ' + n
    const award = dataAward(b.id)
    j.discoveries = [...j.discoveries, { bodyId: b.id, time: f.time, name, first: true }]
    j.data += award
    j.objective = `${name} · ${b.temperature} K · +${award} data. ${objective(j)}`
    cancel()
  }

  const scanRange = () => 1_000_000 * (1 + j.upgrades.scanner)
  return {
    journal: j,
    get scanProgress() {
      return progress
    },
    advance(f, seconds) {
      if (disposed) return
      if (f.paused) return cancel('Scan interrupted')
      if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('Invalid elapsed seconds')
      visit(f.primary.body.id)
      j.cooldown = Math.max(0, j.cooldown - seconds)
      if (j.cooldown < 1e-10) j.cooldown = 0
      if (!scanning) return
      if (scanning !== f.target?.body.id || !Number.isFinite(f.time)) return cancel('Target lost')
      if (!near(f, scanRange())) return cancel('Scan out of range')
      progress += (seconds * (1 + j.upgrades.scanner)) / 4
      if (progress >= 1 - 1e-12) discover(f)
    },
    act(action, f) {
      if (disposed) return reject('Survey closed')
      if (action.type === 'pause' || action.type === 'target') {
        if (action.type !== 'target' || action.id !== scanning) cancel('Scan cancelled')
        return reject('Flight control')
      }
      const body = f.target?.body
      switch (action.type) {
        case 'scan':
        case 'collect': {
          if (f.paused) return reject('Resume flight first')
          if (action.type === 'scan' && scanning) {
            cancel()
            return accept('Scan cancelled')
          }
          if (!body || !validId(body.id)) return reject('Select a survey target')
          const known = j.discoveries.find((d) => d.bodyId === body.id)
          if (action.type === 'scan') {
            if (known) return reject(`${known.name} · ${body.composition} · already surveyed`)
            if (!near(f, scanRange()))
              return reject(`Approach within ${scanRange() / 1000} km of ${body.name}`)
            scanning = body.id
            j.objective = objective(j)
            return accept(`Scanning ${body.name} · ${body.kind} · scan again to cancel`)
          }
          if (scanning || !known) return reject(`Finish scanning ${body.name} first`)
          if (j.sampled.includes(body.id)) return reject(`${known.name} already sampled`)
          if (!near(f, 500_000)) return reject(`Approach within 500 km of ${known.name}`)
          j.sampled = [...j.sampled, body.id]
          j.resources += 2
          j.objective = objective(j)
          return accept(`${known.name} orbital dust · +2 resources · ${body.composition}`)
        }
        case 'rename': {
          const d = j.discoveries.find((d) => d.bodyId === action.id)
          const name = action.name.normalize('NFC').trim()
          if (!d || !validName(name)) return reject('Choose a discovery and a valid name')
          if (j.discoveries.some((other) => other !== d && nameKey(other.name) === nameKey(name)))
            return reject('Name already taken')
          j.discoveries = j.discoveries.map((other) => (other === d ? { ...d, name } : other))
          j.objective = objective(j)
          return accept(`${d.name} renamed to ${name}`)
        }
        case 'upgrade': {
          const item = action.item
          if (!items.includes(item)) return reject('Unknown upgrade')
          const n = j.upgrades[item] + 1
          if (n > 3) return reject('Maximum level')
          const { data, resources } = price(item, n)
          const cost =
            `${data} data` +
            (resources ? ` and ${resources} resource${resources === 1 ? '' : 's'}` : '')
          if (j.data < data || j.resources < resources) return reject(`Requires ${cost}`)
          j.data -= data
          j.resources -= resources
          j.upgrades = { ...j.upgrades, [item]: n }
          j.objective = objective(j)
          return accept(`${item} level ${n} · spent ${cost}`)
        }
        case 'jump': {
          const drive = j.upgrades.jump
          if (!drive) return reject('Unlock the jump drive first')
          if (j.cooldown) return reject(`Drive cooling · ${Math.ceil(j.cooldown)} s`)
          const { ship, controls } = f
          if (!validStar(action.star) || f.sources.some((s) => s.body.id === action.star.id))
            return reject('Choose a different star')
          if (
            f.paused ||
            ship.landed ||
            f.density !== 0 ||
            !Number.isFinite(f.time) ||
            !Number.isFinite(f.altitude) ||
            f.altitude <= 0 ||
            !(ship.integrity > 0 && ship.integrity <= 1) ||
            !(ship.heat >= 0 && ship.heat < 1) ||
            Object.values(controls).some((axis) => axis !== 0) ||
            f.warp !== 1 ||
            f.rails
          )
            return reject('Coast at 1× in open space with a flightworthy ship')
          const fuelKg = 500 / drive
          if (!Number.isFinite(ship.fuel) || ship.fuel < fuelKg)
            return reject(`Need ${fuelKg} kg of fuel`)
          cancel()
          j.cooldown = 60 / drive
          visit(action.star.id)
          return {
            accepted: true,
            message: `Jump to ${action.star.name} · ${fuelKg} kg`,
            jump: { fuelKg, cooldownSeconds: j.cooldown },
          }
        }
        default:
          return reject('Not a survey command')
      }
    },
    stats: () => ({
      scanning: scanning ?? '',
      progress,
      cooldown: j.cooldown,
      discoveries: j.discoveries.length,
    }),
    dispose() {
      disposed = true
      cancel()
    },
  }
}
