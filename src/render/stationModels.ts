import type { PortId } from '../core/contracts'
import { alloy, blanket, dark, dock, enamel, grey, running, steel, windows } from './stationDock'
import { cell, Hull, lamp, turn } from './stationHull'

const accent: Record<PortId, number> = {
  earth: 0xf66b18,
  moon: 0x438ed2,
  mars: 0xd73e24,
  jupiter: 0xf5ab27,
  saturn: 0x33958c,
}
const sides = [-1, 1] as const
const red = lamp + 0xff491a

/** Square-section space frame running along local Y. */
function truss(h: Hull, length: number, width: number, bays: number) {
  const d = width / 2
  const pitch = length / bays
  for (const x of sides) {
    for (const z of sides) h.box(alloy, x * d, length / 2, z * d, 0.29, length, 0.29)
    for (let i = 0; i < bays; i++) {
      const v = i % 2 ? d : -d
      h.rod(grey, [v, pitch * i, x * d], [-v, pitch * (i + 1), x * d], 0.115)
      h.trim(() => h.rod(steel, [x * d, pitch * i, v], [x * d, pitch * (i + 1), -v], 0.092))
    }
  }
  for (let i = 0; i <= bays; i++) {
    h.box(steel, 0, pitch * i, 0, width + 0.43, 0.28, width + 0.43)
  }
}

/** Hinged solar wings with split blankets and gold collector rails. */
function wing(h: Hull, width: number, length: number, tint: number) {
  const rows = Math.ceil(length / 4.8)
  const step = length / rows
  h.box(steel, 0, length / 2, -0.29, 0.47, length + 0.5, 0.68)
  h.box(blanket, 0, 0, 0, width + 0.46, 0.68, 0.7)
  for (const side of sides) {
    h.box(alloy, (width * side) / 2, length / 2, 0, 0.14, length, 0.29)
    for (let i = 0; i < rows; i++) {
      const y = (i + 0.5) * step
      h.box(
        cell + (i % 2 ? 0x162445 : 0x192b53),
        side * width * 0.25,
        y,
        0,
        width * 0.5 - 0.23,
        step - 0.16,
        0.17,
      )
      h.trim(() =>
        h.box(blanket, side * width * 0.25, y - step / 2, -0.02, width * 0.5, 0.105, 0.15),
      )
    }
    h.trim(() => {
      h.rod(steel, [0, 0, -0.8], [(side * width) / 2, step, -0.14], 0.091)
      h.box(alloy, side * width * 0.3, 0, 0, 0.52, 0.89, 0.95)
      h.box(steel, side * width * 0.48, length, 0, 0.66, 0.64, 0.68)
    })
  }
  h.box(tint, 0, length, 0, width + 0.26, 0.43, 0.48)
  h.box(running, 0, length + 0.22, 0, 1.02, 0.19, 0.42)
}

function dish(h: Hull, r: number, tint: number) {
  // Open parabolic receiver with a reflective inner bowl and a braced feed.
  h.drum(steel, -r * 0.62, 0, r * 0.29)
  h.band(dark, -0.31 * r, 0.27 * r, -0.07 * r, 0.59 * r)
  h.band(grey, -0.07 * r, 0.59 * r, 0.23 * r, r)
  h.band(tint, 0.23 * r, r, 0.33 * r, r)
  h.band(alloy, 0.33 * r, r, 0.33 * r, 0.95 * r)
  for (let i = 5; i > 0; i--) {
    const a = 0.19 * i
    const b = a - 0.19
    h.band(i === 1 ? steel : grey, r * 0.365 * a * a, a * r, r * 0.365 * b * b, b * r)
  }
  for (let i = 0; i < 4; i++) {
    h.at(0, 0, 0, ((i + 0.5) * turn) / 4, () => {
      h.rod(dark, [0.89 * r, 0, 0.24 * r], [0, 0, r * 0.81], r * 0.019)
      h.trim(() => h.rod(grey, [0, 0, -0.34 * r], [r * 0.96, 0, r * 0.24], r * 0.035))
    })
  }
  h.drum(dark, r * 0.7, r * 0.85, r * 0.123, 10)
  h.drum(blanket, r * 0.85, r * 0.99, r * 0.102, 10)
  h.drum(red, r * 0.99, r * 1.03, r * 0.068, 10)
  h.trim(() => {
    // Radial joints between the reflector petals follow the bowl profile.
    for (let i = 0; i < 12; i++)
      h.at(0, 0, 0, (i * turn) / 12, () => {
        for (let j = 1; j < 5; j++) {
          const a = j * 0.19
          const b = a + 0.19
          h.rod(alloy, [a * r, 0, 0.365 * r * a * a], [b * r, 0, 0.365 * r * b * b], r * 0.004)
        }
        h.box(steel, r * 0.973, 0, 0.332 * r, 0.057 * r, 0.075 * r, 0.052 * r)
      })
    h.band(tint, 0.018 * r, 0.2 * r, 0.018 * r, 0.17 * r)
  })
}

/** Insulated propellant vessel with two domes, tie-downs and fill line. */
function vessel(h: Hull, length: number, r: number, tint: number, occupied = false) {
  const end = length / 2
  const facets = r < 2 ? 12 : r < 2.6 ? 16 : 24
  h.band(enamel, -end, r, end, r, facets)
  if (occupied) windows(h, -0.625, r + 0.07, facets)
  for (const s of sides) {
    h.trim(() => {
      for (const dx of [-0.22, 0.22]) {
        const p = dx * r
        h.rod(dx < 0 ? blanket : alloy, [p, s * r, -end * 0.88], [p, s * r, end * 0.88], r * 0.036)
        for (const z of [-end * 0.88, end * 0.88])
          h.rod(steel, [p, s * r, z], [p, s * r * 0.82, z * 1.13], r * 0.036)
      }
      for (const z of [-0.81, -0.33, 0.33, 0.81])
        h.box(steel, 0, s * r * 1.01, end * z, r * 0.73, r * 0.17, r * 0.09)
    })
    h.at(
      0,
      0,
      0,
      0,
      () => {
        h.band(tint, end * 0.49, r + 0.022, end * 0.68, r + 0.022, facets)
        h.band(dark, end * 0.82, r * 1.02, end * 0.93, r * 1.02, facets)
        h.band(steel, end * 0.94, r * 1.034, end, r * 1.034, facets)
        h.band(grey, end, r, end + 0.32 * r, 0.92 * r, facets)
        h.band(enamel, end + 0.32 * r, 0.92 * r, end + 0.61 * r, 0.59 * r, facets)
        h.band(grey, end + 0.61 * r, 0.59 * r, end + 0.71 * r, 0.19 * r, facets)
        h.drum(steel, end + 0.64 * r, end + 0.81 * r, 0.24 * r, 12)
        h.trim(() => {
          h.band(steel, end * 0.27, r * 1.032, end * 0.31, r * 1.032, facets)
          h.band(tint, end * 0.73, r + 0.022, end * 0.76, r + 0.022, facets)
          h.band(alloy, end * 0.86, r * 1.03, end * 0.89, r * 1.03, facets)
          for (let i = 0; i < 8; i++) {
            const start = ((i + 0.5) * turn) / 8 - 0.09
            h.band(steel, end * 0.84, r * 1.052, end, r * 1.052, 2, start, 0.18)
            h.band(grey, end * 0.24, r * 1.05, end * 0.34, r * 1.05, 2, start, 0.18)
          }
        })
      },
      s < 0 ? Math.PI : 0,
    )
  }
}

// Meridian carries crew and power on an equatorial backbone. The two
// solar hinges on each end have independent pitch, like the truss bays.
function meridian(h: Hull, tint: number) {
  for (const side of sides) {
    h.at(side * 5, 0, -19, (-side * turn) / 4, () => truss(h, 41, 3.3, 10))
    h.at(side * 13, 0, -18.9, 0, () => vessel(h, 12, 3.25, tint, true), 0, turn / 4)
    h.at(side * 9.7, -6.4, -20.6, 0, () => vessel(h, 9.2, 2.37, steel), turn / 4)
    for (const x of [27.8, 40.4]) {
      h.box(steel, side * x, 0, -19, 2.6, 5.34, 4.25)
      h.at(side * x, 0, -16.9, 0, () => {
        h.drum(dark, 0, 0.33, 1.14, 12)
        h.drum(tint, 0.3, 0.55, 0.85, 12)
        h.drum(steel, 0.52, 0.69, 0.57, 8)
        h.box(running, 0, 0, 0.75, 0.55, 0.22, 0.18)
      })
      for (const y of sides) {
        h.at(
          side * x,
          2.43 * y,
          -19,
          y < 0 ? Math.PI : 0,
          () => wing(h, 10.95, 22.8, x > 30 ? tint : grey),
          y * (x > 30 ? -0.12 : 0.14),
        )
      }
    }
    h.box(side < 0 ? red : running, 46.3 * side, 0, -19, 0.86, 1, 1.25)
  }
  h.at(0, 4, -21, 0, () => truss(h, 12, 2.2, 4))
  h.at(-2.2, 18.5, -17.9, 0, () => dish(h, 6.35, tint), -0.48, -0.49)
  h.rod(steel, [0, 14, -21], [2.7, 11.5, -19.5], 0.57)
  h.at(3.45, 11.2, -18.2, 0, () => dish(h, 3.1, steel), -0.19, 0.7)
  h.at(0, -4.6, -21, Math.PI, () => truss(h, 14.2, 2.75, 4))
  h.at(0, -18.4, -21, 0, () => vessel(h, 8.8, 2.2, tint), 0, turn / 4)
}

// Far Lantern's big lunar relay stands above a forked solar skirt.
function lantern(h: Hull, tint: number) {
  h.at(0, -32, -22, 0, () => truss(h, 56, 3.4, 13))
  h.at(0, 22.8, -16.1, 0, () => dish(h, 13.35, tint), -0.33, -0.53)
  h.at(0, -23.6, -22, 0, () => vessel(h, 14.7, 4.65, tint, true), turn / 4)
  for (const s of sides) {
    h.at(3.2 * s, -0.1, -23, (-s * turn) / 4, () => truss(h, 11.9, 2.52, 4))
    h.at(s * 14.65, 0, -23, -s * 2.35, () => wing(h, 10, 26, tint), -0.2)
    h.box(steel, s * 14.65, 0, -23, 2.65, 3.55, 3.41)
    h.at(s * 14.65, 0, -23, -s * 1.09, () => wing(h, 7.6, 17.4, grey), 0.31)
    h.at(s * 8.45, 0, -23, 0, () => vessel(h, 11.45, 2.64, tint, true), turn / 4)
    h.rod(alloy, [1.6 * s, -23, -22], [14.65 * s, 0, -23], 0.3)
    h.rod(steel, [1.6 * s, -11, -22], [14.65 * s, 0, -23], 0.18)
    h.rod(alloy, [s, -31, -22], [s * 2.1, -39.7, -22], 0.13)
    h.box(red, s * 2.1, -39.7, -22, 0.6, 0.58, 0.61)
  }
}

// Aster Vale is a bank of cryogenic silos with a gantry and folding arrays.
function vale(h: Hull, tint: number) {
  for (const y of sides) h.at(-26, 10 * y, -20, -turn / 4, () => truss(h, 52, 2.86, 12))
  for (const s of sides) {
    h.at(s * 15.2, 0, -18.7, 0, () => vessel(h, 35, 5.31, tint), turn / 4)
    h.at(s * 25.12, -3.6, -20, 0, () => vessel(h, 24, 3.67, tint), turn / 4)
    h.at(s * 8, -4.2, -21, 0, () => vessel(h, 17, 1.92, blanket), turn / 4)
    h.at(s * 16, 20.85, -18.7, -s * 1.16, () => wing(h, 9.3, 23.4, tint), -0.17)
    h.at(s * 24.7, 11.2, -20, -s * 1.16, () => wing(h, 7.9, 20.8, grey), 0.23)
    h.rod(blanket, [s * 20.98, 15, -14], [s * 20.98, -23.42, -14], 0.34)
    h.rod(steel, [s * 15, -21.75, -18.7], [s * 21, -23.42, -14], 0.46)
    h.rod(steel, [s * 25, -18, -20], [s * 21, -23.42, -14], 0.35)
    for (const y of [-14, 0, 13]) h.box(steel, s * 20.6, y, -15.6, 3.1, 0.65, 4.32)
    h.box(red, s * 21, -23.4, -14, 0.88, 0.88, 0.88)
    h.rod(grey, [s * 15, 18, -19], [0, 6, -20], 0.46)
  }
  h.at(0, 10.5, -16.6, 0, () => dish(h, 3.82, tint), -0.48, 0.37)
  h.rod(steel, [0, 10, -20], [0, 10.5, -17], 0.68)
}

// Stormwatch uses a triad of baselines around an armoured instrument drum.
function storm(h: Hull, tint: number) {
  h.band(dark, -26, 6.5, -24, 12, 12)
  h.band(steel, -24, 12, -18, 12, 12)
  h.band(tint, -18, 12, -16.8, 12, 12)
  h.band(grey, -16.8, 12, -13, 6, 12)
  for (let i = 0; i < 12; i++)
    h.at(0, 0, -16, ((i + 0.5) * turn) / 12, () => {
      h.box(steel, 9.4, 0, 0.66, 3.21, 2.69, 2.28)
      h.box(dark, 9.46, 0, 1.82, 2.62, 2.02, 0.5)
      for (let j = 0; j < 3; j++)
        h.box(j === 0 ? tint : alloy, 8.8 + j * 0.62, 0, 2.16, 0.36, 1.88, 0.29)
    })
  for (let i = 0; i < 3; i++)
    h.at(0, 0, -21, (i * turn) / 3, () => {
      truss(h, 31, 4.6, 7)
      h.box(dark, 0, 19, -1, 8.24, 18, 5.25)
      for (const side of sides) {
        h.at(side * 5.66, 11.5, -0.85, -side * 0.095, () => wing(h, 5.1, 14, tint), -0.31)
        h.rod(alloy, [side * 5.4, 9, 0], [side * 1.2, 29.5, 2.8], 0.43)
        h.rod(steel, [side * 9.2, 6, -2.68], [side * 2.8, 27, -2.2], 0.34)
        h.box(tint, side * 2.1, 20, 2, 0.7, 17, 0.77)
      }
      h.at(0, 31, 5.2, 0, () => dish(h, 9, tint), -0.46, 0.16)
      h.at(0, 15.8, 2, 0, () => vessel(h, 8.8, 1.91, blanket), turn / 4)
      h.at(0, -10, 0, Math.PI, () => truss(h, 12.7, 1.86, 4))
      h.at(0, -21.7, 0, 0, () => vessel(h, 5.1, 1.66, tint), 0, turn / 4)
    })
}

// Shepherd carries an annular hotel around the hub and a non-rotating
// service keel with two outboard radiator rafts.
function shepherd(h: Hull, tint: number) {
  for (let i = 0; i < 6; i++)
    h.at(0, 0, -20.3, (i * turn) / 6, () => {
      truss(h, 26, 2.82, 6)
      for (const s of sides) h.rod(alloy, [0, 9, 1.5], [s * 7, 25, 1.5], 0.21)
    })
  h.band(steel, -25, 25, -25, 31, 72)
  h.band(grey, -25, 31, -22, 32, 72)
  h.band(dark, -22, 32, -18, 32, 72)
  h.band(enamel, -18, 32, -16, 30.5, 72)
  h.band(dark, -16, 30.5, -16, 25.5, 72)
  h.band(grey, -16, 25.5, -18, 24, 72)
  h.band(steel, -18, 24, -25, 25, 72)
  windows(h, -21.35, 32.2, 128)
  for (let i = 0; i < 24; i++) {
    const a = (turn * i) / 24
    h.band(i % 4 === 0 ? tint : dark, -25.07, 25.52, -25.07, 30.54, 4, a + 0.02, turn / 24 - 0.04)
    h.trim(() => {
      h.at(0, 0, -25.43, a + 0.12, () => {
        for (const r of [26, 27, 28, 29, 30]) h.box(steel, r, 0, 0, 0.48, 5.35, 0.78)
      })
    })
    h.band(i % 4 === 0 ? tint : enamel, -15.88, 30.44, -15.88, 28.71, 4, a + 0.01, turn / 24 - 0.02)
    h.band(i % 4 === 0 ? tint : grey, -15.88, 27.54, -15.88, 25.56, 4, a + 0.01, turn / 24 - 0.02)
    for (let j = 0; j < 5; j++)
      h.band(
        lamp + (j % 3 ? 0xffd28b : 0x805331),
        -15.86,
        28.45,
        -15.86,
        27.86,
        2,
        a + 0.015 + j * 0.05,
        0.034,
      )
    if (i % 4 === 0)
      h.at(0, 0, -20, a, () => {
        h.box(steel, 28, 0, 0, 8, 1.34, 9.4)
        h.box(running, 28, 0, 4.83, 2.47, 0.51, 0.36)
      })
  }
  for (const side of sides) {
    h.at(side * 5, 0, -27, (-side * turn) / 4, () => truss(h, 37.4, 2.53, 9))
    for (const dir of sides) {
      h.at(41.7 * side, dir, -27, dir < 0 ? Math.PI : 0, () => wing(h, 12.4, 14.8, tint), 0.38)
    }
  }
}

const build = { earth: meridian, moon: lantern, mars: vale, jupiter: storm, saturn: shepherd }

export function stationModel(id: PortId) {
  const hull = new Hull()
  dock(hull, id, accent[id])
  build[id](hull, accent[id])
  return hull.finish()
}
