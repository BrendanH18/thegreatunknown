# M6 · Field journal

W5 source and focused tests at `3618eea8b3745428ac574ed5103b5b3d5579ae91`
on `4cc0372a387503c111174bea3b03befe1a33c7eb`. W10 and the lead received
the early `8e1811d7` source and selectors. The integrated game tested here
is `b43ce369cbed279f7d844d896a390e9c0ed08b08`. Its five W5 runtime files
match the early source. The only later runtime change wraps a line for
Prettier. No service, save, world, asset or dispatch changes.

## Player route and interpretation

Open Flights → Flight journal → Visited at the start of a flight. Choose the
planet. Its ID and visit history are available before a scan. Return to
flight, press Scan, wait for Collect, reopen the journal and select the
survey. Rename changes the pilot's alias. Search by alias or full ID.
Scroll the record for the flight log and TDB times from J2000.

The article named `Record details` retains the alias in its h3, the model
and estimates in `.facts`, and history in `.log`. The `Earth comparison`
figure only appears after the selected survey resolves and passes the full
body and star ID checks. Changing records clears the figure and cancels
the read. An unscanned visit never starts one.

The solid circle shows the selected mean radius. The dashed circle shows
Earth on the same linear scale. The larger radius occupies 50 SVG units.
The grid is schematic. The values use the selected journal model and
the validated Sol Earth's radius and GM from `solarSystem()`. Both use
the spherical model at mean radius, with gravity GM/r² and escape speed
√(2GM/r). Earth itself gives the 1× reference in km, m/s² and km/s.
Unknown quantities stay unknown. Very small outlines can fall below a
screen pixel. Numeric ratios remain visible and no outline is enlarged.

## Verification

Used only `bx_6j8bdc23`, with fresh detached checkouts `~/m6-w5` and
`~/m6-w5-merged` and `sfw pnpm install --frozen-lockfile` in each. No
downloads were needed. Run from the checkout root with Bash.

```sh
sfw pnpm exec prettier --check src/ui/{fieldPlate,codex,journal}.ts src/ui/{fieldPlate,journal}.css tests/m6-codex
sfw pnpm exec eslint src/ui/{fieldPlate,codex,journal}.ts tests/m6-codex --max-warnings 0
sfw pnpm exec vitest run tests/m6-codex/ratios.test.ts src/game/codex.test.ts
pnpm run typecheck
```

On `3618eea8` all three TypeScript projects, formatting and lint passed.
11 tests passed, including the unrounded comparison for all 33 Sol bodies
and missing quantities. Initial formatting checks flagged a ternary and
later test wrapping. The first lint command also named the two CSS files
outside the ESLint configuration. Fixed the wrapping and checked CSS
with Prettier. Initial logs remain in `~/m6-w5-evidence/8e1811d7`,
`0808cb8d` and `6f3f1799`. Builds passed with Vite's large chunk warning.

For the integrated game the production sources remained at `b43ce369`.
Only the W5 tests were added to that detached checkout. The release
suites and independent sign-off remain with the lead.

```sh
git restore --source 3618eea8 --worktree -- tests/m6-codex
OUT="$HOME/m6-w5-evidence/b43ce369-3618eea8"
pnpm run build
JOURNAL_CAPTURE=1 sfw pnpm exec playwright test tests/e2e/journal.spec.ts --project=chromium --project=chrome --project=webkit --workers=1 --output "$OUT/journal"
sfw pnpm exec playwright test --config tests/m6-codex/playwright.config.ts --output "$OUT/flight"
```

The existing journal suite passed 21/21 across Chromium, Chrome and
Linux WebKit, including a failed lookup and retry, stale reads, cancellation,
legacy history, purchases, 65,536 entries and narrow touch controls.
The fixture measured at least 8.30:1 text contrast in its Earth and
generated views. The focused Chromium checks passed 4/4 on desktop and
emulated touch portrait. Both used the production root for actual scans,
alias changes, search and flight history. The separate local journal
fixture held a lookup across selection, rejected a duplicate alias, and
checked purchase cancellation without sending a rename or spending
anything.

Earth and seed 42's `gen/1/10,-1,1/0/start/p0` earned +4 data each.
The latter showed World 1, ocean, 6,090,700 m, 9.1951 m/s² and 10,583 m/s.
The measured outline ratio agreed with the displayed 0.956×. Gravity and
escape speed were 0.9363× and 0.9461×. Blue Marble and Far Harbour kept
the original models, IDs and recorded times.

## Evidence and limits

The lead cleared four native PNGs totalling 499,249 bytes. They are in
`artifacts/w5/m6-release/b43ce369-{desktop,phone}-{sol,unknown}.png`
on the Pi. They show the two renamed discoveries in the integrated build.
The phone shows both record controls, the diagram and the estimated
temperature. On a short desktop, scroll for the lowest rows and history.
The comparison and legend stayed legible in both profiles.

Boat retains the originals and first integrated run under
`~/m6-w5-evidence/b43ce369`. The runs under `b43ce369-6f3f1799` and
`b43ce369-3618eea8` also captured the scrolled histories and read the
backtick overlay.
Chromium used software WebGL2, 1280×720 High on desktop and 390×844
Low on emulated touch, both at 1×. No native phone, Apple GPU, Safari
or production performance claim.

`boat stop bx_6j8bdc23 --exact` completed without force on 16 December
2026 at 17:52:18 UTC. `boat info bx_6j8bdc23` confirmed stopped and verified.
`boat snapshot latest bx_6j8bdc23` confirmed generation 64, completed,
`ff4cb0b7-857a-43d9-bb35-c735f4da8b97`.
