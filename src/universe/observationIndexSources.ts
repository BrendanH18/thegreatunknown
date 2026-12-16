import { createRandom } from '../core'
import type { Mode, Star, Voyage } from '../core/contracts'
import { surveyCell } from './anomalies'
import type { createAtlasCells } from './atlasCells'
import { proposeBinary } from './companions'
import type { createExceptionalRoutes } from './exceptionalRoutes'
import { formSystem } from './formation'
import { nebulaCell } from './nebulae'
import { address, cellKey, sideMetres } from './starSchema'

type Cell = readonly [number, number, number]
type Routes = ReturnType<typeof createExceptionalRoutes>
type Atlas = ReturnType<typeof createAtlasCells>
type Finding = Awaited<ReturnType<typeof surveyCell>>['finds'][number]
type Kind = Finding['kind'] | 'primary' | 'binary' | 'nebula' | 'ordinary'
export type ObservationRow = Readonly<{
  mode: Mode
  seed: number
  generatorVersion: 1
  cell: Cell
  kind: Kind
  id: string
  sourceId: string | null
  label: string
}>

// These are lookup keys only. C1605 observe() currently has three inputs.
const worlds = [
  { seed: 0, kind: 'ocean', id: 'gen/1/14,0,1/0/disk/p1' },
  { seed: 0, kind: 'rogue', id: 'anomaly/1/rogue/0/gen/1/25,-2,1/2/disk/p1' },
  { seed: 1, kind: 'ring', id: 'anomaly/1/ring/1/gen/1/44,-2,1/1/disk/p2' },
] as const
const classes = new Map([
  ['D', 'White dwarf'],
  ['NS', 'Neutron star'],
  ['BH', 'Unlit black hole'],
  ['K III', 'K giant'],
  ['A V', 'A dwarf'],
  ['B V', 'B dwarf'],
  ['O V', 'O dwarf'],
])
const labels = {
  ocean: 'Synchronous ocean · modelled melt boundary',
  ring: 'Illustration · proposed rock ring',
  rogue: 'Illustration · detached analogue at J2000',
  binary: 'Illustration · synthetic companion',
}

export function examples(routes: Routes, seed: number, mode: Mode) {
  const ids = routes.examples.map((k) => k.id)
  if (mode === 'sandbox') {
    for (const preset of worlds) if (preset.seed === seed) ids.push(preset.id)
  }
  if (seed === 0)
    ids.push('nebula/1/0/gen/1/-4,29,-4/2', 'nebula/1/0/gas/12,50,25', 'gen/1/14,0,1/0/binary')
  return ids
}

function axes(id: string, seed: number): Cell {
  if (id.startsWith('nebula/1/' + seed + '/gas/')) {
    const key = id.slice(('nebula/1/' + seed + '/gas/').length)
    const [x, y, z] = key.split(',').map(Number)
    if (cellKey(x!, y!, z!) === key) return [x!, y!, z!]
  }
  const match =
    /^(?:(?:anomaly\/1\/(?:ring|rogue)|nebula\/1)\/(\d+)\/)?(gen\/1\/[^/]+\/\d+)(?:\/binary|\/disk\/p[0-8])?$/.exec(
      id,
    )
  if (!match || (match[1] !== undefined && match[1] !== String(seed)))
    throw RangeError('Bad observation address')
  return address(match[2]!)
}

function type(star: Star, home: string) {
  if (!star.id.startsWith('gen/1/') || star.id === home) return 'ordinary'
  return /^[FGKM] V$/.test(star.spectralClass) ? 'binary' : 'primary'
}

export function observationSources(v: Voyage, atlas: Atlas, routes: Routes) {
  const { mode, seed, homeId } = v.authority
  const row = (
    cell: Cell,
    kind: Kind,
    id: string,
    sourceId: string | null,
    label: string,
  ): ObservationRow =>
    Object.freeze({
      mode,
      seed,
      generatorVersion: 1,
      cell: Object.freeze(cell),
      kind,
      id,
      sourceId,
      label,
    })
  const primary = (cell: Cell, star: Star) => {
    const ordinary = type(star, homeId) !== 'primary'
    const label = ordinary
      ? 'No exceptional route'
      : (classes.get(star.spectralClass) ?? star.spectralClass)
    return row(cell, ordinary ? 'ordinary' : 'primary', star.id, star.id, label + ' · ' + star.name)
  }
  async function read(cell: Cell, signal: AbortSignal) {
    const stars = await v.cell(...cell)
    signal.throwIfAborted()
    const rows: ObservationRow[] = []
    const binaries: ObservationRow[] = []
    for (const star of stars) {
      const kind = type(star, homeId)
      if (kind === 'primary') rows.push(primary(cell, star))
      if (kind === 'binary')
        binaries.push(row(cell, kind, star.id + '/binary', star.id, labels.binary))
    }
    const cloud = await nebulaCell(v, ...cell)
    signal.throwIfAborted()
    if (cloud)
      rows.push(
        row(
          cell,
          'nebula',
          cloud.id,
          cloud.sourceId,
          cloud.sourceId ? 'Model · ionized shell' : 'Model · dark dust ridge',
        ),
      )
    if (mode === 'sandbox' && binaries.length) {
      const survey = await surveyCell(v, ...cell)
      signal.throwIfAborted()
      for (const f of survey.finds) rows.push(row(cell, f.kind, f.id, f.bodyId, labels[f.kind]))
    }
    rows.push(...binaries)
    return { rows, stars: stars.length }
  }
  async function exact(id: string, signal: AbortSignal) {
    if (typeof id !== 'string' || id.length > 96) throw RangeError('Invalid observation ID')
    if (id === 'sun' || /^hyg\/[1-9]\d{0,5}$/.test(id) || /^gen\/1\/[^/]+\/\d+$/.test(id)) {
      if (id.startsWith('gen/')) address(id)
      const dest = await atlas.select(id, signal)
      signal.throwIfAborted()
      if (!dest) return
      const { star } = dest
      if (star.id !== id) throw RangeError('Mismatched observation')
      const { x, y, z } = star.position
      return primary(
        [Math.floor(x / sideMetres), Math.floor(y / sideMetres), Math.floor(z / sideMetres)],
        star,
      )
    }
    const group = await read(axes(id, seed), signal)
    return group.rows.find((r) => r.id === id)
  }

  async function verify(r: ObservationRow, time: number, signal: AbortSignal) {
    const { id, kind, cell, sourceId } = r
    const proof = { row: r, time, progression: false, arrival: null } as const
    if (kind === 'primary') {
      const route = await routes.select({ mode, seed, generatorVersion: 1, id }, time, signal)
      if (!route || route.system.star.id !== id) throw RangeError('Missing private route')
      const station = route.observation
      const lens =
        station?.frameId === id &&
        route.arrival &&
        !route.blocked &&
        route.system.star.spectralClass === 'BH' &&
        route.profile.thermalWatts === 0 &&
        route.profile.windWatts === 0
      return Object.freeze({
        ...proof,
        route,
        display: lens ? 'telescope' : station ? 'data' : 'refused',
        status: station ? 'verified' : 'refused',
        reason:
          route.blocked ??
          (lens
            ? 'Static telescope only · no flight'
            : 'Station only · telescope requires an unlit black hole'),
      } as const)
    }
    if (kind === 'nebula') {
      const cloud = await nebulaCell(v, ...cell)
      if (!cloud || cloud.id !== id || cloud.sourceId !== sourceId)
        throw RangeError('Missing cloud')
      return Object.freeze({
        ...proof,
        cloud,
        display: 'data',
        status: 'illustration',
        reason: 'Gas model · no orbit or arrival surface',
      })
    }
    if (kind === 'binary' || kind === 'ordinary') {
      const dest = await atlas.select(sourceId!, signal)
      if (!dest || dest.star.id !== sourceId) throw RangeError('Missing source')
      if (kind === 'ordinary')
        return Object.freeze({
          ...proof,
          display: 'refused',
          status: 'refused',
          reason: id.startsWith('hyg/')
            ? 'Catalogue record · no verified exceptional system or binary orbit'
            : 'Ordinary system · no exceptional observation',
        })
      if (!dest.available || type(dest.star, homeId) !== 'binary')
        throw RangeError('Not a generated single')
      // Only the owned, non-home anchor survives. No inherited planets.
      const host = v.system(dest.star).star
      const root = createRandom(seed)
      const binary = proposeBinary(formSystem(host, root), root)
      if (binary.id !== id) throw RangeError('Mismatched pair')
      return Object.freeze({
        ...proof,
        binary,
        display: 'data',
        status: 'illustration',
        reason: 'Synthetic companion · no physical pair or arrival',
      })
    }
    const survey = await surveyCell(v, ...cell)
    signal.throwIfAborted()
    const finding = survey.finds.find(
      (f) => f.id === id && f.kind === kind && f.bodyId === sourceId,
    )
    if (!finding || finding.seed !== seed) throw RangeError('Missing survey finding')
    const body = await v.body(finding.bodyId, signal)
    const host = await v.authority.star(finding.starId, signal)
    if (
      !host ||
      host.id !== finding.starId ||
      !body ||
      body.id !== sourceId ||
      body.parentId !== host.id ||
      body.radius !== finding.radius ||
      body.mass !== finding.mass ||
      !v
        .system(host)
        .bodies.some((b) => b.id === sourceId && b.mass === body.mass && b.radius === body.radius)
    )
      throw RangeError('Mismatched survey source')
    const supported = worlds.some((p) => p.seed === seed && p.kind === kind && p.id === id)
    const epoch = kind !== 'rogue' || time === 0
    return Object.freeze({
      ...proof,
      finding,
      display: !epoch ? 'refused' : supported ? 'anomaly' : 'data',
      status: kind === 'ocean' ? 'generated' : 'illustration',
      reason: !epoch
        ? 'Detached analogue requires epoch zero'
        : !supported
          ? 'Survey data only · display has no matching preset'
          : kind === 'ocean'
            ? 'Remote surface model · no arrival'
            : 'Illustration only · proposal has no arrival',
    } as const)
  }
  return { read, exact, verify }
}
