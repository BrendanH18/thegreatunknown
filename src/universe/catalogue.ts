import type { Star } from '../core/contracts'
import { estimate } from './estimates'

const ly = 9_460_730_472_580_800
const digest = '584af917ceb8254416339b56aa56efc2cec0171f434dc4c4e42bd6601823b06d'

// The importer fixes the tuple layout and numeric ranges. Authenticate bytes before parsing.
type Row = [
  id: number,
  hip: number | null,
  hd: number | null,
  hr: number | null,
  gl: string,
  bf: string,
  proper: string,
  component: number,
  primary: number,
  base: string,
  x: number,
  y: number,
  z: number,
  spectrum: string,
  magnitude: number,
]

function observation(row: Row, sun: Star) {
  const [id, hip, hd, hr, gl, bf, proper, component, primary, base, x, y, z, spectrum, magnitude] =
    row
  const hyg = Object.freeze({
    id,
    hip,
    hd,
    hr,
    gl,
    bf,
    proper,
    component,
    primary,
    base,
    spectrum,
    magnitude,
  })
  if (id === 0) {
    return Object.freeze({
      ...sun,
      position: Object.freeze({ ...sun.position }),
      hyg,
      estimateBasis: null,
    })
  }
  const { temperature, solarMasses, estimateBasis } = estimate(id, spectrum, magnitude)
  return Object.freeze({
    id: 'hyg/' + id,
    name: proper || gl || 'HIP ' + hip,
    position: Object.freeze({ x: x * (ly / 1e7), y: y * (ly / 1e7), z: z * (ly / 1e7) }),
    spectralClass: spectrum || 'Unknown',
    absoluteMagnitude: magnitude,
    temperature,
    mass: solarMasses * sun.mass,
    hyg,
    estimateBasis,
  } satisfies Star & { hyg: typeof hyg; estimateBasis: string })
}

type Observation = ReturnType<typeof observation>
const empty: readonly Observation[] = Object.freeze([])

function normalize(name: string) {
  return name.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase()
}

function append(map: Map<string, Observation[]>, key: string, star: Observation) {
  const group = map.get(key)
  if (!group) map.set(key, [star])
  else if (group.at(-1) !== star) group.push(star)
}

// Flight and the atlas read records by cell or ID. Build the normalised
// alias lists only for consumers that actually perform a name lookup.
function aliasesFor(stars: readonly Observation[]) {
  const names = new Map<string, Observation[]>()
  for (const star of stars) {
    const { hip, hd, hr, gl, bf, proper } = star.hyg
    const aliases = [star.name, proper, gl, bf]
    if (hip) aliases.push('HIP ' + hip)
    if (hd) aliases.push('HD ' + hd)
    if (hr) aliases.push('HR ' + hr)
    if (hip === 71683) aliases.push('Alpha Centauri A', 'Alpha Centauri')
    if (hip === 71681) aliases.push('Alpha Centauri B', 'Alpha Centauri')
    if (gl === 'Gl 244B') aliases.push('Sirius B')
    for (const name of aliases) if (name) append(names, normalize(name), star)
  }
  for (const group of names.values()) Object.freeze(group)
  return names
}

function index(rows: Row[], sun: Star) {
  const byId = new Map<string, Observation>()
  const cells = new Map<string, Observation[]>()
  let missingSpectra = 0
  const cell = (v: number) => Math.floor(v / (10 * ly))
  const all = Object.freeze(rows.map((row) => observation(row, sun)))
  function indexCells() {
    for (const star of all) {
      const { x, y, z } = star.position
      append(cells, [cell(x), cell(y), cell(z)].join(','), star)
    }
    for (const group of cells.values()) Object.freeze(group)
  }
  for (const star of all) if (!star.hyg.spectrum) missingSpectra++
  indexCells()
  let names: ReturnType<typeof aliasesFor> | undefined
  return {
    stats: Object.freeze({ records: all.length, cells: cells.size, missingSpectra }),
    all,
    byId(id: string) {
      if (!byId.size) for (const star of all) byId.set(star.id, star)
      return byId.get(id)
    },
    byName(name: string): readonly Observation[] {
      names ??= aliasesFor(all)
      return names.get(normalize(name)) ?? empty
    },
    cell(x: number, y: number, z: number): readonly Observation[] {
      if (!cells.size) indexCells()
      return cells.get([x, y, z].join(',')) ?? empty
    },
    releaseIndexes() {
      byId.clear()
      cells.clear()
      names = undefined
    },
  }
}

async function authenticate(bytes: ArrayBuffer) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  if (Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('') !== digest) {
    throw new Error('Invalid HYG catalogue SHA-256')
  }
}

type Catalogue = ReturnType<typeof index> & { reopen(): Promise<Catalogue> }

// Bind only the immutable, verified gzip image and Sol. Holding a method
// that closes over the index would keep every decoded row alive in orbit.
async function open(payload: Blob, sun: Star): Promise<Catalogue> {
  const stream = payload.stream().pipeThrough(new DecompressionStream('gzip'))
  const rows = (await new Response(stream).json()) as Row[]
  return { ...index(rows, sun), reopen: open.bind(null, payload, sun) }
}

/** W3 only. Use the existing solarSystem().star for ID zero. No global cache. */
export async function decodeCatalogue(bytes: ArrayBuffer, sun: Star) {
  if (sun.id !== 'sun' || sun.position.x !== 0 || sun.position.y !== 0 || sun.position.z !== 0) {
    throw new RangeError('Expected Sol at the origin')
  }
  const payload = new Blob([bytes])
  await authenticate(bytes)
  return open(payload, sun)
}

async function fetchCatalogue(signal?: AbortSignal) {
  const response = await fetch('/catalogue/hyg-4.4.bin', {
    signal: signal ?? null,
    mode: 'same-origin',
  })
  if (!response.ok) throw new Error('HYG catalogue HTTP ' + response.status)
  return response.arrayBuffer()
}

export async function loadCatalogue(sun: Star, signal?: AbortSignal) {
  return decodeCatalogue(await fetchCatalogue(signal), sun)
}

/** A repeat observation needs evidence that the same input is still available. */
export async function verifyCatalogue(signal: AbortSignal) {
  signal.throwIfAborted()
  await authenticate(await fetchCatalogue(signal))
  signal.throwIfAborted()
}
