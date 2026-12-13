import type { Atmosphere, BodyKind } from '../../core/contracts'
import type { j2000 } from './j2000'

type Name = (typeof j2000)[number][0]
type Profile = [
  kind: BodyKind,
  radiusKm: number,
  temperatureK: number,
  color: number,
  composition: string,
]

/** Spherical mean radii. Temperatures are representative, see PROVENANCE.md. */
// prettier-ignore
export const profiles: Record<Name, Profile> = {
  Sun: ['star', 695700, 5772, 0xfff6e9, 'Hydrogen and helium plasma'],
  Mercury: ['rocky', 2439.4, 440, 0x97918c, 'Large iron core, silicate mantle'],
  Venus: ['rocky', 6051.8, 737, 0xe3bb80, 'Iron core, silicates, basaltic plains'],
  Earth: ['ocean', 6371.0084, 288, 0x497bb5, 'Iron and nickel core, silicates, water oceans'],
  Moon: ['rocky', 1737.4, 270, 0xafaead, 'Silicate rock, anorthosite and basalt'],
  Mars: ['desert', 3389.5, 214, 0xc56944, 'Iron-rich core, basalt and iron oxides'],
  Phobos: ['rocky', 11.08, 224, 0x82746a, 'Porous rock and dark regolith'],
  Deimos: ['rocky', 6.2, 224, 0x9b8b7d, 'Porous rock and fine regolith'],
  Jupiter: ['gas', 69911, 165, 0xd8bda4, 'Hydrogen, metallic hydrogen and helium'],
  Io: ['volcanic', 1821.49, 100, 0xe9ce72, 'Silicate rock, sulfur and sulfur dioxide frost'],
  Europa: ['ice', 1560.8, 92, 0xc4ad91, 'Water ice, probable ocean and silicates'],
  Ganymede: ['ice', 2631.2, 106, 0x938b7d, 'Water ice, silicates and metal core'],
  Callisto: ['ice', 2410.3, 115, 0x847a70, 'Water ice and rock'],
  Saturn: ['gas', 58232, 134, 0xe3cd99, 'Hydrogen, metallic hydrogen and helium'],
  Mimas: ['ice', 198.2, 76, 0xbbb9b5, 'Water ice and rock'],
  Enceladus: ['ice', 252.1, 72, 0xf1f4fa, 'Water ice, salty ocean and rock'],
  Tethys: ['ice', 531.1, 86, 0xd7d6d3, 'Predominantly water ice'],
  Dione: ['ice', 561.4, 87, 0xc9c7c1, 'Water ice and rock'],
  Rhea: ['ice', 763.5, 76, 0xc3bfb8, 'Water ice and rock'],
  Titan: ['ice', 2574.76, 94, 0xd49a44, 'Rock, water ice and surface hydrocarbons'],
  Hyperion: ['ice', 135, 93, 0xaa9078, 'Porous dirty water ice'],
  Iapetus: ['ice', 734.3, 88, 0x978578, 'Water ice and dark carbonaceous deposits'],
  Phoebe: ['ice', 106.5, 89, 0x625b57, 'Rock, water ice and carbon dioxide ice'],
  Uranus: ['gas', 25362, 76, 0x9edce1, 'Hydrogen, helium and volatile-rich interior'],
  Ariel: ['ice', 578.9, 58, 0xb3b2af, 'Water ice and rock'],
  Umbriel: ['ice', 584.7, 61, 0x797777, 'Water ice and dark rocky material'],
  Titania: ['ice', 788.9, 60, 0xa6a19a, 'Water ice and rock'],
  Oberon: ['ice', 761.4, 60, 0x98908b, 'Water ice and rock'],
  Miranda: ['ice', 235.8, 58, 0xb3b2af, 'Water ice and rock'],
  Neptune: ['gas', 24622, 72, 0x709ed4, 'Hydrogen, helium and volatile-rich interior'],
  Triton: ['ice', 1352.6, 38, 0xbfb7ac, 'Rock, water ice and nitrogen frost'],
  Pluto: ['ice', 1188.3, 38, 0xd0b499, 'Rock, water ice, nitrogen and methane frost'],
  Charon: ['ice', 606, 41, 0x999693, 'Rock and water ice'],
}

function air(
  pressure: number,
  density: number,
  scaleHeight: number,
  top: number,
  composition: string,
): Atmosphere {
  return { pressure, density, scaleHeight, top, composition }
}

// Pa, kg/m³, scale height (m), model cutoff altitude (m), principal gases.
// prettier-ignore
export const atmospheres: Partial<Record<Name, Atmosphere>> = {
  Venus: air(9200000, 65, 15900, 200000, 'CO₂, N₂'),
  Earth: air(101325, 1.225, 8500, 120000, 'N₂, O₂, Ar'),
  Mars: air(636, 0.016, 11000, 130000, 'CO₂, N₂, Ar'),
  Jupiter: air(100000, 0.16, 27000, 330000, 'H₂, He'),
  Io: air(0.0001, 7.7e-9, 7200, 80000, 'SO₂, patchy volcanic gas'),
  Saturn: air(100000, 0.19, 59500, 720000, 'H₂, He'),
  Titan: air(150000, 5.3, 21000, 300000, 'N₂, CH₄'),
  Uranus: air(100000, 0.42, 27700, 340000, 'H₂, He, CH₄'),
  Neptune: air(100000, 0.45, 19700, 240000, 'H₂, He, CH₄'),
  Triton: air(1.4, 0.000124, 14500, 170000, 'N₂, CH₄'),
  Pluto: air(1.3, 0.000115, 18000, 210000, 'N₂, CH₄, CO'),
}

// Principal annuli in metres from the planet's centre.
export const rings: Partial<Record<Name, readonly [number, number]>> = {
  Jupiter: [123000000, 128940000],
  Saturn: [74491000, 136770000],
  Uranus: [41837000, 51149000],
  Neptune: [42000000, 62933000],
}
