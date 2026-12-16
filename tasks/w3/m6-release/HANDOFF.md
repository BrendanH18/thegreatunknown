# W3 · M6 survey destinations

Branch `feat/w3/m6-release` starts at `4cc0372a`. The coordination card and
M6 interface notes are at `2089117b`. The first playable pin was `6becddfb`.
The grid correction is `5201b302` and the dialog fix is `1431a89f`. The
approved galaxy cancellation change is `e308c23f`. The browser regressions
are `11708a68` and `5bc5da85`.

## What the picker guarantees

Open Galaxy atlas → Browse stars → Survey targets. The only shared contract
change is the `surveys` query. The picker selects the first result and
preserves the order of the signed opening cells and their star slots.
The approved CSS change spans the last button across both columns only
when the number of choices is odd.

Each request checks up to 32 generated candidates from the existing 18
cells. It returns up to six distinct, authenticated travel primaries.
The home and current systems, visited systems and visited, discovered or
sampled arrival bodies are excluded. The normal assisted insertion at
the paused flight time must place the ship over a planet of that primary
within 500 km of the surface. This is within both scan and dust range.
The sample can run out. A result does not guarantee a drive, fuel, elapsed
cooldown or permission to depart.

The chart serializes reads, honors cancellation and rejects changes to the
live visit, discovery or sample lists. No result list survives a reopen.
The ordinary quote, review, explicit confirmation and independent departure
checks still own travel. Browsing grants nothing. Escape from Star details
returns to the selection. Leaving the atlas releases modal focus immediately.
If the browser closes the dialog independently, its old confirmation is
invalid and the next galaxy frame creates a new local chart.

Leaving galaxy now calls the existing journey withdrawal immediately.
Escape and G in the same frame can otherwise skip the flight update
that clears the busy state. The retry waits for the first request to
drain. The original owner and task checks prevent a late completion
from clearing its successor. The menu and service paths are unchanged.

## Routes for W10

* **The Great Unknown, seed 42, 390 × 844 touch.** At home select World 1
  (`gen/1/10,-1,1/0/start/p0`), scan, collect and buy the jump drive.
  The first survey primary is **TGU 0,10,0 0** (`gen/1/0,10,0/0`).
  Review shows 500 kg and 60 s. Arrival leaves 17,500 kg. Select **World 1**
  (`gen/1/0,10,0/0/disk/p0`) at 400 km, scan and collect. The unrenamed
  home discovery already owns that name, so the new journal entry is
  **World 2**. Two samples leave 6 data and 3 resources.
* **Sandbox, seed 0, 1280 × 720 keyboard.** The first primary is
  **TGU 10,0,0 0** (`gen/1/10,0,0/0`). Review shows approximately 166.67 kg
  and 20 s. Arrival leaves `18000 - 500 / 3` kg. Select **World 1**
  (`gen/1/10,0,0/0/disk/p0`) at 400 km. Its first sample leaves 4 data
  and 2 resources.

Both destinations are rocky. The scanner and collection path report
“Iron core and silicate mantle”. Review cancellation preserved the selected
address and price. Each exported save contained exactly one paid arrival.
The next search omitted that system and the next quote showed cooldown.

## Verification on bx_95c74j8b

Run from `~/tgu` on Boat. Use fresh output directories for browser runs.

```sh
sfw pnpm install --frozen-lockfile
paths="src/core/contracts/voyage.ts src/flight/atlasRoute.ts src/flight/atlasRouteStars.ts src/flight/surveyDestinations.ts src/ui/atlas/browse.ts src/ui/atlas/query.ts src/ui/atlas.ts src/flight/journeyPanels.ts"
sfw pnpm exec prettier --check $paths src/ui/atlas.css tests/m6-destinations
sfw pnpm exec eslint --max-warnings 0 $paths tests/m6-destinations
sfw pnpm exec vitest run tests/m6-destinations tests/m5-route tests/m5-travel src/flight/journeyOrbit.test.ts src/ui/atlas/query.test.ts
sfw pnpm run typecheck
sfw pnpm run build
OUT="$HOME/m6-w3/m5-pending-final" node tests/m5-travel/pilot.mjs
OUT="$HOME/m6-w3/journey4" node tests/m6-destinations/journey.mjs
```

The frozen install, production build, 22 tests in six files, typecheck,
lint and formatting passed. The final logs are `install.log`,
`build-withdraw.log` and `checks4-*.log` under `~/m6-w3/`.
The preinstalled Chromium needed no extra downloads. The existing
post-confirmation cancellation and reload test passed again on the
final build in `m5-pending-final/`. Its saved flight recorded one
arrival and 17,833.333333333332 kg remaining.

The browser uses local production output, a fresh Chromium profile and
software WebGL2. The keyboard run tabs from the map through both new and
existing choices. The touch run also checks the picker at 320 × 568 for
horizontal overflow and scroll access to Open cell. The two full-size
picker screenshots show legible paired controls. These runs do not cover
native Apple hardware or constitute an independent visual sign-off.

## Evidence and first failures

The approved packet in `artifacts/w3/m6-release/` in the lead checkout
contains eight original PNGs from the `5201b302` build, two JSON receipts
and SHA256SUMS, 872,536 bytes total. All other files stay on Boat under
`~/m6-w3/`. The initial flight receipts, full saves and screenshots are
under `journey1/`. The reachability probe and log are `probe.test.ts`
and `probe.log`.

* `checks1-format.log` flagged both tests and `checks1-types.log` caught
  an unguarded read of `Outcome.jump`. Formatting and an assertion on the
  accepted outcome fixed both in `bcc37f18`.
* Before the dialog fix, `rapid1` showed G lost while a cancelable Escape
  left focus on the old atlas. In `rapid2` a native close after the second
  Escape left both the HUD and atlas hidden. Each probe has a script, log
  and PNG. The regression stops the frame clock across Escape, Escape, G
  for both Binary stars and Survey targets. It also closes the native
  dialog directly with the session still in galaxy.
* With `1431a89f` both journeys passed again under `journey2/`. The
  ordinary post-confirmation Escape, retry and reload passed in
  `m5-pending/`. The `rapid-pending1` probe showed a separate failure after
  cancelling a staged jump and reopening before redraw. The retry sat
  at “Jump requested” for 30 s with no new flight staged. The old flight
  retained all 18,000 kg. This led to the galaxy withdrawal change.
* The identical `rapid-pending2` probe on `e308c23f` staged, cancelled and
  reopened at the same frame timestamp, then retried the same survey ID.
  It staged a fresh flight and arrived with the HUD visible and 17,833 kg
  displayed. The original script, failure image and both logs stay on Boat.
* In `journey3/` Chromium timed out after 30 s taking the desktop cooldown
  screenshot after the successful retry. The fallback screenshot,
  receipt and `journey3.log` preserve the failure. The UI reported drive
  cooldown and the expected remaining fuel, with no browser page errors.
* On the unchanged final build, `journey4/` passed the reopening checks
  and the touch route. The exported Unknown 42 save had one arrival,
  17,500 kg, 6 data and 3 resources. At the lead's direction I ended this
  rerun after verifying that receipt. The lead separately reported that
  the integrated desktop probe on `292aa967` passed the exact saved-flight
  checks and captured the cooldown screen.
* Vite retained its existing large chunk warning, including the 905.95 kB
  render chunk. The lead owns combined release suites, independent review
  and hosting.

## Shutdown

The detached Boat checkout was clean at `5bc5da85`. I ran
`boat stop bx_95c74j8b --exact`, then checked `boat info bx_95c74j8b` and
`boat snapshot latest bx_95c74j8b`. The VM stopped without force on
2026-12-16 at 18:06:34 UTC. Boat verified generation 2806,
`02d4ab62-0f48-402d-85c1-5874c7d023f3`, at 18:06:34.709 UTC.
