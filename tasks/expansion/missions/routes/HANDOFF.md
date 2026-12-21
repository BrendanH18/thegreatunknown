# Mission return routes

Base `162a7c52`. The [resolver](../../../../src/flight/missionRoutes.ts)
and [atlas route](../../../../src/flight/atlasRoute.ts) share no mutable
state across voyages.

## Integration

Call `resolveReturns(voyage, game.journal, signal, anchor)` on the paused board.
Pass the full journal so the resolver can check its mode and seed. Cancel
the request when leaving or replacing the board. A replacement discovery
or visit list invalidates pending results, including during a rename.

When away from the active mission's system, supply that assignment as
the anchor. The verified, visited home world can then lead the pilot
back through Galaxy even if the crew landed or docked without scanning.
Use the canonical world name in that case. Only discoveries grant a
new Return signal offer. No jump is booked when opening the route.

The result includes eligible local worlds, even the current primary,
newest discovery first. Pass it to `missionOffers` for the current primary,
drive and filed-report checks. Use the stable body and system IDs for
selection. The display names come from the current journal alias and
the verified system, with `sun` shown as Sol. A visit to the home star
is implicit. The world itself still requires a recorded visit and survey.

For a distant destination, call `atlas.focusSystem(target.systemId)`
before opening Galaxy. The most recent request applies to one opening.
Closing during loading consumes it. A request during an open chart waits
for the next opening. The existing exact search, quote, explicit review,
confirmation and departure checks remain in control. A failed lookup
does not fall back to a search by name. Local body targeting and the
board's route dispatch belong to the lead.

## Boat evidence

On `bx_2ksyfrv7`, the [return tests](../../../../tests/mission-routes/returns.test.ts)
exercise Sol, HYG, generated planets and moons, binary companions, the
Unknown start, rename collisions, stale data, a stalled cell read and
cancellation with 65,536 entries. Each request indexes visits once,
checks up to 64 matching IDs per batch and retains only visited world
IDs and system labels in its system cache. Empty intersections yield
after 1,024 discoveries.

A separate Node probe using the local catalogue picked the first
nonstellar body at each available HYG system with a planet in Sandbox
seed 0. On the warm catalogue, three searches each returned all 655
targets in 80–89 ms. The longest interval between zero-delay timer
callbacks was 10.92 ms. This measures cached work on Boat only.

The [browser checks](../../../../tests/e2e/mission-atlas.spec.ts) use a
[fixture](../../../../tests/mission-routes/atlas.ts) with the real voyage,
star handler, chart and jump quote. The flight is a test snapshot. The
host records jump requests and does not fly the ship. The generated
destination `gen/1/42,-1,-2/0` lies outside the opening sample.
The chart displays a 166.67 kg estimate for a level-three drive.
Cancel leaves 18,000 kg and no dispatch. Confirm sends one request and
a subsequent fuel change invalidates it.

All 39 atlas and galaxy tests passed in Chromium, Chrome and WebKit.
The 390 × 844 touch case checks the visible cooldown, a queued request
while the chart is open, observation-only stars and an invalid address.
Each engine's desktop and phone PNGs are in the ignored directory
`artifacts/ops/atlas-route/` in this checkout. The build passed all
three TypeScript projects. Vite warned about chunks over 500 kB.
Scoped ESLint and Prettier passed. The full Vitest run passed 2,412
tests in 257 files. Three optional cases for PostgreSQL, the lunar
correction sweep and Earth detail were skipped.

```sh
pnpm run build
pnpm exec vitest run --maxWorkers=2 --silent=true
TGU_ATLAS_PROOF=1 pnpm exec playwright test tests/e2e/mission-atlas.spec.ts tests/e2e/atlas-route.spec.ts tests/e2e/atlas-search.spec.ts tests/e2e/atlas.spec.ts tests/e2e/m5-galaxy.spec.ts --project=chromium --project=chrome --project=webkit
```

The integrated mission board, local targeting, paid travel and a fresh
reading after return still require the lead's end-to-end journey. These
Linux browser runs do not establish native mobile performance.
