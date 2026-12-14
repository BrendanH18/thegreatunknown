// W3 internal. Coarse physical proxies only. Sources, limits and exceptions
// in public/catalogue/README.md. Never replace the observed spectrum or M_V.
type Bin = readonly [
  group: string,
  subtype: number,
  mv: number,
  kelvin: number,
  solarMasses: number,
]

// Rounded main-sequence anchors. Include half types on the steep late-M tail.
const dwarfs: readonly Bin[] = [
  ['B', 7, -0.4, 14000, 4],
  ['B', 8, 0, 12000, 3.4],
  ['B', 9, 0.5, 11000, 2.8],
  ['A', 0, 1, 9700, 2.2],
  ['A', 3, 1.7, 8600, 2],
  ['A', 7, 2.3, 7800, 1.8],
  ['F', 0, 2.6, 7200, 1.6],
  ['F', 5, 3.4, 6600, 1.3],
  ['F', 8, 4, 6200, 1.2],
  ['G', 2, 4.8, 5800, 1],
  ['G', 8, 5.5, 5500, 0.9],
  ['K', 1, 6, 5200, 0.85],
  ['K', 4, 7, 4600, 0.75],
  ['K', 7, 8.2, 4100, 0.65],
  ['M', 0, 8.8, 3800, 0.55],
  ['M', 1, 9.6, 3700, 0.5],
  ['M', 2, 10.2, 3600, 0.45],
  ['M', 3, 11.2, 3400, 0.35],
  ['M', 4, 12.6, 3200, 0.23],
  ['M', 5, 14.2, 3100, 0.16],
  ['M', 5.5, 15.3, 2900, 0.12],
  ['M', 6, 16.3, 2800, 0.1],
  ['M', 7, 17.7, 2700, 0.09],
  ['M', 8, 18.6, 2600, 0.085],
  ['M', 9, 19.4, 2400, 0.08],
]

function spectral(temperature: number, solarMasses: number) {
  return { temperature, solarMasses, estimateBasis: 'spectrum' } as const
}

function coolingTemperature(mv: number) {
  if (mv < 11) return 20000
  if (mv < 12) return 13000
  if (mv < 13) return 9000
  if (mv < 14) return 7000
  if (mv < 15) return 6000
  if (mv < 15.7) return 5000
  return 4000
}

function whiteDwarf(type: string, mv: number) {
  // At fixed mass the visual magnitude traces cooling. A temperature index
  // (approximately 50400 K / Teff) is useful only if broadly consistent.
  const cooling = coolingTemperature(mv)
  const index = /[2-9]/.exec(type)
  if (!index) return spectral(cooling, 0.6)
  const kelvin = Math.round(50.4 / Number(index[0])) * 1000
  return spectral(Math.abs(kelvin - cooling) <= 0.3 * cooling ? kelvin : cooling, 0.6)
}

function evolved(group: string, subtype: number, giant: boolean) {
  if (group === 'A') return spectral(8200, 2.2)
  if (group === 'F') return spectral(subtype < 5 ? 7000 : 6300, 1.6)
  if (group === 'G') return spectral(subtype < 5 ? 5600 : 5100, giant ? 1.8 : 1.3)
  if (group === 'M') return spectral(3600, 1.5)
  if (!giant) return spectral(4900, 1.3)
  if (subtype < 2) return spectral(4800, 1.8)
  return spectral(subtype < 4 ? 4300 : 3900, 1.2)
}

/** Only for authenticated non-Solar HYG 4.4 rows within 100 ly. */
export function estimate(id: number, spectrum: string, mv: number) {
  // Resolved literature anchors. Capella's combined light is attached to
  // Gl 194A. Do not assign the pair's total mass to either component.
  if (id === 24549) return spectral(5000, 2.5)
  if (id === 118360) return spectral(5700, 2.5)
  if (id === 118441) return spectral(25000, 1) // Sirius B is unusually massive.

  // Case matters for dG (ordinary dwarf) versus DG (white dwarf).
  const type = spectrum.replace(/\s+/g, '')
  if (/^D[ABCQGXZ]/.test(type) && mv >= 10) return whiteDwarf(type, mv)

  const match = /^(sd|d)?([BAFGKM])(\d(?:\.\d)?)/i.exec(type)
  const group = match?.[2]?.toUpperCase()
  const subtype = Number(match?.[3] ?? 0)
  const combined = /comp|\+|SB/i.test(type)
  const giant = /III/i.test(type)
  if (group && group !== 'B' && (giant || /IV/i.test(type)) && mv <= (giant ? 3.2 : 4)) {
    return evolved(group, subtype, giant)
  }

  let photometric = dwarfs[0]!
  let typed: Bin | undefined
  for (const bin of dwarfs) {
    if (Math.abs(mv - bin[2]) < Math.abs(mv - photometric[2])) photometric = bin
    if (bin[0] === group && (!typed || Math.abs(subtype - bin[1]) < Math.abs(subtype - typed[1])))
      typed = bin
  }
  // Bright A/F blends can look like a much hotter single star (e.g. Mizar).
  // Cap the hot fallback at the numbered leading subtype. Exclude evolved
  // and uncertain classifications. Never promote a faint outlier this way.
  if (
    typed &&
    /^[AF]\d/i.test(type) &&
    !/II|IV|[?:]/i.test(type) &&
    mv < 3 &&
    mv < typed[2] &&
    photometric[3] > 7400 &&
    photometric[3] > typed[3]
  )
    return spectral(typed[3], typed[4])

  if (typed && !combined && !giant) {
    const offset = mv - typed[2]
    if ((/^sd/i.test(type) || /VI$/i.test(type)) && offset >= -1 && offset <= 2) {
      return spectral(typed[3] + (group === 'M' ? 200 : 0), photometric[4])
    }
    if (Math.abs(offset) <= 1) return spectral(typed[3], typed[4])
  }
  return {
    temperature: photometric[3],
    solarMasses: photometric[4],
    estimateBasis: 'magnitude',
  } as const
}
