import type { PortId } from '../core/contracts'
import { portNames } from '../core/ports'
import { approach, foil, gaps, type Hull, lamp, metal, seal, turn } from './stationHull'

export const enamel = 0xe9e3d3
export const grey = 0xa9b6c1
export const dark = 0x202936
export const steel = metal + 0x788899
export const alloy = metal + 0xcbdae0
export const blanket = foil + 0xe7a74c
export const running = lamp + 0xc9e5ff
const rubber = 0x101622
const signal = 0xffac38
const rooms = [0xffb76d, 0xffdfae, 0x382e23, 0xf89e4f, 0xffc581, 0xfff1b9, 0x786450]

// A single-width stencil drawn on the gantry. Pairs give XY on a 4 × 6
// grid. Small enough to keep the lit text in the same draw as the hull.
const stencil: Record<string, string> = {
  A: '00 05 16 36 45 40/03 43',
  C: '46 16 05 01 10 40',
  D: '00 06 36 45 41 30 00',
  E: '46 06 00 40/03 33',
  F: '00 06 46/03 33',
  H: '00 06/03 43/40 46',
  I: '06 46/26 20/00 40',
  L: '06 00 40',
  M: '00 06 23 46 40',
  N: '00 06 40 46',
  O: '10 01 05 16 36 45 41 30 10',
  P: '00 06 36 45 44 33 03',
  R: '00 06 36 45 44 33 03/13 40',
  S: '46 16 05 04 13 33 42 41 30 00',
  T: '06 46/26 20',
  V: '06 04 20 44 46',
  W: '06 00 23 40 46',
}

function nameplate(h: Hull, id: PortId, trim: number) {
  const name = portNames[id].toUpperCase()
  const unit = 0.19
  h.box(steel, 0, 6.75, -8.9, 15.72, 3.42, 4.7)
  h.box(rubber, 0, 6.75, -6.4, 15.44, 3.15, 0.42)
  h.box(trim, 0, 8.31, -6.24, 15.58, 0.21, 0.53)
  h.box(grey, 0, 6.21, -6.23, 15.58, 0.19, 0.49)
  h.box(enamel, 0, 5.12, -6.23, 15.62, 0.32, 0.62)
  for (let i = 0; i < 18; i++) {
    h.box(lamp + rooms[i % 7]!, (i - 8.5) * 0.75, 5.72, -6.16, 0.57, 0.51, 0.12)
    h.trim(() => h.box(steel, (i - 8.5) * 0.75, 5.87, -6.08, 0.61, 0.052, 0.08))
  }
  for (const side of [-1, 1]) {
    h.box(trim, 7.25 * side, 7.21, -6.18, 0.54, 1.75, 0.22)
    h.box(grey, side * 7.74, 6.68, -8.62, 0.42, 3.39, 5.22)
    h.box(steel, side * 7.22, 5.65, -6.08, 0.48, 0.56, 0.32)
    h.box(running, side * 7.22, 5.71, -5.89, 0.33, 0.23, 0.14)
    h.rod(alloy, [7 * side, 5.44, -7.4], [4.4 * side, 1.32, -7.4], 0.22)
    h.rod(steel, [7 * side, 6.3, -7.4], [3 * side, 3, -14], 0.26)
  }
  h.trim(() => {
    let x = (-(name.length * 6.5 - 2.5) * unit) / 2
    for (const letter of name) {
      if (letter !== ' ') {
        for (const line of stencil[letter]!.split('/')) {
          const path = line.split(' ').map(Number)
          for (let i = 1; i < path.length; i++) {
            const a = path[i - 1]!
            const b = path[i]!
            h.stroke(
              lamp + 0xb7bbac,
              x + Math.floor(a / 10) * unit,
              6.69 + (a % 10) * unit,
              x + Math.floor(b / 10) * unit,
              6.69 + (b % 10) * unit,
              -6.17,
              0.143,
            )
          }
        }
      }
      x += 6.5 * unit
    }
  })
}

export function windows(h: Hull, z: number, r: number, count: number) {
  h.band(dark, z, r, z + 1.25, r, count)
  for (let i = 0; i < count; i++) {
    if (i % 6 === 0) continue
    h.band(
      lamp + rooms[i % 7]!,
      z + 0.25,
      r + 0.035,
      z + 1,
      r + 0.035,
      2,
      (turn * i) / count,
      (turn * 0.64) / count,
    )
  }
}

// The ship's two probes sit on a 0.646 m pitch circle and extend 0.2 m
// behind the lip. After capture the movable plate seats against them in
// an annular groove. The opening is fully retracted during flight.
function receiver(h: Hull) {
  h.band(steel, -1.29, 2.24, -1.02, 2.02, 48)
  h.band(rubber, -1.02, 2.02, -1.02, 1.63, 48)
  h.band(grey, -1.02, 1.63, -0.26, 1.63, 48)
  h.band(steel, -0.26, 1.63, -0.11, 1.47, 48)
  h.band(dark, -0.11, 1.47, -0.11, 1.11, 48)
  h.band(alloy, -0.11, 1.11, -0.05, 0.94, 48)
  h.band(blanket, -0.05, 0.94, -0.05, 0.714, 48)
  h.band(steel, -0.05, 0.714, -0.203, 0.714, 48)
  h.band(rubber, -0.203, 0.714, -0.203, 0.58, 48)
  h.band(steel, -0.203, 0.58, -0.05, 0.58, 48)
  h.band(blanket, -0.05, 0.58, -0.05, 0.43, 48)
  h.band(dark, -0.05, 0.43, -0.05, 0, 48)
  for (let i = 0; i < 12; i++) h.band(seal, -0.09, 1.38, -0.09, 1.26, 5, (i * turn) / 12, turn / 16)
}

/** Common refit berth, from the pressure bulkhead out to the contact seal.
 * The two nose probes can enter the circular recess at any roll angle. */
export function dock(h: Hull, id: PortId, trim: number) {
  h.band(steel, -29, 0, -29, 5.55)
  h.band(steel, -29, 5.55, -26, 6.7)
  h.band(enamel, -26, 6.7, -20, 6.7)
  h.band(trim, -20, 6.7, -18.8, 6.7)
  h.band(steel, -18.8, 6.7, -17.6, 6.25)
  h.band(enamel, -17.6, 6.25, -14, 6.25)
  windows(h, -14, 6.25, 40)
  h.band(enamel, -12.75, 6.25, -11.8, 6.25)
  windows(h, -11.8, 6.25, 40)
  h.band(enamel, -10.55, 6.25, -9.6, 6.25)
  h.band(grey, -9.6, 6.25, -8, 5.7)
  h.band(trim, -8, 5.7, -7.5, 5.6)
  h.band(steel, -7.5, 5.6, -7.5, 4.7)
  h.band(enamel, -7.5, 4.7, -5.4, 4.5)
  h.band(steel, -5.4, 4.5, -4.2, 3.85)
  h.band(dark, -4.2, 3.85, -1.1, 3.47)
  h.band(grey, -1.1, 3.47, -0.46, 3.45, 48)
  h.band(alloy, -0.46, 3.45, -0.25, 3.28, 48)
  h.band(dark, -0.25, 3.28, -0.25, 2.59, 48)
  h.band(alloy, -0.25, 2.59, 0, 2.51, 48)
  h.band(rubber, 0, 2.51, 0, 2.28, 48)
  h.band(alloy, 0, 2.28, -0.16, 2.24, 48)
  h.band(steel, -0.16, 2.24, -1.45, 2.24, 48)
  h.band(rubber, -1.45, 2.24, -2.4, 1.85, 48)
  h.band(dark, -2.4, 1.85, -2.4, 0, 48)

  for (let i = 0; i < 8; i++) {
    const a = (i * turn) / 8
    h.band(seal, -0.23, 3.16, -0.23, 2.78, 8, a + 0.076, turn / 8 - 0.152)
    h.band(gaps, -0.23, 3.16, -0.23, 2.78, 2, a - 0.07, 0.14)
    h.at(0, 0, 0, a, () => {
      h.box(steel, 3.56, 0, -2.44, 0.61, 0.87, 3.43)
      h.box(i % 2 ? enamel : trim, 3.6, 0, -0.87, 0.86, 0.99, 1.12)
      h.trim(() => {
        h.box(rubber, 3.63, 0, -0.28, 0.58, 0.68, 0.14)
        h.at(3.63, 0, -0.2, 0, () => {
          h.drum(alloy, -0.08, 0.08, 0.195, 8)
          h.drum(dark, 0.08, 0.1, 0.112, 6)
        })
        h.box(dark, 3.88, 0, -2.76, 0.24, 0.62, 2.28)
        for (const s of [-1, 1]) {
          h.rod(s > 0 ? alloy : blanket, [3.98, s * 0.17, -3.86], [3.98, s * 0.17, -1.31], 0.1)
          h.box(steel, 4.025, s * 0.31, -1.04, 0.11, 0.17, 0.63)
        }
        h.box(grey, 3.97, 0, -2.41, 0.36, 0.83, 0.23)
        h.box(steel, 3.97, 0, -3.8, 0.36, 0.83, 0.44)
        h.rod(alloy, [3.94, 0, -3.84], [5.83, 0, -7.79], 0.18)
        h.rod(steel, [3.94, 0, -3.84], [5.14, 1.68, -7.8], 0.11)
        h.box(signal, 5.7, 0, -7.89, 0.39, 0.92, 0.79)
        h.stroke(grey, 0, 0, 1.84, 0, -2.385, 0.06)
      })
    })
  }
  // The inner sight and outer seal are on separate planes. They appear
  // concentric only when a pilot is on the approach axis.
  h.band(running, -2.36, 0.96, -2.36, 0.85)
  for (let i = 0; i < 4; i++)
    h.at(0, 0, 0, (i * turn) / 4, () => {
      h.stroke(running, 0.33, 0, 1.33, 0, -2.34, 0.12)
      h.box(running, 4.12, 0, -0.85, 0.19, 0.7, 0.33)
    })
  h.trim(() => {
    for (let i = 0; i < 5; i++) {
      const z = -4 + i * 0.55
      h.band(alloy, z, 3.89 - i * 0.058, z + 0.18, 3.89 - i * 0.058)
    }
    h.band(blanket, -1.2, 2.23, -1.45, 2.23)
    h.band(signal, -0.218, 2.69, -0.218, 2.58, 48)
  })
  nameplate(h, id, trim)
  for (const side of [-1, 1]) {
    // A splayed pair of outriggers carries the inward runway lights.
    h.rod(steel, [4 * side, 0, -6.4], [12 * side, 0, -11.6], 0.88)
    h.rod(grey, [11.9 * side, 0, -11.6], [3.2 * side, 0, -18.7], 0.44)
    for (let i = 0; i < 5; i++) {
      const x = side * (5.48 + 1.53 * i)
      const z = -6.39 - 0.99 * i
      h.box(dark, x, 0, z, 1.48, 2.36, 1.25)
      for (const s of [-1, 1]) {
        h.box(alloy, x, 1.16 * s, z, 1.46, 0.24, 1.3)
        h.stroke(approach, x + 0.27 * side, 0.67 * s, x - 0.23 * side, 0, z + 0.65, 0.24)
        h.trim(() => {
          h.box(steel, x + 0.59 * side, s * 0.67, z + 0.62, 0.1, 0.65, 0.09)
          h.box(i === 0 ? trim : grey, x, 1.03 * s, z + 0.62, 1.18, 0.13, 0.12)
        })
      }
    }
    h.box(trim, side * 1.2, -5.65, -7.69, 2.37, 1.6, 0.82)
    h.box(running, side * 1.18, -5.41, -7.23, 1.72, 0.23, 0.14)
    h.box(running, side * 0.29, 3.75, -0.28, 0.11, 0.37, 0.12)
  }
  h.captured(() => receiver(h))
}
