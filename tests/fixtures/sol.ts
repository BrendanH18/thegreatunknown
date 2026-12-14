// Independently transcribed numerical references. Sources, conventions and
// precision in sol.md. A 'lock' uses the magnitude of the published W rate
// for the sidereal period. Rate signs below refer to ecliptic-north poles.
type Reference = [
  id: string,
  parent: string | null,
  gmKm3s2: number,
  radiusKm: number,
  degreesPerDay: number | null,
  orbitDays: number | 'lock' | null,
  gmTolerance?: number,
]

// prettier-ignore
export const references: Reference[] = [
  ['sun', null, 1.3271244004127942e11, 695700, 14.18440, null],
  ['mercury', 'sun', 22031.8685514, 2439.4, 6.1385108, 0.2408467 * 365.25],
  ['venus', 'sun', 324858.592, 6051.8, -1.4813688, 0.61519726 * 365.25],
  ['earth', 'sun', 398600.43550702266, 6371.0084, 360.9856235, 1.0000174 * 365.25],
  ['mars', 'sun', 42828.37362069909, 3389.50, 350.891982443297, 1.8808476 * 365.25],
  ['jupiter', 'sun', 126686531.9003704, 69911, 870.536, 11.862615 * 365.25],
  ['saturn', 'sun', 37931206.23436167, 58232, 810.7939024, 29.447498 * 365.25],
  ['uranus', 'sun', 5793951.256527211, 25362, -501.1600928, 84.016846 * 365.25],
  ['neptune', 'sun', 6835103.145462294, 24622, 541.1397757, 164.79132 * 365.25],
  ['pluto', 'sun', 869.6138177608748, 1188.3, -56.3625225, 247.92065 * 365.25],
  ['moon', 'earth', 4902.800, 1737.4, 13.17635815, 'lock', 0.001],
  ['phobos', 'mars', 0.0007087, 11.08, 1128.84475928, 'lock', 1e-7],
  ['deimos', 'mars', 0.0000962, 6.2, 285.16188899, 'lock', 1e-7],
  ['io', 'jupiter', 5959.91547, 1821.49, 203.4889538, 'lock', 1e-5],
  ['europa', 'jupiter', 3202.71210, 1560.80, 101.3747235, 'lock', 1e-5],
  ['ganymede', 'jupiter', 9887.83275, 2631.20, 50.3176081, 'lock', 1e-5],
  ['callisto', 'jupiter', 7179.28340, 2410.30, 21.5710715, 'lock', 1e-5],
  ['mimas', 'saturn', 2.50349, 198.20, 381.994555, 'lock', 1e-5],
  ['enceladus', 'saturn', 7.21037, 252.10, 262.7318996, 'lock', 1e-5],
  ['tethys', 'saturn', 41.21353, 531.10, 190.6979085, 'lock', 1e-5],
  ['dione', 'saturn', 73.11607, 561.40, 131.5349316, 'lock', 1e-5],
  ['rhea', 'saturn', 153.94175, 763.50, 79.6900478, 'lock', 1e-5],
  ['titan', 'saturn', 8978.13710, 2574.76, 22.5769768, 'lock', 1e-5],
  ['hyperion', 'saturn', 0.37049, 135.00, null, 21.276658, 1e-5],
  ['iapetus', 'saturn', 120.51511, 734.30, 4.5379572, 'lock', 1e-5],
  ['phoebe', 'saturn', 0.55479, 106.50, 931.639, 550.303910, 1e-5],
  ['ariel', 'uranus', 83.5, 578.9, -142.8356681, 'lock', 0.1],
  ['umbriel', 'uranus', 85.1, 584.7, -86.8688923, 'lock', 0.1],
  ['titania', 'uranus', 226.9, 788.9, -41.3514316, 'lock', 0.1],
  ['oberon', 'uranus', 205.3, 761.4, -26.7394932, 'lock', 0.1],
  ['miranda', 'uranus', 4.3, 235.8, -254.6906892, 'lock', 0.1],
  ['triton', 'neptune', 1428.49546, 1352.60, -61.2572637, 'lock', 1e-5],
  ['charon', 'pluto', 106.1, 606.0, -56.3625225, 'lock', 0.3],
]

// Horizons site-to-centre vectors (km) at J2000 and six TDB hours later.
export const sites = [
  {
    id: 'earth',
    toleranceRad: 5e-5,
    positions: [
      [-1128.806553509, 5759.508647209, -2496.895572155],
      [-6272.541389705, -1060.49925337, 459.562225181],
    ],
  },
  {
    id: 'pluto',
    toleranceRad: 1e-9,
    positions: [
      [396.285377436, 869.120018565, 706.855843125],
      [573.879249756, 922.229379572, 481.884289175],
    ],
  },
] as const

// Horizons geometric positions (km) at 0, 1/12 and 1 Julian year,
// and pre-fit velocity (km/s) at epoch.
export const tracks = [
  {
    id: 'earth',
    siderealDays: 365.256,
    limitsKm: [0.00002, 500, 2000],
    positions: [
      [-26502576.8897131, 144693955.627991, -170.433190204],
      [-97402730.22032747, 110619906.3106404, -45.72520031],
      [-26484710.6437987, 144696674.101079, -357.093006708],
    ],
    velocity: [-29.78644078798413, -5.47817682234424, 0.00004197340759137802],
  },
  {
    id: 'moon',
    siderealDays: 27.32166,
    limitsKm: [0.00002, 4000, 20000],
    positions: [
      [-291608.384187713, -274979.74167315, 36271.196626993],
      [-64628.661268173, -399603.403318296, 25540.738367532],
      [387793.204267316, -99048.290000806, -32218.713363401],
    ],
    velocity: [0.6435313889889519, -0.7309839826871004, -0.01150646473918648],
  },
] as const
