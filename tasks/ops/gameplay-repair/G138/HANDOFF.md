# G138 · Check room for the ship to settle

At `7348aaff`, the OP82 panel probe on seed 1 Moon at 23.221735527505416°
N, 79.31661128997803° W showed Clear site at the 8 m hover on a 3.09°
slope. Approach and Rate both suggested Settle −0.5. Uneven ground first
appeared at a 0.1 m gap and the ship lost all integrity. The coordinates
come from sample 17 of the reviewer's probe with SEED=31.

## Flight change

In `5f6c726d`, `LandingDisplay.siteHazard` includes the surrounding
footprints used by shared approaches. Use `display.siteHazard || ground.hazard`
for the deck's refresh, site label and guidance. The lead owns those panel
changes. Approach keeps the “Hover ·” prefix and suggests Rate to move
sideways when the wider area is unsafe.

With the deck open at a pad gap of 40 m or less before settling, the
flight checks the precise centre and eight nearby footprints on slopes.
It reuses scratch storage and an anchor in rotating coordinates. The
distance for rechecking falls from 12.5 cm to 1 mm below 0.08 m/s of
drift so the pilot can stop at the edge. The gear and support checks
still use the actual contact reading. The advice samples nearby terrain.
It cannot predict all future drift or guarantee a safe descent.

## Checks on Boat bx_mb8b4kw3

- The [four new journey tests](../../../../tests/landingSite.test.ts)
  cover the original hover, Zero rates just past a clear centre, a
  deliberate descent into the real hazard and survey reuse. Both recovery
  flights reached supported contact with intact hulls and paid for the
  descent. No extra survey ran at 250 m or with the deck closed.
- An adapted temporary OP82 probe flew east at 0.3 m/s from 110 rough
  lunar sites, selected Zero rates on the first clear indication and
  waited ten seconds. Before the change 100 landed, nine crashed and
  one stayed over steep terrain. After it, 109 landed with no losses.
  The same 109 landed when settling as soon as drift fell below 0.08 m/s.
  The last site remained steep over 215 m east. A separate northward
  flight from there found clear ground after 18.74 m and landed with
  6,727.66 kg left.
- At 65 more lunar sites with clear centres and unsafe margins all
  65 moved clear and landed. The original OP82 flight had 7,008.04 kg
  left of 7,200 kg. The same type of recovery landed on 15 Mars sites,
  15 Mercury sites and three on Triton.
- 289 tests passed in 15 files with two Vitest workers, including flight
  actions, landing journeys, orbital approaches, warnings, practice,
  sharing, maps, pilots and gear. Project typecheck, scoped ESLint and
  Prettier passed. The tested Git blobs matched the four committed files.
  Boat returned 404 after deletion.

The sweeps used flight commands and the returned hazard, without a
browser. Combined panel testing, rising ground advice, shared docs and
independent review remain with the lead.
