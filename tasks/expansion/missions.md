# Flight assignments and return surveys

Give a pilot a reason to choose a destination, do something new there
and see a lasting result after flying home. **Flights → Missions** opens
a paused board in every ordinary voyage, including Sandbox. Keep the
original Sol course, the unknown start, guest mode and first flight
lesson. No new currencies in the discovery journal. The office never
flies, spends fuel, jumps, saves or changes login mode on its own.

## Shared rules

The public shapes are in [contracts](../../src/core/contracts/missions.ts).
The [plans](../../src/core/missions.ts) define titles, ordered proofs,
thresholds, merit, ranks and limits. [Offers](../../src/game/missionOffers.ts)
are calculated from the committed flight. The host rechecks an offer
against its own list before accepting it. There is at most one active
assignment. Choosing one, abandoning unfinished work and filing the
completed report are explicit. File exactly once. Once a kind and
anchor have a filed report, that pair stays in the log. Up to 1,024
reports. No repeating a credit on restore, jump, import or double tap.

Local jobs start at the primary in the current system. A return starts
at a different primary, with a known, previously visited world as its
anchor. It may require interstellar travel. The saved body and system
IDs always refer to the anchor. Names can change. Never use a player
alias for identity or silently route to a same-named object.

- **First light** requires a fresh discovery of the anchor and then its
  orbital dust. Accept in orbit before the first scan.
- **Sea trials** requires a fresh capture at the anchor, then departure
  with either optional instrument. A stock departure can be retried by
  docking again and fitting the instrument.
- **Two bearings** requires two fresh scans of an already discovered
  anchor. The inertial unit directions from its centre to the ship must
  differ by at least 45°. Give a live indication of the angle and explain
  how to coast, warp and return to 1×.
- **Ground truth** needs two new field samples from distinct sites on
  the anchor, then an unberthed bound orbit around it above terrain
  and air. A launch or hover alone cannot satisfy this.
- **Return signal** requires travel to the selected earlier discovery
  followed by a fresh orbital reading there. Use its latest alias and
  offer a way back to the right system or local target.
- **Special delivery** needs a new field sample followed by a fresh
  capture at the port orbiting that same world.
- **Second camp** takes the latest sample on this world at acceptance
  as a reference. Collect another at least 0.25° away on the globe,
  then reach the same orbital condition as Ground truth. Display the
  reference coordinates. A close sample remains a real field note.
- **Station to station** requires a new capture at the anchor, followed
  by a new capture at nextPort[anchor]. Both are in Sol.
- **The long way home** starts at a surveyed world with an unlocked drive.
  Discover a fresh planet or moon in a different star system, collect
  its dust and return to the anchor for an orbital reading.

Scans for readings reuse the real scanner, its bonuses, cancellation
and range. Only allow a repeat when it matches the next reading step.
Require the anchor as primary and target, healthy free flight, 1×,
outside air with positive clearance. A fresh reading measures position,
altitude, speed and the elevation of the primary star above the local
horizon. It does not award new discovery data or dust. Keep all positions
in SI and epochs in signed TDB. Normal rounding is for labels only.

## Save agreement

Use FlightRecord **v7** with exactly the v6 members plus
`missions: MissionLedger`. Restore versions 3–6 with an empty ledger
in memory. Keep v2 voyage, v1 snapshot and their existing arithmetic.
Retain wire versions and historical bytes until explicit save. Use
`'shipLog' in record`, `'expedition' in record` and `'missions' in record`
to read optional generations. Verify, detach and bound the small
mission ledger before touching large lists. Resolve identities and
verify evidence before replacing a live flight. Archive limits, digest,
Sandbox checks, local transfers, recovery, cloud protocol and server
acceptance all cover v7. Unknown versions remain invalid. The
authority and mutable state belong to a particular voyage, never to
a global browser flag. The only source of rank is the filed list.

## Assignments

Use the prepared checkout in /tmp/game on the assigned Boat. Only
the lead touches integration files or shared contracts. Add focused
tests within scope and write tasks/expansion/missions/<row>/HANDOFF.md.
No browser work outside Boat. Send captures to the lead for review.
All player copy must be legible, concrete and concise. Provide cleanup
and debug stats for any live subsystem. Avoid frame allocations. No
new dependencies. Use the ordinary project package manager directly.

| Row | Boat | Responsibility |
| --- | --- | --- |
| lead | bx_9wqksqvc | Shared types and offers, integration, committed observation, menu and HUD, flight, v7 consumers, end-to-end tests, release |
| track | bx_fmvfpq84 | Runtime evidence, acceptance, filing and repeat readings |
| proof | bx_6k5sn7e4 | Synchronous proof capture and asynchronous history checks |
| wire | bx_g7px322g | Archive envelope, storage, Sandbox and server |
| brief | bx_7b6mg7x4 | Offer and report copy, telemetry interpretation and actionable guidance |
| office | bx_qhqybnva | Accessible, illustrated mission board and report history |
| ranks | bx_mg4777qv | Fitted instrument bonuses and scanner lifecycle |
| routes | bx_2ksyfrv7 | Authoritative return destinations and atlas focus |
| art | bx_fpavyrk7 | Original mission and award insignia for the board |
| skiff | bx_zw3n2gxg | Earned rank markings on the spacecraft |
| clear | bx_mxmdtbvg | Station controls for a lateral departure before a retrograde burn |

### Module boundaries

- **track** owns src/game/missionTracker.ts and tests. Export
  `createMissionTracker(saved?: MissionLedger): MissionTracker`.
  No dependencies on other new components beyond the shared rules
  and types. The first observation primes cursors after restoration so
  no old fact can count again. Accept is synchronous after the lead
  rechecks the offer. The host observes every committed change,
  including asynchronous action completion and the last step before
  snapshot. Proof indices start at zero except station calls (one).
- **proof** owns src/game/missionProof.ts and tests. Export
  `captureMissions(input: MissionLedger, voyage: VoyageRecord): MissionLedger`
  returning detached deeply immutable structurally checked records,
  then `verifyMissions(ledger: MissionLedger, voyage: VoyageRecord, expedition: Expedition, shipLog: ShipLog, authority: Authority, signal: AbortSignal): Promise<void>`.
  Use the exact verified voyage. Check identity, order, chronological
  and rank constraints and evidence with batched lookups. Use only
  v6 components and shared contracts as imports. No new archive type
  dependency. Throw on invalidity. Use a bounded cancellable path.
- **wire** owns src/core/contracts/archive.ts, src/core/cloudProtocol.ts,
  src/game/{flightRecord,archive*,chunked*,sandbox*}, src/flight/serviceSize*,
  tools/cloud/api.ts and related storage and server tests. Use the proof
  interface above. The lead supplies `log.stats().missionCount` equal to
  reports.length plus one if active, zero otherwise. Account for at most
  three fixed-size proofs per row. Provide preflight, stale-count and
  old-format tests. Preserve existing v6 fixtures as old versions.
  The lead will update all other flight and browser consumers.
- **brief** owns src/game/missionBrief.ts and tests. Export
  `buildMissionBoard(scene: MissionScene, targets: readonly ReturnTarget[], notice: string, searching: boolean): MissionBoard`
  and `missionHint(scene: MissionScene): string`. The board is paused,
  supplied an up-to-date canonical name index including local and
  remote entries as available. Reuse missionOffers. The HUD hint runs
  at most five times per second, with no large history scans or complex
  allocation. Keep the current task and critical thresholds clear.
- **office** owns src/ui/missionPanel.ts, its local CSS and
  tests/mission-panel. Export
  `createMissionPanel(root: HTMLElement, send: (command: MissionCommand) => void): MissionPanel`.
  Mount a single modal dialog within root on first update. Own Escape,
  focus return to the invoking screen via close command, narrow layouts,
  keyboard and touch, safe abandonment, live statuses and bounded
  navigation of long offer and report lists. Do not require CSS at
  startup. Use Vite ?inline. Use fixed labels Missions, Accept mission,
  File report, Abandon mission, Back to flight. The lead opens the panel
  from Flights, resolves all data, sends updates and disposes the panel.
- **art** owns src/ui/missionArt.ts and its standalone fixtures/tests.
  Export `missionPatch(kind: MissionKind, bodyId: string): SVGSVGElement`
  and `rankPatch(merit: number): SVGSVGElement`. Original, themed
  static insignia with individual silhouettes for nine missions and
  progressive badges for six ranks. Use safe DOM, no external assets or
  ID collisions. Set viewBox, preserveAspectRatio, aria-hidden, no CSS
  imports or registration. The board controls size from 32 to 160 px.
- **ranks** owns src/game/{index,jump,campaignHint,payload}.ts, relevant
  upgrade preview and journal UI and tests. Accept optional fourth
  `scans?: MissionScans` in createProgression. Integrate repeat scanning
  without changing ordinary first scans or permitting duplicate dust.
  Use Flight.merit in every scanner, jump and guidance calculation.
  JournalSample gains optional merit supplied by the lead. Use rankFor,
  percentage bonuses on top of payload, quote and debit exactly. Never
  alter the stock ledger or grant a drive. The lead supplies the tracker
  and the honest merit on committed, visual and departure flights.
- **routes** owns src/flight/missionRoutes.ts and atlasRoute.ts and tests.
  Export `resolveReturns(voyage: Voyage, journal: Journal, signal: AbortSignal, anchor?: MissionOrder | null): Promise<readonly ReturnTarget[]>`.
  Discoveries intersected with visits, canonical system and orbiting
  body, newest first, using journal aliases. Resolve large collections
  efficiently and honour cancellation. Include local. An active mission
  can supply its visited anchor for a route home without a scan. It
  still takes a discovery to qualify for Return signal. Add one-shot
  `focusSystem(id: string): void` to createAtlasRoute, consumed on next
  open by an exact lookup. Never pre-confirm a jump. The lead supplies
  local targeting, calls focusSystem and opens the galaxy as needed.
- **skiff** owns src/render/vehicle.ts and its rank-related model
  helpers, shaders and tests. Use Flight.merit and rankFor, no marks
  for zero merit. Give higher ranks a recognisable flight marking that
  survives paint and payload changes. Reuse geometry or materials where
  possible. Verify the Low upload budget, paused craft and teardown.
  Capture at least two distinct ranks in flight or a real vehicle harness.

### Far Lantern departure

In a full Ground truth → Far Lantern → Second camp simulation, an
immediate retrograde burn after release ran back into the fender.
The lead owns the pilot, integration, collision handling and real
round trip. The **clear** builder owns only src/ui/portPanel.ts,
its styles, tests/port-deck and tasks/expansion/missions/clear/HANDOFF.md.
Expose an explicit **Move clear** command for nearby undocked flight.
Send `{type: 'mode', mode: 'clear'}` and keep existing controls and Abort
available. Use the normal pace settings. This burns translation fuel
to move sideways past the station and brake. Show the pilot's
`data.message` during the manoeuvre. Completion reads “Clear of arrays ·
speed matched”. Close station remains explicit. The command never claims
that a particular future burn is safe. No persisted state changes.
