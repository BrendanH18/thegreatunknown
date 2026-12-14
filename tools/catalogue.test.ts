import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { decodeCatalogue, loadCatalogue } from '../src/universe/catalogue'
import { solarSystem } from '../src/universe/sol'

const ly = 9_460_730_472_580_800
const sun = solarSystem().star
const bytes = new Uint8Array(readFileSync('public/catalogue/hyg-4.4.bin')).buffer
const catalogue = await decodeCatalogue(bytes, sun)

afterEach(() => vi.unstubAllGlobals())

// ESA Hipparcos V and SpType, new reduction ICRS at J1991.25 and mas/yr.
// For B use A's parallax as HYG does. See the provenance for discrepancies.
const references = [
  [70890, 70666, 217.44894744, -62.68135186, -3775.75, 765.54, 771.64, 11.01, 'M5Ve', -1, -1, -1],
  [71683, 71456, 219.92040813, -60.83514522, -3679.25, 473.67, 754.81, -0.01, 'G2V', -1, -1, -1],
  [71681, 71453, 219.9141246, -60.83948046, -3614.39, 802.98, 754.81, 1.35, 'K1V', -1, -1, -1],
  [32349, 32263, 101.28854105, -16.71314306, -546.01, -1223.07, 379.21, -1.44, 'A0m...', -1, 0, -1],
  [22602, 22549, 72.9407225, -35.84016531, -90.66, -34.71, 32.62, 8.15, 'K0V', 2, 4, -9],
  [375, 375, 1.16728922, 34.27150096, 94.78, -80.11, 34.52, 9.08, '', 7, 2, 4],
] as const

for (const [hip, id, ra, dec, pmRA, pmDec, plx, v, spectrum, i, j, k] of references) {
  it('matches the Hipparcos reference for HIP ' + hip, () => {
    const star = catalogue.byId('hyg/' + id)!
    expect(star.hyg.hip).toBe(hip)
    expect(star.spectralClass).toBe(spectrum || 'Unknown')
    expect(catalogue.cell(i, j, k)).toContain(star)
    const pc = 1000 / plx
    expect(star.absoluteMagnitude).toBeCloseTo(v + 5 - 5 * Math.log10(pc), 3)
    const { x, y, z } = star.position
    expect(Math.abs(Math.hypot(x, y, z) / ly - pc * 3.261563777)).toBeLessThan(0.00017)

    // Undo the ecliptic tilt and compare directions after linear proper motion.
    const rad = Math.PI / 180
    const elapsed = (8.75 * rad) / 3_600_000
    const a = ra * rad + (pmRA * elapsed) / Math.cos(dec * rad)
    const d = dec * rad + pmDec * elapsed
    const e = 23.439291111 * rad
    const north = y * Math.sin(e) + z * Math.cos(e)
    const east = y * Math.cos(e) - z * Math.sin(e)
    const da = (Math.atan2(east, x) - a) * 0.5
    const dd = Math.atan2(north, Math.hypot(x, east)) - d
    expect(Math.hypot(2 * Math.sin(da) * Math.cos(d), dd)).toBeLessThan((20 * rad) / 3600)
  })
}

it('indexes each row once in stable ID order and preserves signed cells', () => {
  expect(bytes.byteLength).toBeLessThan(150_000)
  expect(catalogue.stats).toEqual({ records: 4049, cells: 2269, missingSpectra: 324 })
  const seen = new Set<string>()
  let unresolved = 0
  for (let i = -10; i < 10; i++) {
    for (let j = -10; j < 10; j++) {
      for (let k = -10; k < 10; k++) {
        let last = -1
        for (const star of catalogue.cell(i, j, k)) {
          const { x, y, z } = star.position
          const cell = [x, y, z].map((axis) => Math.floor(axis / (10 * ly)))
          expect(cell).toEqual([i, j, k])
          expect(Math.hypot(x, y, z)).toBeLessThanOrEqual(100 * ly)
          expect(star.hyg.id).toBeGreaterThan(last)
          last = star.hyg.id
          expect(catalogue.byId(star.id)).toBe(star)
          expect(catalogue.byName(star.name)).toContain(star)
          expect(star.mass).toBeGreaterThan(0)
          expect(star.temperature).toBeGreaterThan(0)
          if (star.hyg.primary && !catalogue.byId('hyg/' + star.hyg.primary)) unresolved++
          seen.add(star.id)
        }
      }
    }
  }
  expect(seen.size).toBe(4049)
  expect(unresolved).toBe(22)
  expect(catalogue.byName('HIP 25612')).toEqual([]) // 32.61 mas, just outside
})

it('keeps Sol canonical and distinguishes catalogue facts from estimates', () => {
  const sol = catalogue.byId('sun')
  expect(sol).toMatchObject(sun)
  expect(sol?.hyg.magnitude).toBe(4.85)
  expect(sol?.estimateBasis).toBeNull()
  expect(catalogue.byId('hyg/0')).toBeUndefined()
  expect(catalogue.byName('Sol')).toEqual([sol])
  expect(catalogue.byName('Sun')).toEqual([sol])
  expect(catalogue.byId('hyg/375')).toMatchObject({
    estimateBasis: 'magnitude',
    hyg: { spectrum: '' },
  })
  expect(catalogue.byName('Sirius B')[0]).toMatchObject({
    id: 'hyg/118441',
    spectralClass: 'DA2',
    estimateBasis: 'spectrum',
    hyg: { primary: 32263 },
  })
})

// Broad checks against individual benchmarks and the dwarf sequence cited in
// public/catalogue/README.md. Bounds are regression limits, not uncertainties.
const benchmarks = [
  // HYG, original spectrum, kelvin range, solar mass range
  [24549, 'M1: comp', 4700, 5300, 2.2, 2.9], // Capella
  [118360, 'G0 III', 5400, 6000, 2.2, 2.9], // Gl 194B
  [69451, 'K2IIIp', 4000, 4500, 0.9, 1.4], // Arcturus
  [21368, 'K5III', 3600, 4200, 0.9, 1.5], // Aldebaran
  [60893, 'M4III', 3300, 3800, 1, 3], // Gacrux
  [37718, 'K0IIIvar', 4600, 5100, 1.5, 2.3], // Pollux
  [32263, 'A0m...', 9000, 10500, 1.8, 2.4], // Sirius
  [118441, 'DA2', 23000, 27000, 0.9, 1.15], // Sirius B
  [71456, 'G2V', 5500, 6100, 0.95, 1.2], // Alpha Centauri A
  [71453, 'K1V', 4900, 5500, 0.75, 1], // Alpha Centauri B
  [70666, 'M5Ve', 2700, 3300, 0.1, 0.15], // Proxima
  [87665, 'sdM4', 3000, 3600, 0.1, 0.25], // Barnard's Star
  [118541, 'M6.5', 2500, 3000, 0.08, 0.12],
  [118972, 'dM9', 2200, 2600, 0.07, 0.1],
] as const

for (const [id, spectrum, low, high, min, max] of benchmarks) {
  it('fits the benchmark range for ' + catalogue.byId('hyg/' + id)!.name, () => {
    const star = catalogue.byId('hyg/' + id)!
    expect(star.hyg.spectrum).toBe(spectrum)
    expect(star.spectralClass).toBe(spectrum)
    expect(star.temperature).toBeGreaterThanOrEqual(low)
    expect(star.temperature).toBeLessThanOrEqual(high)
    expect(star.mass / sun.mass).toBeGreaterThanOrEqual(min)
    expect(star.mass / sun.mass).toBeLessThanOrEqual(max)
  })
}

it('retains contradictory or ambiguous inputs and flags the magnitude fallback', () => {
  for (const [id, spectrum, magnitude] of [
    [118212, 'a', 16.266], // GJ 3220B
    [118083, 'B5', 9.494], // GJ 3106
    [118781, 'f', 17.835],
    [118428, '', 16.527],
    [119246, 'sdG0', 12.081],
    [50494, 'K1III', 10.254],
    [73467, 'G2V + G2V', 4.344],
    [119275, 'dM5  e', 18.676],
  ] as const) {
    expect(catalogue.byId('hyg/' + id)).toMatchObject({
      spectralClass: spectrum || 'Unknown',
      absoluteMagnitude: magnitude,
      hyg: { spectrum, magnitude },
      estimateBasis: 'magnitude',
    })
  }
})

it('distinguishes dwarf prefixes, subdwarfs, cooling remnants and bright subgiants', () => {
  const get = (id: number) => catalogue.byId('hyg/' + id)!
  expect(get(119003)).toMatchObject({ spectralClass: 'dG2', estimateBasis: 'spectrum' })
  expect(get(119003).mass / sun.mass).toBeGreaterThan(0.8)
  expect(get(3820)).toMatchObject({ spectralClass: 'DG', estimateBasis: 'spectrum' })
  expect(get(3820).mass / sun.mass).toBeLessThan(0.8)
  expect(get(119364).temperature).toBeGreaterThan(get(3820).temperature) // DA3
  expect(get(118873).temperature).toBeLessThan(get(3820).temperature) // faint DC9+
  expect(get(38428)).toMatchObject({ spectralClass: 'sdG2', estimateBasis: 'spectrum' })
  expect(get(38428).mass).toBeLessThan(get(119003).mass)
  expect(get(116361).mass).toBeGreaterThan(get(12893).mass) // K1IV at V_abs 2.46 vs 5.82
})

it('checks every estimate against independent visual-magnitude envelopes and preserves C203', async () => {
  // Limits span multiple subtypes and allow for unresolved and evolved stars.
  // White dwarfs occupy a separate cooling sequence at the same visual magnitude.
  const limits = [
    // faint limit (exclusive), min/max kelvin and solar masses
    [3, 3200, 16000, 1, 5],
    [5, 4400, 7600, 0.8, 2],
    [8, 3500, 6200, 0.45, 1.2],
    [10, 3200, 4500, 0.3, 0.8],
    [12, 2900, 4100, 0.18, 0.55],
    [15, 2700, 3800, 0.1, 0.45],
    [17, 2450, 3250, 0.075, 0.2],
    [20, 2200, 3000, 0.07, 0.13],
  ] as const
  const repeat = await decodeCatalogue(bytes, sun)
  const all = []
  let remnants = 0
  for (let x = -10; x < 10; x++)
    for (let y = -10; y < 10; y++)
      for (let z = -10; z < 10; z++) all.push(...catalogue.cell(x, y, z))
  const facts = all
    .sort((a, b) => a.hyg.id - b.hyg.id)
    .map((star) => {
      const { temperature, mass, estimateBasis, ...observed } = star
      expect(repeat.byId(star.id)).toEqual(star)
      if (star.id === 'sun') return observed
      expect(['magnitude', 'spectrum']).toContain(estimateBasis)
      const mv = star.hyg.magnitude
      const w = mass / sun.mass
      if (star.hyg.spectrum.startsWith('D')) {
        remnants++
        expect(estimateBasis).toBe('spectrum')
        expect(w >= 0.45 && w <= 1.35, star.name).toBe(true)
        expect(temperature >= 3500 && temperature <= 30000, star.name).toBe(true)
        if (mv < 11) expect(temperature).toBeGreaterThan(12000)
        if (mv >= 14) expect(temperature).toBeLessThan(8000)
      } else {
        const [, low, high, min, max] = limits.find(([limit]) => mv < limit)!
        expect(temperature >= low && temperature <= high, star.name).toBe(true)
        expect(w >= min && w <= max, star.name).toBe(true)
      }
      return observed
    })
  expect(remnants).toBe(161)
  // UTF-8 JSON of every field except the three estimates, from 811d9e8.
  expect(createHash('sha256').update(JSON.stringify(facts)).digest('hex')).toBe(
    '95ca28e610eec1d25a5838223883fd64e0e6b646b2f4607ef266b7ee58a3c61e',
  )
})

it('keeps coincident components, shared aliases and even dangling primary IDs', () => {
  const a = catalogue.byId('hyg/118136')!
  const b = catalogue.byId('hyg/118137')!
  expect(b.position).toEqual(a.position)
  expect([a.hyg.component, b.hyg.component, b.hyg.primary]).toEqual([1, 2, 118136])
  expect(catalogue.byId('hyg/38820')?.hyg.primary).toBe(118511)
  expect(catalogue.byId('hyg/118511')).toBeUndefined()
  expect(catalogue.byName('HD 212168').map((star) => star.hyg.id)).toEqual([110366, 110373])
  expect(catalogue.byName('  ALpha   Centauri ').map((star) => star.name)).toEqual([
    'Toliman',
    'Rigil Kentaurus',
  ])
  expect(catalogue.byName('CITALA\u0301')[0]?.name).toBe('Citalá')
  expect(Object.isFrozen(a.position)).toBe(true)
  expect(Object.isFrozen(catalogue.byName('p Eri'))).toBe(true)
  expect(catalogue.byName('p Eri')).toHaveLength(2)
})

it('rejects corruption, truncation, substitution and a second origin', async () => {
  const altered = bytes.slice(0)
  new Uint8Array(altered)[8] = 0
  for (const input of [altered, bytes.slice(0, -1), new ArrayBuffer(0)]) {
    await expect(decodeCatalogue(input, sun)).rejects.toThrow('SHA-256')
  }
  await expect(decodeCatalogue(bytes, { ...sun, id: 'sol' })).rejects.toThrow('Sol')
})

it('fetches only the local asset on demand and permits retry after a failed fetch', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(new Response(bytes))
  vi.stubGlobal('fetch', request)
  const signal = new AbortController().signal
  await expect(loadCatalogue(sun, signal)).rejects.toThrow('404')
  expect(request).toHaveBeenCalledWith('/catalogue/hyg-4.4.bin', { signal, mode: 'same-origin' })
  expect((await loadCatalogue(sun)).stats).toEqual(catalogue.stats)
})
