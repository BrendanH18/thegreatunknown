type Cell = readonly [number, number, number]

// Inverse of density.ts at Z=0, floored in ecliptic cells. At R=8200 pc
// the four thin-disc crests are at 22.5° + n × 90° from centre → Sol.
export const regions: readonly [string, Cell][] = [
  ['Bulge', [-147, -2658, -259]],
  ['Arm 1', [494, -316, 862]],
  ['Arm 2', [1017, -3950, 1773]],
  ['Arm 3', [-789, -5000, -1379]],
  ['Arm 4', [-1312, -1367, -2290]],
  ['Outer disc', [1056, -6911, 1839]],
]
