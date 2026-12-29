# The Great Unknown

A browser spaceflight game about understanding an orbit, acting on that
knowledge, and returning with observations that belong to the player.
Correct simulation takes precedence. Time controls, guidance and a costed
fictional jump are explicit tools. Do not change the stack, cut a feature or
add a paid service without the owner's approval.

## Delivery and ownership

Start with the architecture gate, then W1, W2, W4 and W10. W10 provides the
first pinned install and CI. Use fixtures against reviewed interfaces to
parallelize all ten streams as soon as dependencies allow. Limit each stream
to one active implementation and up to seven independent reviews across the team.
Throttle on Pi memory pressure or sustained load above four. Investigate a
stalled worker after 30 minutes, correct its card and restart if necessary.

| Stream | Exclusive path | First deliverable | Later work |
| --- | --- | --- | --- |
| W1 engine | src/core except contracts | 60 Hz loop, hierarchy, seeded random | ECS, events, input, settings, loader, job pool |
| W2 render | src/render, shaders/render | WebGPURenderer, WebGL2, log depth | HDR, ACES, bloom, exposure, sky, ship, shader reload |
| W3 universe | src/universe, public/catalogue | dated Solar System elements | licensed local stars, cell streaming, stars, planets, anomalies |
| W4 physics | src/physics | ellipse, parabola and hyperbola solver | gravity, rails, SOI, drag, predictions and contact |
| W5 worlds | src/planet, shaders/planet, public/worlds | real scale Earth and atmospheric limb | terrain, climate, stars, lensing, ocean, clouds |
| W6 flight | src/ship | body controls, propellant and assists | autopilot, landing, damage, heat, instruments |
| W7 game | src/game | survey and mission state | upgrades, jump, persistence, modes, journal |
| W8 UX | src/ui, public/fonts | cockpit telemetry, touch, interactions | maps, settings, scanner, tutorial, accessible dialogs |
| W9 sound | src/audio | unlockable cockpit mix | ambient score, atmosphere and UI feedback |
| W10 quality | tests, tools, CI, src/diagnostics | scripts, lock, Vite isolation, Vitest, Playwright | numerical oracles, perf gates, image comparisons |
| Lead | contracts, composition root, ops, coordination | define, integrate, verify | resolve interface changes, review, release evidence |

Stream tests may be colocated. Cards assign additional exact paths. Use
small review units, generally under 800 lines excluding generated locks
and data. Use isolated Boat forks and keep main-only integration separate.
Snapshot integration before risky changes.

Every candidate, including configuration and lead changes, requires
independent Claude Code review. Use the model and effort specified in
[AGENTS.md](AGENTS.md). Review the whole diff, inspect visuals, run
meaningful checks and record the verdict. Address requests with the
original owner and re-review the entire revised candidate. Rethink and
document after three failed attempts. Dispute once with evidence. Only an
explicit APPROVE qualifies for main. Integrate unchanged approved trees and
record the review ID. Repeat architecture, gameplay and visual review for
each milestone. Keep reviews/QUEUE.md and reviews/LOG.md current.

## Milestones and release evidence

- [x] **M0.** Verify stopped base and forks, private GitHub access, checks
  on Boat, strict TS/Vite and reviewed contracts. Check CSP and render a real empty scene
  in Chromium, Chrome and WebKit. Test a hosted production build over HTTPS,
  both isolation headers and SharedArrayBuffer. Verify cleanup and recovery.
- [x] **M1.** Fixed simulation ticks and render interpolation. Render from
  10 m altitude out to 1 AU and back. Measure local precision at every
  reference transition, compare projected landmarks, inspect both backends
  for jitter, depth fighting and continuous angular LOD fades.
- [x] **M2.** Sun, eight planets, major moons, Pluto and instanced belt.
  Validate J2000 orientation, mass, radii, spin, gravity and escape speed.
  Prove Earth period error <0.1% against 365.256 days, Moon <0.5%.
  Test 100 circular orbits at 1,000x with rails disabled and relative energy drift <0.01%.
  Validate 100,000x and return to numerical integration on thrust or approach.
- [x] **M3.** Newtonian translation and attitude, RCS, Tsiolkovsky fuel,
  prograde, retrograde, target hold, kill rotation and guidance. Plan and
  execute a manual lunar transfer. Check draggable nodes, patched conic
  projections, closest approach, SOI crossings and burn timing against flight.
- [x] **M4.** Crack-free worker cube-sphere terrain with warped noise,
  craters, ridges and erosion across six rocky/ice/ocean/volcanic biomes.
  Verify Rapier local contacts, landing and launch, exponential drag and
  thermal load. Inspect spectral scattering, ozone, sunsets, glint, coasts,
  cloud parallax, moving storms, pressure-dependent exhaust and working
  cockpit gauges from orbit and on the ground.
- [x] **M5.** Credit and stream the real 100 ly catalogue, lazy deterministic
  barred spiral with dust, bulge and halo, stellar populations and binary
  systems. Validate stable canonical bytes across browsers and visit order.
  Verify searchable system and galaxy views, zoom, actual-position sky,
  jump fuel and cooldown. Check mass, colours, lifetime, frost and habitable zones.
- [x] **M6.** Play Sol Campaign, a seeded Great Unknown start and Sandbox.
  Verify scan, discovery ownership, naming, codex facts, data, resources,
  upgrades, guided first burns, capture, collection, indexed saves and reloads.
- [x] **M7.** Inspect black hole lensing, beamed disk, pulsars, rogue and
  eyeball planets, Roche rings, ringed super-Earths and nebula interiors.
  Check stellar granulation and corona, ambient music and cockpit/atmospheric
  audio, photo export, remapping, presets, scale, FOV, gamepad, subtitles for
  speech, reduced motion and colour-safe alternatives.
- [ ] **M8.** Enforce real measurements in CI and inspect evidence. Target
  60 fps High at 2560×1440 on M-series Safari and Chrome, 30+ Low on an
  integrated GPU, sim ≤3 ms, render CPU ≤5 ms and GPU ≤12 ms. Initial wire
  payload ≤15 MB and first interactive frame ≤6 s on a fast connection.
  No >50 ms terrain boundary hitch or sustained heap growth over ten minutes.
  Require native macOS, iOS and iPadOS Safari plus Chrome, Firefox and Edge,
  fallback behavior, final independent approval, hosted build, controls and credits.

At each milestone update PROGRESS.md with the SHA, preview, 3–5 screenshots,
perf, verdicts, gaps and next actions. Record any hour-long block immediately.
Never count missing measurements or simulated devices as passing evidence.

## Task boundaries

W1 owns the shared transforms. W2 owns renderer-local rebasing and the
vehicle exterior. The lead owns the opening camera and composition. W10
owns the lazy diagnostics module described in INTERFACES.md and the device
measurement procedure in tasks/w10/MEASUREMENTS.md. Use *.test.ts or
*.spec.ts for colocated Vitest coverage, tests/e2e for W10 Playwright, isolated
temporary fixture pages only in Boat, and shaders/<stream>/ for shader sources.
Others keep browser probes beside the code or in Boat-only fixtures.
Request dependencies through W10 with a reason, size and license before
adoption. Split large cards into separately reviewed increments as needed.

## Playable milestones

M1–M3 passed independent architecture, gameplay and visual review in M103.
The scope and evidence limits are recorded in [the log](reviews/LOG.md).
M4 passed independent architecture, gameplay, visual and distribution
review at 7fd98c9b. See [M4 verification](tasks/ops/m4-release.md).
Keep the landing, map size and paid departure regressions in the release
checks. M5 addresses terrain search at extreme warp and connects the
galaxy to flight. See [the M5 checks](tasks/ops/m5-release.md).

Converge the already built galaxy, campaign and showcase features on this
same playable flight. Review each milestone against its acceptance criteria.
Use representative desktop and phone layouts and direct controls. Prioritize
correct motion, understandable guidance, visual continuity, stable performance
and recovery. Keep native hardware budgets open until measured on device.

## December 16 · Observatory release checks

Exercise M6 and M7 from an ordinary entry with no privileged route.
The six campaign gates include the unchanged burn witness and new
painted grip regression. The M7 candidate maintains the pre-existing
stationary and manual flight paths. Inspect the eight instruments and
the HUD and cockpit in flight. Preserve the physical Earth Return
landing and check suspension, recovery and same-flight restoration.
Run M8 deployment, performance and native browser checks on the
combined release. Keep all unobserved hardware fields unknown.

## December 16 · Flight lab and release

Integrate the ten [M8 workstreams](tasks/ops/m8-release.md). Preserve
the normal game, all eight Observatory targets, Earth Return and the
three campaign modes. Recheck compact flight during actual input,
not just at rest. Check five production browsers, all startup transfers,
terrain crossings, timing and resource retirement against the exact
release. Preserve failed and interrupted attempts. Use the isolated
device test for native records, with results downloaded locally.
Ship reviewed fixes independently of hardware certification. Keep
the final release checklist open until its evidence is complete.

### Terrain acceptance

Evaluate hitches across the complete controlled descent and climb
as well as the immediate quadtree handoffs. Work can begin several
frames before a different level is drawn under the camera. Preserve
the original crossing windows for diagnosis. The ordinary Earth
Return route still requires physical support and powered departure.

### M8 review and device results

Keep M8 open after the integration review while the physical-device
checks are outstanding. Verify startup transfer size and readiness
in both desktop browsers, High orbit and the full lunar traverse,
Low and ten-minute memory on integrated graphics, and the manual
piloting route in Safari on iPhone and iPad. A refusal, incomplete
measurement or unavailable clock leaves its corresponding check open.
A desktop NVIDIA profile does not certify an Apple device.
Use the [owner checklist](tasks/w10/MEASUREMENTS.md) on the build being
reviewed. Preserve every raw attempt and the lowest observed margins.

### Flight performance comparison

The [performance work](tasks/ops/perf50.md) compares ordinary flight,
planning, charts, terrain and navigation with `1d4c8030`. The owner's
target is 50×. Time the full player actions as well as isolated work,
count completed draws, and keep all settings, contact rules, warp rates
and evidence thresholds. Repeat the browser journeys and review the
integrated build. M8 still requires evidence on the physical devices.
See the [measurements and reproduction steps](tasks/ops/perf50/HANDOFF.md)
for the paired measurements and their limits. The 50× target is met
for repeated burn edits and selected forecasts. Whole-flight timings
remain below that target. Keep the Chrome endurance failure visible
alongside the outstanding device checks.

### Whole game follow-up

The [second pass](tasks/ops/whole-game.md) keeps the original baseline
and adds `c9b0e492` as the previous build. Preserve the original pilot
journey for comparison. Also require completed draws for the six flight
controls, measure the advancing simulation during powered flight, and
check return visits, full transfers, resource lifetime and visual parity.
Keep screen refresh, simulation time and the time to complete a sequence
separate. See the [results](tasks/ops/whole-game/HANDOFF.md).

### Orbital light

The [graphics update](tasks/ops/orbital-light.md) starts with the
first view from orbit. Carry the lighting through ignition, eclipse,
cockpit and descent. Let pilots start a Sandbox flight at four more
worlds and take a photograph from the live camera. Verify actual
burns and saves, compare matched production captures and completed
frames, and record the stock 1440p sample counts with the GPU timings.
Keep the [results](tasks/ops/orbital-light/HANDOFF.md) separate from
the open M8 endurance and native-device requirements.

### Long flights and Railway

Run the [stability checks](tasks/ops/stability.md) against the ordinary
game. Require repeated ten-minute controls and check a continuous flight
beyond the first cache release. Include the paused Earth handover and
retired Observatory controls in the review. Measure the live HTTPS
policy on both entry points and confirm isolated workers. Keep native
Apple and integrated GPU evidence separate from Chrome on Boat.
Repeat the same flight against the public build. Keep an interrupted
control separate from a completed measurement. Check that idle catalogue
retirement frees the decoded records and that subsequent lookups work
without another transfer, including after a one-use handover.

### Optional player accounts

Keep existing flights accessible on the original Railway address. Support
verified file transfers to the new domain and a bulk guest transfer at
signup and in account settings. Autosaving must work while offline.
Test a second device, concurrent edits, account changes and rollback to
an earlier flight. See the [task card](tasks/ops/player-accounts.md) and
[deployment checks](ops/PLAYER-ACCOUNTS.md). Use the approved private
Railway storage. Check the candidate with Clerk Development in Railway
`Dev` before enabling the production instance. Keep the old game URL
guest-only and remove the temporary test resources after verification.
Show when an autosave is still waiting for cloud confirmation. Introduce the
game at `/` with registration, sign-in and guest play, a public privacy
policy and a direct game link at `/play`. Keep the dashboard's account
and save controls accessible on phones. Verify profile management,
sign-out, account deletion and the handling of local copies.
Check that stalled downloads release capacity, temporary issuer failures
retry, a refreshed history preserves unchanged choices and sign-out
checks the identity on screen.

Give new accounts a first flight briefing and a choice of guided or
independent flight. Link the briefing to the live Sol lesson. Keep
cloud saving automatic for signed-in players, support skipping and replay,
and keep guest preferences separate on shared devices.
Give first-time guests the same flight briefing and lesson without
an account step, including on a direct visit to `/play`. Guide corrections
in the planner and recognise a valid first burn with or without an explicit
comparison. Keep direct flight and legacy export links usable.

Keep the opening scene and use gameplay captures to tell the rest of
the story. Put sign-in in the header and repeat registration and guest
play after the gameplay views. Check switching forms with a typed email
and starting either flight from a single briefing. Lead with continuing
the flight when this browser has a pilot selected or a guest save.

An ordinary launch should return to the last saved flight. Offer a choice
when conflicting progress or unclear dates need a decision. Keep a
verified autosave per mode and pilot, honour deliberate new starts
and check the interruption and restore journeys on desktop and mobile.
Verify that shared flights can be kept, cross-tab writes preserve newer
progress and post-crash retries start at the recovered destination.
Check ordinary entry on a second device after a partial transfer retry.

## Gameplay expansion · Before promotion

1. Fly down to a chosen site on a suitable planet or moon, take control
   through touchdown, autosave while supported, then lift off and regain
   orbit in the same flight. Ground, instruments and contact must agree.
2. Leave the spacecraft, explore the surrounding terrain on foot, survey
   distinct sites, find the ship again and board it. Preserve the excursion.
3. Approach orbiting stations, match motion, dock and depart. Let pilots
   customize their spacecraft and see and fly their chosen configuration.
4. Connect discoveries, landings, fieldwork and station visits to missions
   with persistent progress, useful rewards and new reasons to return.

For each stage test the full journey, older guest and account saves, pointer,
keyboard and touch controls, failure recovery and the published build.

### Station flight and equipment

The [integrated flight](tasks/expansion/stations/HANDOFF.md) covers the two journeys below.

- In a fresh flight, locate the station, see its orbit and speed, close
  on a marked port and match attitude and drift. Include a guided approach
  and manual control. A hard approach must allow an abort and a second
  attempt. Autosave at the berth and board the same moving station on reload.
- Offer visible hull finishes and a choice of equipment with different
  flight or exploration benefits. Show the effects before fitting. Carry
  the chosen equipment, supplies and livery through departure, surface
  flight, interstellar travel and save transfers.

### Flight assignments and return surveys

The [mission journey](tasks/expansion/missions/HANDOFF.md) connects
the other three stages. Use the same ledger for each flight mode.

- Let a pilot pick an assignment, see the next action during flight,
  complete it through real survey, landing or docking activity and use
  the reward. Follow-up assignments should give a specific reason to
  return to a known world. Preserve progress over reload and travel,
  with clear accounting for rewards already earned.
- Fly a stock ship from Meridian to Far Lantern. Refill, descend to the
  Moon, collect a sample and deliver it to the station. Fly another
  expedition to a different site, reach a bound orbit and compare heights.
- Rename a discovery, leave its star and use Returns to come back for a
  measurement. Verify the fuel price, the completed report and the
  separate guest and account saves. An Unknown save must retain its
  own mission history when the pilot switches back to Sol.

### Planning a jump

Lead with playable destinations in the Galaxy Atlas. Keep every star
available for inspection. Explain any obstacle to departure and let the
pilot review a jump from pause or time warp. Check that planning a burn
or a transfer warns before it spends the last basic jump's fuel.

### Launch page and flight instruments

Use shots from the shipped game to show the Moon walk, the approach
to Meridian, a refit and a return survey. Let each homepage mode open
its own flight. Keep sign-in optional and the Sol tutorial available.
Check a fresh launch and a returning pilot, plus the sound offer,
cockpit welcome, thermal status and orbit planner on desktop and touch.
Check both public entry points with scripts off. Verify that a shared
link carries the Earth image and that an installed game launches into
flight on the same origin. Verify the icon sizes and release headers.

### Share a spot

Let a pilot send an orbit, dry landing approach or Observatory target to
a friend. Launch from a clean link with no saved flight or account data.
Verify both origins, malformed links, guest and signed-in saves, mobile
copy and clipboard denial. Publish only the introduction and privacy
page for indexing. Keep the game crawlable so search engines can read
its `noindex` directive, including on shared links.

### Error reports and public privacy policy

Keep the game fully playable without error reporting. With a public
Sentry DSN, send only code locations, broad failure categories and
the release ID. Verify the wire payload against fault fixtures, check
page and worker isolation, and measure the cold download. Keep the
privacy page readable on a phone without JavaScript and give players
a direct way to reach the developer about their data.

### Flight camera and Settings

Give pilots a visible way to recenter a dragged or framed view while
keeping their flight controls active. Check orbit, approach and walking,
including the compact HUD. Use one Settings symbol in flight and in the
dialog.

### Flight sound and station refits

Keep silent flight clear of prompts. Let pilots enable sound from
Settings, recognise renamed worlds in Return missions and resume the
automatically saved flight after a refit. Check keyboard and touch input
and restore the fitted ship on a second device.

### Flight controls and recovery

Keep Pause and Resume under the same tap. Open the landing and station
decks from pause, and use the pilot's steering keys on foot and at a port.
After a lost ship, show the cause, the hull reading and a choice of a
fresh attempt, a saved flight or a new destination. Let a pilot who
finishes the first lesson preview an Autopilot transfer to the Moon.

### Pre-launch checks

Keep every landing command reachable alongside sound and safe areas.
Verify recovery after a lost ship, a fresh Earth Return, returning guest
and expired account entry, and the first flight choices on a short phone.
Confirm that a repeat visit reuses the static images and flight assets
and that the browser still fetches the latest pages and pilot data.

### Faster continuous integration

Halve elapsed time from starting Checks to the final verification on
standard public runners. Preserve the existing test inventory and failure
gate. Exercise real save transactions, more flight trajectories, screen
sizes and Firefox controls. Compare the old and new workflows on the same
branch and record runner time separately from elapsed time.

### Public release verification

Check the exact revision on both hosts. Follow a first-time guest from
the homepage to a saved flight, open a shared approach and resume the
original flight. Verify that leaving Earth Return keeps an existing guest
in the game and that switching away from a pilot respects the guest's
own briefing and saves. Record hardware results separately from the
[Boat and production checks](tasks/ops/public-release/HANDOFF.md).

### Two flight modes

Default to Exploration with Earth and The Great Unknown as starting
points. Keep Sandbox and landing practice available. Check first flight
and account transfer, cold launch retry, seed selection, autosave and
switching between all three saved flights on desktop and touch.

### Whole-game verification

Exercise guest and pilot entry through flight, travel, surveys, missions,
surface work, stations, observation and return. Check the same progress
after a reload, interrupted save, upgrade and transfer. A rejected link
or unplayable import must leave playable progress available. Replay
the failures with the combined changes and record software and hardware
coverage separately in the [verification report](tasks/ops/game-verification/HANDOFF.md).

The [follow-up](tasks/ops/game-recheck/HANDOFF.md) repeats the browser
journeys on Firefox and Edge as well as the release projects. Check
that the seeded imagery, station safety and mission history survive
the memory changes. Score independent Chrome flights and consecutive
ten-minute windows with the existing limits. Preserve failed readings
and report native hardware separately.

### Flight recovery and progression

Repeat the [six gameplay failures](tasks/ops/game-fundamentals/HANDOFF.md).
Keep an earlier checkpoint through a dangerous approach and preserve the
original save through repeated retries. Earn a survey during a retry,
reload and retry again, then restore both flights in either order.
Check another crash after restoring and a retry with a damaged backup.
Fly with an unaffordable draft and an active mission. Verify warnings,
reloads and interrupted saves.
Check every first purchase in The Great Unknown, then complete a stock
Saturn survey above the air. Have Opus 5.6 independently verify the fixes.
Test checkpoint retention when a possible encounter interrupts the
forecast. Resume the earlier orbit, change target and verify the new save.

### Pre-promotion polish

Play through the opening briefing as a first-time guest and as a pilot.
Interrupt the lesson after scanning, while editing, during a countdown
and after completing the burn. Compare the forecast and measured orbit.
Return to every occupied start, a shared location and a modified link.
Cancel, reload and try again. Check the contents and dates of the current
flight and backup, then recover earned progress after two restarts.

Fly on desktop and narrow touch layouts. Read the instruments during a
hover, touchdown, pause, guided docking, refit and Earth Return. Look for
ambiguous targets, unhelpful advice, stale confirmations and changes of
speed when moving between System, Autopilot, Atlas and the Observatory.
Review the combined build independently. Keep evidence from simulated
pilots and software graphics separate from the Dev sign-in check,
uncoached first flights and native Apple device results.

See the [integrated results](tasks/ops/flight-polish/HANDOFF.md) and
[first flight playtest](tasks/ops/flight-polish/PLAYTEST.md).

## Basic gameplay recheck · 28 December 2026 UTC

Twenty Claude assignments [reviewed the combined candidate](reviews/LOG.md#basic-gameplay-review--28-december-2026-utc).
Before another observed first flight, repeat the [failing journeys](tasks/ops/basic-play/HANDOFF.md)
against the corrected build. Fly from Earth to the Moon and back with
a stock ship, then continue playing. Check rewards on both sides of
a reload during a countdown. Complete the first burn after taking
time to read. Repeat the saved flight choices on a second device.
Keep the native hardware and real account checks in the playtest plan.

## Gameplay repairs · 28 December 2026 UTC

Follow the [repair assignments](tasks/ops/gameplay-repair.md) and
[review log](reviews/LOG.md#integrated-gameplay-reviews--opus-56-high).
Check a complete flight from a blank browser and from a damaged or
depleted legacy save. Verify both modes and the separate Earth Return
sequence. Keep physical controller, native Apple, real account and
observed first-flight evidence separate from simulations.

Before recommending promotion, check all of the following on the combined build.

- Fly the guided and independent opening routes through a useful next
  destination. Demonstrate a way back to service when the tank is empty.
- Test default and delayed burns, takeovers, editing and saved-flight
  recovery. Verify what the log, archive and next launch each report.
- Compare the offered controls and fuel decisions on a short phone,
  a laptop and a desktop. Exercise keyboard and simulated pad input.
- Repeat the project checks, investigate failures and have Claude
  independently check the repairs and subsequent corrections.
- Hold a paid arrival before the archive receipt. Test a slow first
  check, a slow retry, an occupied slot and unavailable storage.
  Reopen the flight and verify the destination and fuel.
- Follow the fuel warning through touchdown on a short phone. Check
  which survey actions the landed ship can actually perform, then read
  the saved flight and step outside.
- Move sideways to find a clear site. Follow the next warning at
  the end of the fuel reserve. Check a low valley, a climb to service
  in Sandbox and the actual cost of leaving Mars.
- Finish the first survey on the ground. Check what the pilot can do
  with the data and resources just earned, including buying a drive
  before launch and getting back to Earth with both fares paid.
- Turn a first bearing from a vertical climb into a second reading
  at least 45° away. Check the actual burn, terrain, recovery and
  saved report on small moons with and without a drive.
- Allow the pilot time for each control. Check changes of direction
  over uneven ground and the transition from a paid climb to Galaxy.
- Follow the landing cues across steep terrain, through a climb and
  back to a hover. On a short phone check the next command is within
  reach over both rough and clear ground.
- Collect during a long countdown and reload while the archive is
  busy. Keep the reward, leave the engine off and protect another
  tab's recovery copy, including older saves.

Record the outcomes in the [repair handoff](tasks/ops/gameplay-repair/HANDOFF.md)
and [Opus 5.6 High log](reviews/LOG.md#integrated-gameplay-reviews--opus-56-high).
Keep [observed play and real devices](tasks/ops/flight-polish/PLAYTEST.md)
as a separate decision before promotion.

### 29 December · Verification

Claude Opus 5.6 High [approved the combined repairs](reviews/LOG.md#final-gameplay-review--29-december-2026-utc)
at `a6812a95` for observed playtesting.
The [flight and return evidence](tasks/ops/gameplay-repair/HANDOFF.md)
covers the stock round trip, interruption during a countdown,
tutorial timing, flight selection and input recovery. The
[review record](reviews/LOG.md#integrated-gameplay-reviews--opus-56-high)
links findings to checks on the combined work.

Before promotion, run the [player sessions](tasks/ops/flight-polish/PLAYTEST.md)
on a matching preview. Include a first visit over a fast connection
on real hardware. The [startup results](tasks/ops/gameplay-repair/EVIDENCE.md#from-the-guest-briefing-to-a-responsive-ship)
include six launches over the time target. Check live Dev account
transfer and conflicts, Apple devices and a physical controller.
