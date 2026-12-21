import { createRandom } from '../core'
import type { Authority, Body, BodyIdentity, CreateVoyage, Random } from '../core/contracts'
import { createNeighbourhood } from './neighbourhood'
import { address } from './starSchema'

// Validate the supplied root without advancing its stream. The one-word
// worker seed alone cannot distinguish all world seeds.
function checkedRoot(seed: number, random: Random) {
  const reference = createRandom(seed).fork('stars/1')
  const fork = random.fork.bind(random)
  const supplied = fork('stars/1')
  for (let i = 0; i < 4; i++) {
    if (reference.uint32() !== supplied.uint32()) throw new RangeError('Wrong universe seed')
  }
  return { ...random, fork }
}

// Only syntax errors become misses. In particular a worker or network
// RangeError must survive even when it occurs during an ID lookup.
function canonical(id: string) {
  if (typeof id !== 'string' || id.length > 30) return false
  if (id === 'sun' || /^hyg\/[1-9]\d{0,5}$/.test(id)) return true
  if (!id.startsWith('gen/1/')) return false
  try {
    address(id)
    return true
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    return false
  }
}

const solid = new Set<Body['kind']>(['rocky', 'ice', 'ocean', 'desert', 'volcanic', 'lava'])

export const createVoyage: CreateVoyage = async (
  mode,
  seed,
  random,
  jobs,
  signal,
  sandboxStarter = false,
) => {
  signal.throwIfAborted()
  if (mode !== 'sol' && mode !== 'sandbox' && mode !== 'unknown') {
    throw new RangeError('Invalid voyage mode')
  }
  const { lookup, live, findStarter, ...sky } = await createNeighbourhood(
    checkedRoot(seed, random),
    jobs,
    mode === 'unknown' || (mode === 'sandbox' && sandboxStarter),
    signal,
  )
  live.throwIfAborted()
  const home = mode === 'sandbox' ? sky.sol.star : sky.home
  const local = new Set(sky.sol.bodies.map((body) => body.id))

  function check(caller?: AbortSignal) {
    live.throwIfAborted()
    caller?.throwIfAborted()
  }

  async function resolve(id: string, caller?: AbortSignal) {
    check(caller)
    if (!canonical(id)) return undefined
    const result = await lookup(id, caller)
    check(caller)
    return result?.destination
  }

  // Extract a candidate parent only. Never infer existence from path
  // syntax: formation skips some slots and some entire systems.
  function root(id: string, starterId = sky.home.id) {
    // At most 30 characters for a v1 star and 12 for "/start/p8/m2".
    if (typeof id !== 'string' || id.length > 42) return
    if (local.has(id)) return 'sun'
    if (id.endsWith('/binary/b')) {
      const primary = id.slice(0, -'/binary/b'.length)
      return primary.startsWith('gen/') && primary !== starterId && canonical(primary)
        ? primary
        : undefined
    }
    const suffix = /\/(disk|start)\/p[0-8](?:\/m[0-2])?$/.exec(id)
    const key = suffix ? id.slice(0, suffix.index) : id
    if (key === 'sun' || !canonical(key)) return
    if (suffix && (suffix[1] === 'start') !== (key === starterId)) return
    return key
  }

  async function systemFor(key: string, caller: AbortSignal, starterId = sky.home.id) {
    if (key === 'sun') return sky.sol
    return (await lookup(key, caller, starterId))?.system
  }

  async function body(id: string, caller: AbortSignal) {
    check(caller)
    const key = root(id)
    if (!key) return null
    const system = await systemFor(key, caller)
    check(caller)
    return system?.bodies.find((candidate) => candidate.id === id) ?? null
  }

  const authority: Authority = {
    mode,
    seed,
    generatorVersion: 1,
    homeId: home.id,
    async star(id, caller) {
      const entry = await resolve(id, caller)
      check(caller)
      return entry?.available ? entry.star : null
    },
    async bodies(ids, caller, assisted = sandboxStarter) {
      check(caller)
      if (!Array.isArray(ids) || ids.length > 256) throw new RangeError('Invalid body batch')
      // Validate the record's layout without changing the live formation.
      // Snapshot this bounded batch before the first asynchronous lookup.
      const captured = mode === 'sandbox' && assisted ? ids.slice() : ids
      const starterId =
        mode !== 'sandbox' ? sky.home.id : assisted ? (await findStarter(caller)).id : 'sun'
      check(caller)
      const rows = new Array<BodyIdentity | null>(captured.length).fill(null)
      const groups = new Map<string, { id: string; index: number }[]>()
      for (let index = 0; index < rows.length; index++) {
        const id = captured[index]!
        const key = root(id, starterId)
        if (!key) continue
        const group = groups.get(key) ?? []
        group.push({ id, index })
        groups.set(key, group)
      }

      // One system per distinct primary, one outstanding load per batch.
      // Keep only identity rows between systems, with no visit cache.
      for (const [systemId, group] of groups) {
        const system = await systemFor(systemId, caller, starterId)
        check(caller)
        if (!system) continue
        for (const { id, index } of group) {
          const found = system.bodies.find((candidate) => candidate.id === id)
          if (found) rows[index] = Object.freeze({ id, systemId, landable: solid.has(found.kind) })
        }
      }
      return Object.freeze(rows)
    },
  }
  return Object.freeze({ ...sky, home, resolve, body, authority: Object.freeze(authority) })
}
