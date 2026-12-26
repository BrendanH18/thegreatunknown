import type { Journal, Save, Star, Upgrade, Vec3 } from '../core/contracts'
import { complete } from './guide'

export const items = ['engine', 'scanner', 'shield', 'jump'] as const
export const dataAward = (id: string) => (id === 'moon' ? 6 : 4)
export const nameKey = (name: string) => name.toUpperCase().normalize('NFC')
export function price(item: Upgrade, level: number) {
  const materials = item === 'scanner' ? 0 : item === 'shield' ? 2 : 1
  const science = item === 'engine' ? 3 : item === 'shield' ? 1 : 2
  return { resources: materials * level, data: science * level }
}

export function validName(name: string) {
  return (
    typeof name === 'string' &&
    name.length <= 96 &&
    name === name.trim().normalize('NFC') &&
    /^[\p{L}\p{N} '.-]{1,48}$/u.test(name)
  )
}

export function validId(id: string) {
  return (
    typeof id === 'string' &&
    /^[a-zA-Z0-9_:+.,/-]{1,256}$/.test(id) &&
    /[a-zA-Z0-9]/.test(id) &&
    !id.startsWith('local/') &&
    id !== 'galaxy' &&
    id
      .split('/')
      .every(
        (part) =>
          part &&
          part !== '.' &&
          part !== '..' &&
          part !== 'prototype' &&
          !Object.hasOwn(Object.prototype, part),
      )
  )
}

const finite = Number.isFinite
const positive = (n: number) => finite(n) && n > 0
const unit = (n: number) => finite(n) && n >= 0 && n <= 1
const square = (v: Vec3) => v.x * v.x + v.y * v.y + v.z * v.z
const vector = (v: Vec3) => finite(v.x) && finite(v.y) && finite(v.z) && finite(square(v))
// TDB is signed. Reject epochs at which a 60 Hz step would stand still.
// Two arrivals must never share one, even after clearing the drive.
export const epoch = (t: number) => finite(t) && t + 1 / 60 > t && t - 1 / 60 < t
const label = (s: string) =>
  typeof s === 'string' &&
  s.length <= 512 &&
  !!s.trim() &&
  !/[\p{Cc}\p{Cs}\p{Bidi_Control}]/u.test(s)
const record = (value: object, size: number) =>
  !!value && Object.getPrototypeOf(value) === Object.prototype && Object.keys(value).length === size

export function validStar(s: Star) {
  return (
    record(s, 7) &&
    validId(s.id) &&
    label(s.name) &&
    record(s.position, 3) &&
    vector(s.position) &&
    label(s.spectralClass) &&
    finite(s.absoluteMagnitude) &&
    positive(s.mass) &&
    positive(s.temperature)
  )
}

function check(ok: boolean) {
  if (!ok) throw new RangeError('Invalid flight or survey record')
}

/** A plain record with these keys and no others. */
export function exact(value: unknown, keys: readonly string[]) {
  return (
    !!value &&
    Object.getPrototypeOf(value) === Object.prototype &&
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key))
  )
}

export const journalLimit = 65_536
// Bound work before allocating sets or traversing potentially sparse arrays.
function dense(list: readonly unknown[], limit = journalLimit) {
  check(Array.isArray(list) && list.length <= limit && Object.keys(list).length === list.length)
  for (let i = 0; i < list.length; i++) check(Object.hasOwn(list, i))
}

const batch = 1024

// Avoid timer clamping on long journals where the scheduler is available.
export function yieldTask(): Promise<void> {
  return (
    globalThis.scheduler?.postTask?.(() => undefined, { priority: 'background' }) ??
    new Promise<void>((done) => setTimeout(done, 0))
  )
}

function* ids(list: readonly string[], known?: Set<string>) {
  dense(list)
  const set = new Set<string>()
  for (const id of list) {
    check(validId(id) && !set.has(id) && (!known || known.has(id)))
    set.add(id)
    if (set.size % batch === 0) yield
  }
  return set
}

function* journalSteps(j: Journal, time: number) {
  check(record(j, 10) && ['sol', 'unknown', 'sandbox'].includes(j.mode))
  check(Number.isInteger(j.seed) && j.seed >= 0 && j.seed <= 0xffffffff && label(j.objective))
  check(
    record(j.upgrades, 4) &&
      finite(j.cooldown) &&
      j.cooldown >= 0 &&
      j.cooldown <= (j.mode === 'sandbox' ? 20 : j.upgrades.jump ? 60 : 0),
  )
  yield* ids(j.visited)
  const found = new Set<string>()
  const names = new Set<string>()
  let data = 0
  dense(j.discoveries)
  let last = -Infinity
  for (const d of j.discoveries) {
    check(record(d, 4) && validId(d.bodyId) && !found.has(d.bodyId) && d.first === true)
    check(epoch(d.time) && d.time >= last && d.time <= time)
    check(validName(d.name) && !names.has(nameKey(d.name)))
    found.add(d.bodyId)
    names.add(nameKey(d.name))
    data += dataAward(d.bodyId)
    last = d.time
    if (found.size % batch === 0) yield
  }
  const sampled = yield* ids(j.sampled, found)
  let resources = 2 * sampled.size
  if (j.objective === complete)
    check(j.mode === 'sol' && sampled.has('earth') && sampled.has('moon'))
  for (const key of items) {
    const n = j.upgrades[key]
    check(Number.isInteger(n) && n >= 0 && n <= 3)
    if (j.mode === 'sandbox') check(n === 3)
    else {
      const spent = price(key, (n * (n + 1)) / 2)
      resources -= spent.resources
      data -= spent.data
    }
  }
  check(resources >= 0 && resources === j.resources && data >= 0 && data === j.data)
}

function finish(steps: Generator<void>) {
  while (!steps.next().done) {
    // Writes must validate the previous slot in the same live transaction.
  }
}

export function validateJournal(j: Journal, time = Infinity) {
  finish(journalSteps(j, time))
}

export function validateSave(s: Save) {
  finish(saveSteps(s))
}

export function* saveSteps(s: Save) {
  if (s?.version !== 1 || s.generatorVersion !== 1) throw new Error('Incompatible save version')
  check(record(s, 8) && epoch(s.time) && validStar(s.system))
  check(s.targetId === null || validId(s.targetId))
  yield* journalSteps(s.journal, s.time)
  const p = s.ship
  check(record(p, 12) && validId(p.frameId) && positive(p.dryMass) && finite(p.fuel) && p.fuel >= 0)
  // Explorer's shared tank, plus the operations used by Pilot.plan and refresh.
  check(p.fuel <= 18_000 && finite(p.dryMass + p.fuel) && finite(p.fuel / p.dryMass))
  check(unit(p.heat) && unit(p.integrity) && finite(p.deltaV) && p.deltaV >= 0)
  check(p.hold !== 'target' || s.targetId !== null)
  check(
    typeof p.landed === 'boolean' &&
      ['manual', 'damp', 'prograde', 'retrograde', 'target', 'pilot'].includes(p.hold),
  )
  const vectors = [p.position, p.velocity, p.angularVelocity, s.system.position]
  check(new Set(vectors).size === vectors.length)
  for (const v of vectors) check(record(v, 3) && vector(v))
  check(square(p.position) > 0)
  const q = p.attitude
  check(
    record(q, 4) &&
      finite(q.x) &&
      finite(q.y) &&
      finite(q.z) &&
      finite(q.w) &&
      Math.abs(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w - 1) < 1e-6,
  )
  dense(s.nodes, 1024)
  let previous = s.time
  for (const n of s.nodes) {
    check(record(n, 4) && epoch(n.time) && n.time > previous)
    check(finite(n.prograde) && finite(n.normal) && finite(n.radial))
    check(finite(n.prograde ** 2 + n.normal ** 2 + n.radial ** 2))
    previous = n.time
  }
}
