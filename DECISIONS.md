# Decision record

## 2026-12-28 · Independent reviews

The owner's choice of Claude Opus 5.6 High for this project supersedes
the reviewer selections below. The [project instructions](AGENTS.md#execution)
now exclude Fable from every review. The two unfinished reviews were
cancelled. Opus reassessed the changes from the beginning of the
[gameplay repair pass](reviews/LOG.md#integrated-gameplay-reviews--opus-56-high).

## 2026-12-14 · Reviewer for the rest of this run

The owner switched the independent reviewer from Fable 5.2 to Opus 5.5
at high effort for the remainder of the current build run. See
[AGENTS.md](AGENTS.md). Preserve findings and test evidence from interrupted
reviews. Each unfinished candidate still needs an independent verdict.

## 2026-12-13 · Bootstrap

- The existing private BrendanH18/thegreatunknown repo was empty. The Pi
  checkout at /home/pi/code/thegreatunknown also resolves as ~/thegreatunknown.
  Use the first feature ref for bootstrapping. Only set the GitHub default
  to main once the entire initial tree has been reviewed. No unreviewed
  root commit on main.
- T3 owns the isolated Git worktrees for delegated Pi sessions. Keep
  ~/tgu-worktrees/{stream,review} as aliases to their actual locations.
  Use one review checkout per run, read-only by assignment. Use up to three
  concurrent Fable reviews, independent of the stream count. Gate concurrency
  on swap activity and sustained load. Preserve progress on disk between runs.
- Use normal private exact-stop snapshots with a TTL on every live fork.
  The default machine has four virtual CPUs and software graphics. No account
  environment injection. Operational evidence goes in ignored artifacts/.
  Keep recent verdicts there as well as summarizing them in reviews/LOG.md
  in the next reviewed change. Tag each approved tree with the review ID.
- Tests run on Linux in Boat. Linux WebKit checks functional compatibility.
  Device-specific speed, memory, thermal behavior and native Safari remain
  separate acceptance gates. A claimed GPU identity in a browser is insufficient
  evidence of hardware acceleration. The base reports llvmpipe in glxinfo.
- Use Three.js WebGPURenderer and TSL with logarithmic depth on both backends.
  This retains programmable shared materials and WebGL2 support. See
  [WebGPURenderer options](https://threejs.org/docs/pages/WebGPURenderer.html).
  Keep graphics objects at the rendering boundary. No framework in the loop.
- The first playable view is a live Earth orbit. Compose a sunlit curved
  horizon, shadow detail, an original flight vehicle with a readable silhouette,
  restrained starlight, thin white nav markings and amber interactions.
  Keep flight visible during onboarding and support touch from the outset.
- Use J2000 ecliptic SI coordinates, +Z north. Render using the same
  right-handed axes, with explicit attitude transforms for models and cameras.
  Use JS doubles and translate between nearby frames before any GPU conversion.
  No single galaxy-scale vector ever becomes a local navigation coordinate.
- Treat real orbital data as dated approximations with documented epochs,
  reference planes and limitations. See [JPL planetary fits](https://ssd.jpl.nasa.gov/planets/approx_pos.html)
  and [satellite elements](https://ssd.jpl.nasa.gov/sats/elem/).
- A001 round one identified circular fuel accounting and presentation jitter.
  Use a pure propulsion profile, integrate to the first event, then commit
  only accepted time. Keep render ephemerides separate and use one interpolated
  time for all visual poses. V1 freezes the M0–M2 surface. Later work retains
  multiple manoeuvre nodes, binaries, upgrades and physical contact.
- Per owner choice the Apple test runs via a hosted page opened by the owner,
  with local export. Agents run no project commands on Apple equipment.
- The base's repo write identity is encrypted. Its high-entropy unlock value
  exists only on the Pi. Remove the sealed identity from forks before use.
  The active fetch identity is read-only. The review VM's dry run confirmed
  GitHub denied write access. No sandbox needs usable write access.
- Boat [machine specifications](https://docs.boat.dev/machines) confirm x86
  Linux and no GPU. W10 gets an opt-in view with read-only counters and public controls in a
  memory-only session. No player save access or result upload.
- Use one ship propellant mass shared by the main and RCS plumbing with
  separate specific impulses. Use parent plus child GM for relative periods.
  W2 owns the 1 km GPU rebase. W1 owns transforms.

### A003 · Interaction and evidence

- Use explicit physical keys and a transient main engine command. The root
  resolves modal commands and combines touch, keyboard and gamepad once.
  Power and motion remain under the player's control.
- Stage new devices through a closed replay menu on a memory-only flight.
  A missing telemetry probe has a dedicated sentinel and cannot score a pass.
  Separate aggregation from the interface to make invalidation testable.
- Carry sampled IDs in the journal. Prepare jump targets before committing
  cooldown and fuel in the same synchronous turn. Permit only reviewed
  interface increments, leaving detailed contact and autopilot work for M3.

- Keep distributable runtime licenses in public/licenses. Copy files from
  the exact pinned dependency installation on Boat and verify with cmp.
- Run the publicly hosted static build as a separate OS identity with no
  visibility into the home directory. Check the live site from another
  Boat sandbox including response headers, workers and actual pixels.

### Reviewed foundations and test evidence

- Keep the actual J2000 position and velocity direction for the Moon, with
  a small change to speed to fit mean orbital size for the fixed Kepler
  model. Report the tradeoff explicitly. Validate this approximation alongside
  the untouched reference vectors. The ship uses numerical gravity.
- HYG is a distinct data product. Keep any adapted data under its upstream
  terms with provenance, credit and change history separate from game code.
- Early numerical and rendering reviews use pinned predecessor commits.
  Reverify rebased candidates in Boat before their own review. Inspect and
  review the whole assembled tree again before releasing a milestone.

### A006 · Flight integration

- Allow W4 to expose its existing time-stamped frame factory and a subset
  of Dynamics for independent verification. Keep predictive conics separate
  from the force integrator and only enable the planner when both exist.
- Use independent device reports per exact build. In the normal opening
  shot we can choose a date which gives dawn over the North Atlantic. The
  measurement route keeps J2000 and uses the true lighting at that date.
- Warm shaders and textures before first interactive flight and measure
  that cost from navigation, including the first uploaded images. The first
  W5 capture demonstrates that the cost is significant on software graphics.

### A006 revision

- Apply direct and indirect gravity for every other massive body in stable
  system order. Keep accelerations physically explicit and test state
  continuity at SOI switches. Fixed conics omit real third-body tides.
- Add a trial fuel cutoff for integration across the last partial thrust
  interval. A continuous test force can omit it. Dispose unused jump-time
  graphics immediately. Rebind all input when replacing a canvas.

### A006 · Shared tank depletion

W6 owns the constitutive demand and tells W4 the exact depletion time.
Positive infinity denotes no finite cutoff without deleting a hot-path
property. At exhaustion the force is already zero. The final powered
quadrature stage must approach that time from the left.

## I110 · Combine the approved orbital foundations first

Keep M0's production entry, public directory, workflow and host together
while integrating the independent libraries. Retain the previous host
snapshot for rollback. Preserve the more recent M0 review and operations
records where A006 shares older versions. Only the later flight release
will activate gameplay, its new inventory and the local device lab.

The offline seed comparison must compare aligned waveforms. Average
levels alone discard timing, so distinct scores can sound different at
nearly identical levels. Keep the same seeds and level checks for the
gain tests. Compare both stereo channels sample by sample for identity
and variation, as in the W9 adaptive probe. No mixer change.

## I111 · Scoped flight release

Use the last reviewed foundation and copy only the measured flight inputs.
The [manifest](tasks/ops/first-flight/sources.tsv) identifies every source
revision. Review the integration delta separately. This avoids coupling
basic orbital flight to the experimental terrain, damage, jump, contact
and archive work. Keep paused scene reuse limited to the ordinary game.
Use the first hidden Earth submission for the plume preview. The live
session remains unpowered. Reject the old polar arc even on the return
leg. Record the reviewed verdict in the next change to preserve the
identity of the exact tree being reviewed.

## 2026-12-14 · Publish the reviewed orbital assembly

Promote I111 without changing any release file. Its own six commands
passed on both forks. The extra manual profile interruptions reproduce on
the approved control, and the diagnostic deliberately interrupts after
a long gap. Keep that rule and disclose the failed runs. The exact release
is served while M103 records, images and full milestone reviews follow.
The branch CI passed, but main CI failed during firewall startup. Keep
that separate from the actual game checks and fix it before release.

## December 16, 2026 · Earth return

- Use the same departure state and the ordinary Rapier settings. Verify
  weight-bearing contacts over two seconds, a quiet body and safe gear
  motion. A transient first ground reaction is possible while the pads
  rise. Require separation before handing the paid result to the air model.
  No repositioning or origin selection. Preserve actual abort costs.
- The player explicitly accepts a one-way guided sortie from Flights.
  The forecast uses an isolated worker while orbit is still available.
  Load the immutable programs and authenticate the required map bytes
  before Transfer. Fetch may decompress the body. The HYG digest and
  length check apply to the decoded payload.
- The sunset control studies a different time of day at the same landing
  site. Its clock cannot advance the ship. For ascent, show the clearance
  under the pads. The centre of mass is several metres higher.
- Give priority to the complete release journey and visible defects at
  ordinary screen sizes. Keep measurements of software graphics separate
  from native device results.
- Trust the measured support window, even if a final solver substep
  leaves weight on a diagonal pair. Require a third foot close to the
  ground, keep all motion and impact checks and require a pilot command.
- Choose the compact map set before Transfer when the texture limit or
  viewport calls for it. Keep the same budget for ordinary terrain and
  limit the flight quadtree to 144 splits so both covers fit a phone.
- Generated moons can carry a lava surface inferred from high tidal
  forcing. This is a terrain classification. It does not add power to
  the host star or change the calculated equilibrium temperature.

### 16 December · Navigating the galaxy

- Use one seeded density model for background light and cell generation.
  Plot samples where stars can actually be inspected. Keep the address
  lookup available when markers would overlap.
- Keep the original system ID at the barycentre. A wide binary adds a
  companion at the end of the body list. It can be targeted in flight
  without becoming another jump address. Preserve earlier planet records.
- Count the starting system as visited in the atlas, even for old saves
  whose first recorded visit is only a planet. This changes neither the
  flight log nor the rewards.
- At extreme warp near a ridge, accept only the checked part of a coast
  and drop warp before running out of terrain probes. Use local clearance
  near terrain and distinguish the mean-radius altitude.

### 16 December · M4 release

Ship the reviewed game unchanged at 7fd98c9b. Preserve evidence and record
the final release in the following reviewed update so the tested revision
and the main tag keep the same identity. Keep the desktop and phone
journeys as release checks. Keep the server separate from the review
and build machines. Continue to track the missing Rust publisher link
map, the small step at sunset and native device performance.

### Preserving a paid route · 16 December

The charge belongs to the arrival. Aborting staging releases that request,
including when the atlas reopens within a single frame. Cover that interaction
with an actual paid retry. W3 owns the galaxy exit in journeyPanels.ts for
this change. W1 keeps the general menu owner. Keep the old comparison sources
verbatim with the probe so the canonical tests also run in shallow clones.
A long companion orbit is observable but can exceed the prediction horizon.

The Moon course fills one editable draft. Subsequent burns use the new
forecast and actual time. The tutorial changes the path, and an engine
upgrade changes the burn duration, so teach the stock course on a fresh
Sol flight. Record the difference between a suggested ideal impulse and
finite thrust. The pilot still chooses the node, warp and execution.

## December 16 · Keeping observation separate from travel

Use the existing flight and record authority to open a temporary remote
view. An observation cannot move the ship, populate the journal, purchase
an upgrade or bypass a refused destination. Load one instrument at a time.
Cancel requests and retire the old graphics context before continuing.
After device loss, start a new view on the requested subject. Use a
successful display draw to produce a PNG without page controls.

The ship, atmosphere and spectrum are original procedural assets. Keep
the exact offline recipes and reference checks with the game. Ship the
outputs from the supervised CUDA job and defer them beyond activation
or until their instrument is requested. The ray integrator remains in
double precision on the build server. The shader receives a single
precision representation of its result. Flight, orbit and journal
authority never use the display buffers.

GitHub protected the owner's address during the M6 promotion. Retain
private audit records and existing main history. New milestone releases
use a single descendant of the approved base carrying the product files
with the public noreply identity. Compare file content, check both new
identities and the tagger, and review the exact object before release.
Historical addresses must be addressed separately before the owner
makes any repository public. The repository remains private.

## December 16 · Separating device evidence from flight saves

Keep the opt-in test on the release origin. Each pass owns one new
Sandbox flight and cannot access the pilot's save archive. Retire workers,
input and graphics on interruption. Measure calibration before the scene
starts. Align manual activation with the display callback after setup.
Keep every measured frame, including dropped or duplicate intervals.

Count decoder traffic by request start in the document clock. An 8192
promotion that starts before the reveal counts in full. CI also compares
the measured response lengths and actual bytes written on a fresh
HTTP/1.1 connection. Separate observations on software from physical
device evidence. Never assign a passing value to a missing GPU counter,
unconfirmed network, interrupted route or unsupported device.

A ring in the current model is an infinitesimally thin sheet. When the
viewer lies in the sheet it projects no area. Skip just that degenerate
draw so the rolled equator does not produce flickering dots. Keep its
shadow and restore the draw when seen from either side. The black hole
caption now identifies the enhanced spectral colour.

### December 16 · Revisiting the sky and caring for the ship

Revalidate the catalogue, ray table and colour data on every use.
Strong validators distinguish the transmitted encodings. Unchanged
bytes may be reused after confirmation. Updates at the same path must
still take effect. The device lab needs a fresh navigation for startup,
so a revalidated transfer cannot certify a cold load.

Defer ship material adoption when the Low upload budget is full.
The admission trial sees a separate candidate. A denial cannot dirty
the live primer. Reuse matching projected panel corners and count the
index. The same plates, normals and UVs fit without raising the cap.

Keep the reported ten-minute failures. Stable renderer objects and
a separate diagnostic showing compiled code growth do not turn a
failed heap series into a pass. The diagnostic changes collection
timing, so it cannot offset even one byte of the scored series.

## 16 December · M8 verification on slow software renderers

Keep the ordinary unit gate deterministic by allowing 15 s for the
single 36,900-tick test. Preserve its full simulation and assertions.
Record the optional Mesa path with the actual Chrome browser, require
the llvmpipe identity and keep the normal SwiftShader path available.
Both remain descriptive. Allow the eight-draw CPU rehearsal 30 seconds.
A hardware run still needs 60 optical draws in ten seconds. Allow the
idle sensor up to five seconds to supply four readings within the same
175-second overall deadline. The flight and report thresholds stand.

## December 16 · Measure terrain stalls outside level changes

M8-R1-3 retained the real production crossing positions and showed
that a 60, 400 or 950 ms interval between them could be labelled a
pass. Uploads can occur several frames before a cover change. Include
every measured submission, the interval to the first drain callback
and all overlapping long tasks. Keep the more detailed crossing records,
the 50 ms threshold and the same flight. A report from another build
cannot certify these checks.

## December 16 · Silent device flights

Only an explicit sound choice in ordinary flight grants consent.
Do not open a sound device on the first key or tap in an isolated
test. The WebKit review measured a delay longer than the interval
limit even in an empty audio graph. Keep the original timeout and
observe real audio construction in the manual route test.

## December 16 · Release browser checks in CI

Use the existing guarded installation for Chromium, Chrome, WebKit,
Firefox and Edge together. Only a verified mirror index mismatch
before installation can repeat the command. A firewall error stops
the job. Assert the full command on the first attempt and on retry.
After the cold profiles, verify a cached Observatory return and the
lab's rejection of a warm start. Exercise mixed input, cancellation
and the first burn editor in Chromium and WebKit. Retain the original
ordinary-flight suite, independent device coverage and native evidence
requirements. The long software and physical-device runs stay separate.

## December 16 · Constant heap reports

Ten identical minute minima cannot distinguish a stable live heap
from a rounded or frozen counter. Keep the numbers and slope visible
and the verdict unknown. A varying zero-slope series can still pass.
Do not change either growth limit or remove any failed measurements.
Inspect individual timing gaps alongside high-refresh averages.

### December 16 · Heap resolution in ordinary flight

Keep the independent ordinary-flight arithmetic and its two unchanged
limits. Require a second check that the ten observed minute minima
are not all identical. The lab and the control must both leave an
unresolved counter open. No change to driving, sampling, the V8
configuration or earlier results.

### December 16 · Observatory cache proof

The local HTTPS cache journey reached Nebula with a catalogue 304
and no page errors. Reading the image on a software renderer exceeded
Playwright's 30-second screenshot timeout at `3821e522`.
Keep all four native-sized captures and record their durations. Allow
up to two minutes for each readback after the ready check. Retain the
60-second target deadline, the exact file and HTTP checks, the actual
controls and the unverified cold-load verdict for a warm session.

### December 16 · Black hole playback

The NVIDIA profile on `041a7193` showed roughly 20 draws per second.
Waiting 1/24 s after the last draw discards two out of three callbacks
on a 60 Hz display. Target 60 Hz for the illuminated disc when playing
on High or Ultra. Carry fractional deadlines on faster displays and
discard missed deadlines after a slow frame. Advance model time by
elapsed playback time. Preserve the lower presets, reduced motion,
Dark sky, the other instruments and the full optical pipeline.

Keep the first-input silence check in the existing automated suite.
The manual Flight lab must leave sound off. Ordinary players choose
whether to enable it. Neither change alters a physical-device limit.

## December 17 · Autopilot

The owner asked for a complete autopilot. It flies the existing physics
rather than replacing any of it. A program sees only an owned copy of
the flight and returns one leg at a time. The computer then flies that
leg through the same clock, pilot, burn guidance, terrain and n-body
stepper as a human pilot. After every leg the program plans again from
the state the flight actually reached. Planning uses patched conics and
finite burns. Mid-course corrections take up the n-body difference,
including the pull of a moon the ship has just left.

- Burns always run at 1×, as manual burns do. The computer hands each
  one to guidance 90 s ahead after a coast, or up to 180 s when it is
  already near, so the turn can settle to the guidance tolerance. That wait is the largest part of a short program
  in real time. Warping the wait would need a different attitude model.
- Ordinary flight ends on contact, so the computer never lands. Descend
  and hover keeps a measured clearance over airless ground and climbs
  back at the fuel reserve. Landing stays in Earth Return.
- Transfers go one hop at a time: to a moon of the primary, to its
  planet, or to a neighbour around the same parent. A star is never a
  destination. The dialog names the first stop for anything further.
- Quotes include a 25 m/s reserve, a correction allowance and trims. The
  original allowance was 50 m/s, or 140 m/s between moons of a planet, where
  measured corrections and capture overrun reached 124 m/s (Io to
  Europa). A capture that cannot afford a low circle ends in the lowest
  affordable ellipse and says so. A climb from a hover keeps the 25 m/s too.
- Rings are drawn only. Autopilot orbits may cross them. The parking
  orbit after a jump keeps its earlier rule.
- The programs add about 64 kB of minified JavaScript (25 kB gzip) to the
  boot chunk. That is small against the 15 MB startup budget. A static
  import keeps the headless flight tests synchronous.
- Engaging any program other than the burn plan clears the pilot's plan
  and says so. A steering input is the universal takeover.

## 2026-12-19 · Flight performance

- Bound queued frames in ordinary play. A long GPU backlog left the
  player looking at seconds of old state on slow drivers. Keep input,
  simulation and audio running. A presentation uses the latest state.
  Keep the device lab's existing per-frame timing and thresholds.
- Keep the original Earth mesh and texture resolution. Reorder its
  triangles once, then draw the ranges inside conservative bounds that
  include the far atmosphere. Preserve filtering at the poles and date
  line. Reuse work on maps and terrain only while their inputs agree.
- Use separation bounds to skip unnecessary encounter searches. When
  the bounds cannot rule out an event, use the original solver. Check
  real forecast points and flight states against the original tree.
- Separate end-to-end latency, throughput and CPU timings. A 50× win
  for one operation cannot establish a speedup for a complete flight.
- Keep the orbital Earth programs through late weather and resolution
  changes. A 425,984-byte increase in peak texture storage during
  promotion removed the two long tasks in the desktop opening trace.
  The optional bytes still load after activation. Hold both map leases
  through the high-resolution submission and account for them together.
- Let an accepted burn edit use up to 3 ms of search time before the
  next animation frame. If that is insufficient, still display the
  updated list, with execution disabled until a fresh forecast is ready.
- Populate paused controls as soon as their module loads. Measure from
  trusted click capture to the first mutation that makes the intended
  action available. A timer installed after Apply missed synchronous
  work. Keep display timing and control readiness separate.
- Require both missed callbacks and elapsed time before reducing the
  number of queued draws. At 240 Hz, four missed callbacks alone fit
  in less than 17 ms. Resume overlap as soon as a wait is short.
- Finish a staged hidden cockpit or chase view before changing cameras.
  A catalogue arriving after Earth could exceed the Low upload allowance
  with the cockpit. Changing pose after staging invalidated the star order
  before the first submission. Reusing the coasting pose once respects
  the allowance and keeps startup bounded.
- Pair the complete transfer with the original flight, guidance, terrain
  and physics code as well as isolating the autopilot. A quicker search
  can coexist with a slower flight. Start the relative frame sum with
  the first signed displacement. Keep the common-ancestor checks and
  compensate all subsequent terms in the original order.

### December 19 · Whole game performance

- Keep ordinary play at the existing fixed rate. A driver can withhold
  animation callbacks even when browser tasks are running. Use one clock
  for both kinds of callback and cap interim updates at one second since
  the last frame. Indefinite service could spend fuel while the pilot
  cannot see the ship. Include a frozen-display regression.
- Record pilot feedback separately from completed graphics. A HUD change
  can be observed before the browser finishes drawing that state. Keep
  the original control route and a second run that waits on each draw.
  Neither instrument measures the instant a physical screen lights up.
- Yield after each successful capped hidden Earth upload. Waiting a
  fixed 16 ms even with work ready cost roughly half the Low opening
  time. Keep the single decoder and the existing cap on each slice.
- Keep the Survey and Observatory catalogues authoritative. A fixed
  station's optical input can survive closing the panel, within one flight.
  All route checks and graphics teardown still run on every visit.
- Only discard multisample attachments once their resolved colour exists.
  Use explicit gradients before divergent texture reads. Do not lower
  resolution or cut content for a faster benchmark.

## 19 December 2026 · Orbital light

- Estimate glare and sky exposure from the current view and physical
  source directions. Let the ship and foreground bodies occlude
  the light. Use the largest single occultation for a stellar disc.
  The meter approximates bright terrain with 35 sight lines and
  estimates daylight in the local air column. These are photographic
  effects. They have no bearing on dynamics or instrument readings.
- Preserve the requested pixel grid. Prefer RGBA16F and only use
  R11G11B10F when the device supports it and the existing memory
  allowance then buys more MSAA samples. Keep source alpha for
  blending and resolve to an opaque image. Measure both settings.
- A small Earth seen from another world can sample the exact lower
  mip levels of the compact maps. This avoids a second upload after
  a scene handover. Never replace a ready sharper set just to zoom out.
  Filter in the worker and return only the requested levels. When
  a pilot zooms in from the Moon, keep showing the current Earth
  during transfer. Wait for the sharper set before exposing the PNG.
  On a paused view the same upload cap applies to each transfer even
  when the visible frame can be reused.
- Keep the local stellar catalogue authoritative. Verified bright
  points fill spare slots in Sol after launch. They have no survey,
  targeting or navigation identity. A failed request leaves the local
  field playable.
- Keep the minimum visibility size of a distant world in screen
  pixels. At a wide field of view, projecting the aid on the physical
  tangent plane stretched it into a wedge near the edge. Return to
  the physical projection as the real angular size becomes visible.
- Choose real circular initial states for the new Sandbox views. Start
  Jupiter 12,000 seconds later to light the model storm. Save the ship
  and epoch normally. A camera edit belongs to the current photograph
  and never changes the pilot's pose or the saved flight.

### December 20 · Long orbits and the public host

Keep the sky that the pilot sees. Nearby selections can reuse the generation
plan for five minutes between requests, then let its cell groups and the
catalogue lookup tables go. A long orbit rarely needs another plan because
the flight resamples only after travelling 0.05 light years. The catalogue
remains available offline. A repeated station view verifies the
compressed HYG input before reusing the optical sample. It still checks
the route, rays and colour data independently. Retire that separate sample
after five minutes with the Observatory closed so a single visit cannot
keep thousands of unused stars alive for the whole flight.

Keep the authenticated 146,332-byte gzip image for the Voyage. Release
the decoded table on the same idle deadline. When a pilot needs the
catalogue again the first read pays for decoding it, and concurrent
readers share that work. Only a possible observed dwarf needs its
original component and spectrum evidence for synchronous formation.
Use the same predicate when issuing a star and checking it for travel.
Keep generated stars and observation-only stars on the existing identity
check. A copied star still grants no authority.

Treat the Observatory dialog and its renderer as one visit. On close,
disconnect its buttons, clear the last instrument and remove the dialog
contents. A pending renderer must finish initialization before losing its
context. Once released, the old owner refuses a new renderer request.

Use the existing capped row transfers behind a paused compact Earth as
well as a distant one. Redrawing an unchanged globe for every upload kept
two sets of maps live longer. A camera change, resize or pending visual
update still requests a normal draw. The first submitted full globe
releases the old maps and meshes.

The Node host in `tools/cloud/server.ts` serves the Railway build. Match
the preview policy on all paths, including worker revalidation. Deliver the
two entry points from the same index and return a missing file error for
an absent asset. Check that a worker can update the page's shared memory
and that the game's module workers are isolated on the deployed revision.

Keep Vite's fingerprinted worker scripts in the browser cache with
`private, max-age=31536000, immutable`. A new worker build gets a new
URL when its bytes change. Railway's edge can produce a 304 with only
cache metadata. The private directive routes conditional worker requests
to the host, which supplies the isolation policy as well. Limit the rule
to successful responses and 304s. A stale tab may request a worker
removed in the current release and restored by a rollback. Never pin
that missing result in a player's browser. Leave other bundles on the CDN.

## 2026-12-20 · Pilot accounts and the game address

- The owner chose the existing always-on Railway service, Cloudflare DNS
  and optional Clerk sign-in with email, Google and GitHub. Keep the
  original Railway address working. Local browser storage is scoped to an
  origin, so redirecting the old address would strand earlier flights.
- Keep the original guest database. Partition local account archives by Clerk
  issuer and user. Enabling cloud saves is an explicit choice. Entering the
  sign-in flow ends the current game and requires confirmation in flight.
  For an existing account, open the Clerk profile in a separate tab so
  players can manage it with the flight paused.
  Only manual saves and player-approved imports enter the upload queue.
- Use the existing archive codec and revalidate every import in a disposable
  world. Save the slot and its upload marker atomically. Device revisions
  remain local. The server compares opaque parent IDs to prevent a stale
  device replacing a newer flight.
- Use the same Node origin for the API. Railway PostgreSQL stores ordered
  version metadata. The private bucket holds gzip-compressed files. Retain
  three versions per mode and reserve object identifiers for cleanup before
  attempting a write. See [the runbook](ops/PLAYER-ACCOUNTS.md).
- The owner approved separate test storage in the existing project's
  `Dev` environment and production storage on Railway. Bind each service
  to its own resources with Railway references. A pre-deploy check uses
  a synthetic owner to write, read and remove a flight before activation.
  Keep guest recovery independent of storage availability. A guest-only
  switch allows verification and rollback without removing Clerk credentials.
- Run the inventory-checking Node server for both documents and API routes.
  Preserve the private worker caching rule from the static Railway host,
  including isolation headers on 304. Keep the device test free of Clerk.
- Check a save's declared length before accepting it and enforce both
  the declaration and the archive cap as bytes arrive. Stream the bytes
  through SHA-256 and gzip. Keep a small header sample and the compressed
  payload. Publish only after the digest, length and envelope agree.
- Use the game's public introduction at `/` for Google's app home page.
  Link to `/privacy.html` there, in the game and on the account screen.
  The privacy page now links to the chosen support inbox. The introduction
  uses original flight captures and works without loading Clerk or the
  game. A local preference can highlight **Continue playing**. The game
  still checks the session before accessing cloud data.
- Use `/play` for direct flight startup. Preserve the original Railway
  root and the existing graphics, sound and device-test links. Expose
  **Account** in the dashboard and **Flights → Account & saves** on
  compact displays. Keep signed-out play available.
- Use the same two-minute limit for a server response and a browser
  transfer. Close a pending response at its deadline to release capacity.
  Keep signing-key outages on the normal sync retry path. A pilot can
  sign out of the displayed account even if this device last synced
  another pilot. In-flight sign-out also checks the active archive owner.
- Keep sign-in first on the public introduction and repeat the choice
  after the gameplay views. Both groups switch to **Continue playing**
  for a selected pilot. The guest-only deployment shows **Play now**.
  Load the in-game planner, return, atlas and Observatory captures lazily.
- Route registration to a short briefing and hand the tutorial choice
  to the existing Earth-orbit lesson. The pilot still controls scanning,
  plotting, approving burns and saving. Keep dismissal and completion
  local to the browser and pilot. Never infer account age from an empty
  save list or start a burn from a tutorial action.
- Give first-time guests the same short flight briefing when they choose
  play. Skip the account screen. Let guest entry and flight share a
  document so the choice works with storage blocked. If the browser
  supports database enumeration, check for the guest archive by name
  without creating an empty one or reading a save.

### December 20 · Dependency checks

Use Socket's GitHub Project Report and Pull Request Alerts. After three
fresh CI runners failed to start the firewall launcher, the owner chose
direct installs for this project. Keep the pinned Node and pnpm versions,
the frozen lockfile and the same checkout permissions in each browser job.
Each job reports its own failures. The required `verify` result covers
all five groups.

## 2026-12-20 · A surface checkpoint is a physical state

Keep the inertial ship as the source of truth. A v4 surface checkpoint
adds a body-fixed site to check on restore. Load the terrain and verify
the actual pads on the candidate before replacing a playable flight.
Keep contact and orbit as mutually exclusive owners of each accepted tick.
Practice may set an initial position only in a fresh Sandbox. Airless
descent, rate hold and orbital ascent are pilot choices. The game charges
propellant and time for them. Faster pacing repeats short steps.

For the accounts release the Railway deployment manifest omitted the
tracked pre-deploy command and health check. Mirror these settings on the
service and verify the private save check in the actual deployment log.
Keep the branch CI gate in place. When Railway skips a revision, confirm
the checks before explicitly deploying an exact reviewed commit.

## 2026-12-21 · A walker shares the ship's flight

Keep the landed ship in the same simulation during fieldwork. Store
body-fixed boot coordinates, heading and distance, with an independent
sample log that survives reboarding, launch and travel. Restore against
the same deterministic terrain before replacing the live flight. The
radio boundary is an explicit gameplay assist. A guided turn changes
the pilot's heading only. The pilot walks the route and boards in reach.

## 21 December 2026 · Ports and ship equipment

The first five orbital stations belong to Sol. Their two-body
trajectories share the starting orbits and keep their own epochs.
A quoted transfer can cover a long approach and skips the coast.
The last kilometre runs through the ordinary pilot, with optional
alignment, braking and approach. The docking ring accepts a slow,
centred ship and owns the constrained motion while attached.
Keep station visits and equipment in the save envelope outside the
existing survey ledger. The two optional payloads compete for one
bay and preserve stock mass and flight dynamics.

A swept safety volume protects the arrays during normal flight and
close approaches at 1×. It redirects the ship and reports the contact.
Docking collisions do not inflict hull damage. Navigation lights and a
faint local fill keep the port visible in eclipse. The safety response,
free ship service, compressed two-burn transfer and optional alignment
are gameplay assists. They do not change the survey upgrade ledger.

## 21 December 2026 · Missions belong to a flight

Use the same simulation events as ordinary play. A filed report records
measurements that the player can revisit. Its mission type and world
identify the credit. Derive rank and bonuses from these credits. Boarding,
switching screens, renaming a discovery, restoring a save and repeating
a scan must never pay again. Keep the normal discovery economy separate.
The board resolves the pilot’s names against this voyage and its seed.
A route selects a destination and leaves jump approval with the pilot.

A station's departure spring gives a small outward speed. Changing orbit
immediately can point the main burn back through the arrays. Stop
guidance on actual fender contact and offer a separate jet manoeuvre.
Keep its fuel charge and the station-relative speed visible.

Offer early lunar fieldwork. If even a full tank, the highest engine
level and favourable rotation fall short of orbital speed, defer the
campaign's round-trip assignments until a jump drive is available.
Sandbox has a separate in-space refuelling option. The pilot still chooses
a landing site, manages the return fuel and can explore without a job.

Start a new Earth practice approach with 16,000 kg. The previous half
tank could run dry below 120 km after using Settle. Keep some throttle
margin for the landing, preserve all stored fuel balances and require
the player to fly the ascent. Crossing into space allows a jump, while
the assignment still needs an orbit with its low point clear of Earth.

## 21 December 2026 · Choosing a flight from the homepage

A mode card starts a new flight. A pilot with a named save can load it
from Flights. Keep the selected account and every existing revision
until the pilot explicitly saves or restores. Selecting a mode should
cost no API call on the homepage. Use the same Play entry as the rest
of the game. Onboarding offers the live Earth lesson as an explicit
choice for pilots who picked a different mode.

Show the game through actual flight captures and keep the account note
beside the closing launch actions. The guest and account introductions
share their layout. The Unknown briefing shows its own first orbit.

Keep a 44 px sound target even where the visible pill is smaller.
Give the cockpit instruments their own space in landscape. Compact
temperature and shield readings share a line only when a quiet vacuum
reading fits. Preserve the rates view, full warnings and entry data.

Keep one app identity per origin. Both the public page and the flight
document share the Earth preview and installation metadata. Always
open an installed game at `/play` so normal pilot and briefing rules
apply. Installing the icon leaves updates, saves and network access
unchanged. The game still needs a connection.

## 2026-12-21 · Share locations independently of saves

Use the seed and canonical body ID to recreate a place in a fresh
Sandbox. Publish the current ground coordinates only when the landing
map finds a clear site. Do not encode speed, progress, identity or ship
configuration. An Observatory link selects an instrument over a normal
flight. Start from the origin on copy so a device test, fragment or
account parameter cannot leak into the recipient's URL.

An assisted Unknown home can differ from the ordinary disk at that star.
Use its existing body ID and the first recorded primary to recognise the
layout. Check the home against the same bounded seed search used in
Unknown. Keep Sol as the Sandbox home and preserve save version 7.

## 2026-12-21 · Error reporting and public support

The owner chose a direct support link on the privacy page and optional
Sentry reporting on Railway. Keep the browser SDK in a separate script.
Send server error envelopes over HTTPS with Node's built-in `fetch`.
Reject redirects, cancel the response body and set a two-second
deadline so a reporting outage cannot stall server shutdown.
Explicitly select the two browser error handlers and construct new
events from known fields. Scrubbing free text after collecting it
would put account details and flight journals at risk. Retain only
the code positions needed to locate a fault in a known release.

The privacy policy explains what the game sends and what providers can
observe during a network connection. Keep the contact link off the
homepage. Review retention periods when service plans or backup
schedules change.

## 2026-12-21 · Recenter within the selected view

Use the existing immediate camera reset for the flight button and
double-click. Give it a remappable `0` shortcut, familiar from Photograph
and Observatory. This keeps the chase or cockpit view, clears the
temporary bearing from Frame target and leaves the flight target intact.
Keep the sliders on Settings and reserve the horizon for the game brand.

## 2026-12-21 · Keeping fuel for a jump

Warn once a pilot has a drive and a plan could leave less than the
500 kg needed for a basic jump. Show the fitted price when upgrades,
rank or a relay reduce it. Use the ship's current mass and exhaust speed
to compare the entire burn plan or the Autopilot quote including margins
against that reserve. Pilots can still spend it, for example on approach
to a station in Sol.

## 2026-12-21 · Joining and returning to flight

Send **Get started** straight to registration. Give existing pilots a
separate **Sign in** link. Keep both forms on the game origin and pass
the typed email directly to Clerk when the pilot switches forms. Leave
verification, social callbacks and completed sessions to Clerk.

For a new account, explain cloud saves beside the tutorial and independent
flight choices. For a returning pilot, explain them beside **Continue to
flight**. Only a verified launch selects the account. The guest option
remains available throughout.

## 2026-12-21 · Sound choices and saved preferences

The speaker and Settings share one sound choice. Adjusting Volume alone
never starts a device. At zero volume, explain how to get sound back.
Keep the speech subtitle preference for saved profiles and assistive
controls. Its label explains that it applies when dialogue is available.

Save in Flights opens the usual flight menu at the berth. The pilot
chooses when to save and sees the existing local or cloud confirmation.

## 2026-12-21 · Recovery after losing a ship

An impact or thermal loss ends the flight. Report the cause and committed
hull reading together. **Try again** repeats the launch with a fresh ship.
**Load save** checks the selected revision before replacing the view.
Keep the launch choice in memory so a retry never needs to write a save.

The Moon button opens a quote. The pilot still chooses whether to engage.
An accepted request for faster time releases a pointing hold and explains
the change. A refused request leaves the attitude controller alone.

## 2026-12-21 · Continuing a flight and recovering an interruption

A seed, simulation time and per-mode revision cannot tell pilots which
flight they saved most recently. Keep a wall-clock date beside each
device save, tied to its digest. Keep the archive and exported files
compatible with existing clients. Give new cloud entries an optional
location and survey count so the launch screen can describe a flight
without downloading it. Omit discovery names from the index.

Give each pilot one local recovery slot. Keep it separate from all three
manual saves, transfer backups, preserved originals and cloud requests.
Use the same physical safety checks as a manual save. Ask before opening
an autosave or importing a cloud flight. Arm a reload warning for changed
flight progress and remove it on manual save or when the view retires.
If a mode, briefing or shared location bypasses the recovery choice,
keep an unseen copy until the player makes a manual save. A cold retry
keeps the requested launch. A shared flight gains the usual recovery
and navigation protection as the pilot makes progress.

Keep a guest flight's recorded save time when copying it to a pilot's
device slot. An import does not establish a cloud revision. When several
local saves compete and any date is missing, let the pilot choose.

## 2026-12-22 · Starting over after a loss

Keep the last restorable flight available on the crash card. The pilot
can try the launch again before the card finishes reading their saves.
Check the recovery slot at the point of leaving the lost ship, and
release the previous flight's ownership even when the mode stays the
same. Only a deliberate recovery takes ownership of that checkpoint.

**Earth Return** is a Sol manoeuvre. Show it where Sol is the current
system. A confirmed **Start fresh** exits a shared location and skips
resume once so the return planner gets its initial launch history.

## 2026-12-22 · Repeat visits

Keep public images for a day and unversioned scripts, styles and flight
models for an hour. Only successful responses from the release inventory
qualify. Preserve the longer immutable lifetime for versioned bundles,
private worker caching and conditional checks for observation tables.
Documents, account data, health checks and failed requests stay uncached.

## 2026-12-22 · Parallel browser checks

Run the three TypeScript checks once in the full build. Each browser job
can build the same Vite bundle immediately without waiting for an artifact
transfer. Split Chromium, Chrome and WebKit by Playwright file groups so
new specs join automatically. Keep HTTP in one job and WebKit at one
worker per runner. Give failure artifacts distinct browser and shard names.

Keep the fast in-memory save tests and repeat the save and archive suites
in a disposable local PostgreSQL cluster. The test bucket stays in memory.
No deployed database, bucket or account credentials enter Checks.

## 2026-12-24 · Search and the first orbit

Send search visitors to the introduction. Keep `/play` accessible to
crawlers so they can read the game document's static `noindex`. Omit the
game from the sitemap. Share links and installed launches still go
straight to the game. Index removal depends on a fresh crawl.

Give a new guest who opens the game directly the same choice as one
who arrives from the homepage. A returning pilot keeps the usual save
lookup. The lesson uses the real editor and engine. Its shortcuts fill
individual draft values without committing or arming anything. A pilot
who executes the verified burn directly has made the same flight as a
pilot who also opened the review. Credit the resulting change in orbit.
Use altitude above Earth throughout the lesson so the opening, preview
and measured result share a reference point.

Treat a skipped briefing and an explicit choice of Sol as separate
outcomes. Only a guest who chose a flight may retry that choice after a
failed launch. Keep it on the current history entry for one reload so
Restart works with storage blocked and a shared link stays independent.

## 2026-12-26 · First flight across restarts and pilot changes

Use the current history entry to recognise a restart within the same
flight. A guest who started from a mode link can leave Earth Return
without going through the first-flight briefing. Keep the usual save
lookup and recovery choices on reload.

Browsers differ on whether replacing `/play` with the same URL retains
history state. Reset the pilot's flight flag when switching to guest.
The guest's own archive and lesson preference determine what opens.
No save format changes.

## 2026-12-26 · Code retired after the source audit

The audit read every source and test file at `7b29d3fb`. These private
trials had no caller in the game and their owning threads had moved on.

- The lunar contact delivery and surface session served a private paced
  expedition from December 14. The shipped landings replaced it.
- The chunked archive was a private memory trial in its own database.
  It never held a player's save.
- Temporal anti-aliasing was never connected. The December 19 graphics
  review warned of ghosting on stars, the plume and cockpit text. Flight
  uses MSAA or the edge filter.
- Railway is the only host. The Vercel and Caddy files are gone.
- The G007 launch path in `ops/gpu_pilot.py` was sealed after one run.
  Later GPU jobs ran from controller copies beside the private ledger.
  The shared accounting and cleanup helpers stay.

Keep the private weather pass. The owner wants it, though it is not
drawn in flight yet. The night terrain overlay is now in the game.

## 2026-12-26 · Night view

The owner asked for the night terrain overlay in flight. **Night view**
in the surface flight panel turns it on over dark ground below 2 km.
It is off on every new flight and is not saved.

- The panel offers it once the Sun is within about 2° of the horizon
  or lower. Closing the panel, a walk, a crash and photographs all hide
  the overlay. A pause or another menu leaves the view as the pilot set it.
- Rings centre on the point below the ship at 5, 25 or 100 metres. The
  button shows the current spacing. A spoke points north.
- It shares the terrain's landing light shader, so the measured ground
  and the terrain use the same rings. Relief comes from the drawn
  surface. It does not judge a site. **Slope** and **Check site** do.
- The December 13 prototype also recoloured the hull and marked the pads.
  The shipped landing gear and work lights now show both, so those parts
  are retired.

## 2026-12-26 · Automatic flight saves

The owner requested automatic browser and account saves, with the option
to bring all existing guest flights into an account. This supersedes the
manual save action and separate recovery-only policy.

- Keep one current flight per mode, using the established verified archive.
  Updating a signed-in flight also queues its upload in the same transaction.
  A network failure leaves a playable local copy. A new pilot or a switch
  to guest never inherits another pilot’s pending work.
- Store only restorable states. Preserve the last good flight while
  a manoeuvre is unfinished. A tab exit can leave a recovery record for
  the next launch to validate and commit. Link it to the revision observed
  by the closing flight. Preserve older formats.
- Resume the latest unambiguous flight on ordinary entry. A conflict or
  an unknown ordering calls for player choice. A shared view can be
  explored without changing progress. Once the pilot flies it, autosave
  takes over. Starting again retains one previous local version.
- Offer **Transfer browser flights** at signup and in account settings.
  Keep it opt-in for shared browsers. Retain guest originals, validate the
  files and ask before replacing different account progress. File export
  and import remain available for backups and the older Railway address.
- Keep the newest guest flight current when copying its older versions.
  Insert backups behind the current cloud flight against the exact
  reviewed history. A retry after a lost response or newer play must
  never roll back the pilot to an earlier guest flight.
- Preserve the device save date separately from the upload time. A
  delayed upload or partial transfer retry must keep the same order
  across modes on a fresh device. Leave undated backups undated.

## 2026-12-27 · Interrupted flights and transfer safety

- Use a device-local write ID to recognise a closing page's own in-flight
  autosave. A revision alone cannot distinguish another tab's edit. Keep
  that ID out of portable files and cloud records. A refresh may update
  its own interruption copy without claiming a different tab's copy.
- Before adopting a flight, check that its original system can open it.
  Derive the burn budget from the ship, the walk origin from its actual
  position and the landing footprint from its actual contact terrain.
  The account page can test a stationary pose without starting the
  renderer or downloading the live dynamics engine.
- Keep an older playable backup if the current flight fails its start
  check or needs terrain that cannot load offline. Once the archive
  and its world have been verified, save its exact JSON separately in
  the same transaction as the new flight. The pilot can import it again
  after reconnecting. A failed preservation leaves both earlier slots
  alone. Apply the same check when replacing the device slot from a
  file, a cloud version or a guest transfer. Verify incoming flights
  before changing either slot. Keep preserved files out of bulk uploads.
- Treat a rejected location as a preview until the pilot actually flies.
  Pausing or waiting at the fallback must not change the next resume.

## 2026-12-27 · Exploration and Sandbox

Earth and The Great Unknown share the Exploration mode. Earth keeps
the introductory lesson and lunar survey. The distant start keeps its
generated home and jump-drive objective. Sandbox keeps its unlocks,
orbit selector, practice sites and free service.

The start determines which flight the pilot is playing. Renaming the
existing slots preserves independent discoveries, mission history, guest
copies and cloud versions without rewriting records. Show the origin
alongside Exploration when loading, transferring or replacing a save.

## 2026-12-27 · Flight memory and Firefox verification

- Overwrite the visible Earth runs before trimming the list. Keep
  each mesh's original index and each surviving draw range. Keep
  station samples private to the simulation or presentation that
  requested them. Preserve the original orbital solver.
- Accumulate starlight in bands of 32 rows. A star crossing a boundary
  uses its whole footprint for normalisation, in catalogue order.
  Release the temporary arrays when the texture is ready. Avoid
  keeping a second image or a cache between visits.
- In Firefox, preserve touch and the chosen screen size while allowing
  held mouse input. Use the Chromium protocol only in Chromium engines.
  Compare adjacent edges at the same coordinate precision and require
  the layout check to detect an intentional overlap.
- Keep scored flights independent of profilers and manual garbage
  collection. Keep all ten one-minute minima, including outliers, and
  use the original thresholds for both growth and slope.

## 2026-12-27 · Flight recovery and viable survey routes

- Preserve the latest approach for pilots who want to fly it. Also keep
  the last clear position locally, using the unpowered trajectory, terrain
  envelope and atmosphere. If the first available save is already on an
  approach, keep that earliest position until the pilot reaches safety.
  When another body could change the coast before the return, keep the
  checkpoint and describe the current flight by location. Only show an
  approach warning when the predicted path reaches a hazard.
- Keep the pre-retry flight across consecutive attempts. Preserve a retry
  that gained progress separately. Offer the latest such retry directly
  and retain older ones in Preserved copies. A practice landing alone
  should not displace either flight. An explicit new flight or ordinary
  replacement starts a new backup sequence. The earlier position follows
  its exact local backup when that backup is restored.
- A damaged older backup should not stop a healthy flight from saving
  its first retry. Set the damaged original aside for export, preserving
  its exact bytes. Abort the whole write if that cannot be done safely.
- Save progress without an unaffordable draft. The whole plan stays
  editable in Orbit and the existing flight checks still govern execution.
  Show a predicted hazard before routine mission instructions.
- Preserve the pilot's first purchase choice in The Great Unknown. Before
  a second discovery, offer full credit for a blocking level-one engine
  or shield in a confirmed exchange for the first drive. No repeat payout.
- Set the orbital dust limit to the greater of 500 km and 100 km above
  the atmosphere, rounding up to a whole kilometre for the display.
  Check scanner reach separately when offering a mission.

## 2026-12-27 · First flight and returning pilots

- Distinguish a request for a particular start from ordinary Continue.
  On an occupied slot, put Continue first and explain the first autosave
  before a restart. Retain the question in this tab across a reload.
  A copied link never carries consent to overwrite a save. Pin the
  revision the pilot reviewed, including an empty slot.
- Preserve an older backup with earned progress when another restart,
  file import or cloud restore takes its place. Keep these copies local,
  labelled with their original location, progress and date when known.
  Keep the active flight, previous save and recovery copy distinct.
  Never silently delete an earned copy to make room.
- After a paid jump, queue recovery as soon as the arrival is active.
  A tab reopening the arrival must still own the copy before adopting
  it. A slow graphics request can fall back to WebGL2. Retrying startup
  runs the normal checks again.
- Let the lesson recognise the current survey, sample and saved plan.
  A matching unarmed burn is an invitation to review. Reopening the
  chart checks the time and forecast again. A successful tutorial burn
  counts even if the pilot leaves before comparing the result.
- Keep the orbit plot at true scale. Use a separate altitude scale to
  show the predicted difference and the actual result. Keep the ship
  visible between the controls. In a paused landing, keep the same pad
  gap, vertical speed and drift the pilot was using to fly.
- Remember an explicit choice to fly silently on this browser. Enabling
  sound still requires a gesture. A flight should remain usable when
  the preference cannot be read or written.
- Hand control back during the action that returns the pilot to flight.
  Waiting for another frame with the modal open can swallow the next
  command. Keep the panel open when the ship refuses a request.

## Gameplay repairs · 28 December 2026 UTC

- A bound orbit is enough to finish the Earth survey. When the orbit is
  safe, prefer keeping two basic jumps and some manoeuvring fuel over
  spending the entire tank to lower the far side. Keep deliberate one-way
  flights possible with an estimate and consent. Corrections vary. A
  long interplanetary flight may still miss capture.
- Offer help to a pilot whose saved ship can no longer reach a station.
  Recheck the actual transfer and charge time. A station tug can get a
  stranded ship to staging. The pilot still flies the approach. Launching
  from Stormwatch to high orbit is a separate paid service.
- Show the full cost of a transfer in the same scrolling area as the
  fuel decision. A folded list on a phone must be discoverable. Never
  hide correction and steering rows in a second scroll area on a laptop.
- Long transfer coasts may repeat existing physics steps with explicit
  consent. Slow automatically before a burn or encounter. Preserve the
  warp limit when cancelling this extra speed.
- Protect the result of an earned survey or sample while a manual burn
  counts down. Reopen disarmed. Keep the last usable checkpoint when
  a new snapshot would represent an unsafe flight. A reward receipt
  alone cannot establish that the change has been saved.
- A lesson burn counts once after a verified change of orbit. Recheck
  the actual node and forecast after a delay, edit or unfired abort.
  Actual thrust changes the starting orbit for a retry.
- The latest interrupted edit can have an earlier calendar date than
  its verified parent after a clock correction. Use the proven lineage
  and ask about unrelated versions. Show seconds and the distant seed
  where available. A request for a particular flight survives refresh
  until saved or superseded. An exit attempt alone cannot prove a write.
- Budget extra corrections on long interplanetary routes when leaving
  a deep gravity well. The allowance in [the flight contract](INTERFACES.md)
  is empirical. Show risk when the higher correction would cost a fare
  or prevent capture.
- Distinguish an attitude command, manual steering and cutting thrust.
  A heading button must not cancel a powered landing. When taking over
  from Rate or local Approach, use the upright hover throttle at the
  current mass. Keeping the last braking command could send the ship
  back up. Carrying a momentary coast into Manual could drop it onto
  the surface. Level can steady the ship at the pilot's trim. Point
  the pilot to Rate if a fast descent still needs braking. On a fast
  local approach the last 40 m can be too late. Warn at the upright
  stopping distance after allowing ten seconds for the pilot to act.
  Account for the additional fall under reduced or tilted thrust. Flag
  an immediate takeover inside that range. Reserve 2.25
  seconds of travel in the local Approach speed profile itself.
  Warning alone left too little time to brake after taking control
  above Mars. Tilt, reaction time and terrain still matter.
- Reassess the capture reserve with the fuel actually left at the planet.
  Corrections can be cheaper than the departure estimate. Reopening a
  flight must not be the way to keep a jump fare. Avoid a high point
  estimate when different corrections could change the fuel choice.
- Show that autosave has paused before a survey. Warn of losing earned
  rewards only when the checkpoint actually lacks them. The flight
  writer knows that even after the collection message has faded.
- Extend the first drive exchange to both Exploration starts. A pilot
  who surveyed Venus first and bought Main engine 1 had no affordable
  transfer home and no way to earn the missing data in that orbit.
  Offer full credit toward the drive before a second discovery, only
  if a direct purchase is unaffordable. Keep both jumps and the local
  transfer to Meridian at their ordinary prices.
- Preserve a deliberate choice of an older save across refresh. An
  interrupted recovery awaiting verification must be offered again.
  Only a verified write permits the new flight to take its place. Keep
  an untouched shared location independent of the saved flights.
- Distinguish the change in range to a distant station from motion
  along the docking axis. On the other side of a station, moving in
  the direction of its outward normal brings the ship closer.
- Rehearse the full arrival with a refilled ship before recommending
  a refill for a failed capture. A first correction can be affordable
  while the rest of the approach fails. Restoring fuel changes the mass
  and the available time to turn. Keep the real request refused until
  the pilot requests and accepts a new estimate.
- Check a proposed landing assist before releasing the current one.
  Refusing To orbit during hover must not turn off the engines. An open
  landing panel also needs the early impact forecast, including in
  vacuum when the first useful manoeuvre may be well above 5 km.
- Base the reduced Earth Return render size on sustained delays. Count
  actual redraws when a pilot opens Flights right away. Credit prompt
  overlapping frames so isolated stalls on a smooth display cannot force
  low resolution for a whole descent. The presentation decision never
  changes a burn, a simulation tick or the saved quality selection.
- Apply the full-tank check to a priced capture after resuming a solar
  coast. A long braking burn at high speed can exceed the simple estimate.
  If a trial burn cannot capture even with the onward reserve available,
  flag a possible flyby. Keep the offered flight and the pilot's choice.
- Compare both ways of reaching a circular orbit before recommending
  Change altitude for dust. If neither fits the station and jump budget,
  check a single low pass. The eccentricity alone cannot tell the pilot
  which manoeuvre is affordable.
- Reserve space for Abort whenever manual guidance is visible. The pilot
  can fly a custom plan with the lesson open, unanswered or dismissed.
  Hide tips keeps guidance armed. Check both actions against the actual
  instrument face and confirm which control receives a tap.
- Position guidance against the cockpit instruments even when there
  is no lesson to display. Move the time controls on rotation without
  waiting for the next flight reading. A coast still needs a countdown
  and a way to stop. A burn needs all four live readings.
- Separate the ship's current Δv from the usable estimate after margins.
  Docking for fuel changes the departure orbit. Warn when leaving the
  current orbit for a station may put a moon beyond a full tank. At
  Jupiter the cost of escape alone cannot decide whether to suggest a
  lift for Callisto or Ganymede. Check the orbit and nearby moons.
- A direct Approach from orbit gets the same initial fuel check as
  Descend and hover, with a best-case climb. Estimate it before taking
  over the pilot's controls. A later check can still stop the descent.
  Keep the reason in the landing panel when the flight log is hidden.
- Check for a station crossing during the departure burn. A pilot can
  be opening away from the collar and still turn back into it before
  cutoff. Keep the hard stop for clear conflicts and leave borderline
  cases as cautions. Offer Move clear before retrying.
- Slow a pilot's coast to 1× for the orbital Approach estimate. The
  ship keeps its heading hold, trim and any armed plan until an
  affordable descent takes over. A slow estimate may need a fresh
  ignition time. Keep the later braking check for that path.
- Distinguish a planned coast from a loss of braking while paused.
  Rate and Approach must still have enough thrust, fuel and upright
  authority. A hazard at the ship takes priority over a message about
  an unavailable command. Distant terrain need not hide that message.
- Put the short phone's Auto menu in the space occupied by the direct
  controls. Protect the change of target under a repeated tap while
  keeping Cut, keyboard commands and distinct touches available.
- At low hover, show how to touch down beside the landing gauges.
  On rough ground guide the pilot sideways first. Keep the flight's
  longer objective available below the controls for the current step.
- A pilot can cancel Approach while it is still checking fuel. Keep X
  and the steering tray's Cut effective before the computer takes
  control. Confirm the cancellation beside the gauges and distinguish
  retained paused trim from an engine cut.
- Judge landing advice over the space the gear can occupy as the ship
  tilts onto a slope. A safe reading at the centre can be misleading.
  Keep control with the pilot and use actual contact for the outcome.
  Raise a low clearance warning on sideways approaches because climbing
  away from the centre of a planet cannot guarantee clearing a hillside.
- Give a fuel warning early enough to change the flight. A perfect
  last-second stop understates the fuel needed to slow down, hold a
  hover and settle. Offer Auto → Approach only while a controlled
  recovery appears affordable. Keep the decision with the pilot.
- Keep low fuel and the next safe action together above the landing
  controls. The note below them can be out of view. On short phones
  leave room for Settle in the same row before and after selecting
  Rate. A second tap on Rate must not command a descent.
- A jump can outlast the first attempt to open recovery storage.
  Prepare it again before showing a paid arrival. A new connection
  cannot take ownership of a different flight's recovery copy.
  A cloud retry in progress is also insufficient evidence that a
  saved flight has synced. Keep the offline notice until the save
  service responds and the checking notice through any upload.
- A landing can cost the return trip. Let a pilot without the fuel
  to leave finish an eligible survey from the ground. Preserve the
  actual climb requirements and the limits on surface service.
- On short phones separate the landing instruments from the scrolling
  controls when there is room for one full row. Show the selected speed
  and axis beside the slider. A pilot adjusting Vertical must be able
  to see when to stop climbing.
- Keep a fuel warning through gear deployment. Distinguish the tilt
  during a powered turn from unsafe tilt at touchdown. Keep the same
  contact limits. A last-second command to settle through fast drift
  can lose the ship even when it has enough fuel left.
- Preserve the fuel warning over rough ground. Allow time to leave
  Approach and choose Settle from an 8 m hover. Keep the choice of
  a safe direction with the pilot.
- Before suggesting saved flights, check purchases a landed pilot
  can already afford, including trade-ins and both jump fares. A
  return to Sol comes out at Earth. Keep any unfinished mission
  at another world active.
- Keep a local Two bearings assignment on its moon when the ship has
  a jump drive. The pilot needs a sideways component for the second
  reading. Offer an editable turn on a suitable rising coast and check
  the orbit before suggesting time warp. Keep the first reading through
  a return to the ground or an interruption.
- Include 3.25 seconds of thrust for a paid climb to allow for Cut and
  the display update. Check the cost with the engine left after any
  proposed equipment trade. A later Cut can still spend the fare.
- Give an active To orbit climb priority over pre-launch cost estimates.
  An ascent already under way can have less fuel than a new start needs.
- Keep the next action in the impact warning after the first survey
  reading. Give the pilot time to open the landing controls after
  missing a turn. Do not light the engine on the pilot's behalf.
- In low Rate flight on rough ground, allow time for a sideways move
  and a stop. Keep the pilot's choice of direction. Moving downhill or
  toward rougher ground can still use more fuel than the estimate.
- Slow a missed survey turn on final descent. A vertical escape gets
  a warning and a choice to speed up again. Leave a deliberate
  departure with a clear periapsis under pilot control. Keep scan
  instructions to climb out of a valley off the deck during recovery.
- Allow drift to stop before recommending Settle when the pilot has
  the usual 15 seconds of hover to spare. Keep the low fuel warning
  through a slow crossing onto rough ground, even after selecting
  Settle. A late pilot can still brake and descend together.
- Allow four seconds to stop a slow Settle over known uneven ground.
  Show the stop instruction half a metre earlier on descent. Keep
  the original hover and fuel thresholds. Extending them did not
  improve the matched flights in the independent replay.
  A pilot who already asked to hover can finish braking below 3.5 m
  if the estimated stop stays clear of the gear. Keep the warning
  about fuel active through that change. Use the same decision over
  uneven ground with a larger fuel reserve. Adding fuel must not turn
  a safe request to stop into an instruction to climb.
- Keep a slow powered sidestep going until the footprint clears.
  Telling a pilot to stop over the same hazard can trap them in a
  cycle of stops and starts. Name Zero rates even when the drift
  warning replaces the pilot line. The pilot still chooses a heading
  and when to stop. A narrow patch can pass before a late tap.
- Ignore internal triangle seams when computing pad contact normals.
  Retain the need for three supporting feet and a stable hold. A ship
  balanced on two pads does not get a landing, a save or a free push.
- Clear a refusal as soon as the next warp request succeeds. Keep other
  flight notices and the acknowledgement of a risky departure separate.
- Keep 44 px steering keys and the artificial horizon stationary on
  short phones. While those keys cover the side instruments, put
  periapsis, heat and remaining Δv in the gap below the sight. The
  ordinary flight strip already gives fuel, throttle and the target.
  Apply that layout while paused on taller phones too. The sound
  row and credits move the keys up, into the space the instruments
  would normally use. Keep the countdown and takeover notice above
  the disabled keys in both views, including the chase summary row.
- Tell returning guests that their saves stay in this browser
  beside Continue playing. A remembered pilot can have an expired
  session, so describe when cloud sync works without claiming that
  it has already happened.
- Keep a slow sideways move going across a slope until the
  footprint clears. Rate can lean about 26.6° on a small moon even
  at a 1 m/s target. Use the 5 m climb warning to decide when that
  turn is safe to suggest. Name the climb speed as well as the
  height to stop. Keep Launch independent.
- On a short phone, bring the Rate axes back after stopping on rough
  ground and Settle after stopping over a clear patch. If a stop was
  already visible when a fuel warning arrives, preserve it while the
  footprint stays clear and there is fuel for two taps and descent.
  Changing the command during a tap cost a landing on Mercury.
  [The comparison](tasks/ops/gameplay-repair/G188/HANDOFF.md) also
  records two narrow sites where the extra stop cost a landing.
- Start protecting a safe reward before the archive checks its first
  record. WebKit could discard an exit write queued behind that read.
  Protect older interruptions by the actual copy the pilot claimed.
  Only the verified archive write certifies the save.
- Keep the requested climb speed visible through small taps. A pilot
  who reads the panel after each + tap should not need to memorise the
  target. Switch to the stop instruction at +0.8 m/s or one metre before
  the 7 m stop, whichever comes first.
- An ordinary save can commit before the previous recovery copy is
  cleared. Finish that cleanup attempt before notifying other tabs or
  removing the pilot’s reward warning. Collect on the earlier receipt
  still needed to check the old copy and could lose the new sample on
  reload. Keep the check for anyone who acts while the warning is up.
  A failed delete leaves a valid ordinary save. Overlapping refreshes
  that encounter a full disk must follow the last confirmed identity.
- If the pilot changes warp while a survey is saving, finish retiring
  that survey's interruption before announcing success. Leave the
  warp edit pending. The same rule protects the identity of a
  newer interruption, including one written from a different tab.
- After an interrupted survey turn, ask for Zero rates when Drift
  exceeds 75 m/s. At almost 80 m/s both test flights accepted
  Approach, coasted, exceeded the controller limit and crashed.
  [Both landed intact](tasks/ops/gameplay-repair/G193/HANDOFF.md)
  with 5 m/s in reserve. Leave control with the pilot and keep the
  existing flight model and cutoff.
- Give the pilot a drift goal on the way to Approach. Drift can
  rise during the turn, and late interruptions can take minutes
  to recover. An early hold above 4.5 km needs a coast down, but
  a clear orbit can keep its speed for the next reading. Show
  which applies before asking for Cut.
- Use compact hints while the pilot is still deciding whether to
  join the lesson. Both Scan and Collect work at that point.
  Keep the reward, height, collection range and saving warning
  readable even if the pilot changes warp before the write finishes.
- Keep a rejected heading command visible briefly during a stable
  survey hold. Resume the forecast with the current action, including
  Scan if the second bearing has opened. Continue to put unsafe
  descents first. Show zero only when the engine delivers no thrust.
  [A hold on Enceladus](tasks/ops/gameplay-repair/EVIDENCE.md#waiting-for-the-second-bearing-in-rate)
  used fuel continuously at about 0.19% throttle.
- During a [climb under Rate control](tasks/ops/gameplay-repair/EVIDENCE.md#coasting-under-rate-control),
  gravity can slow the ship while the engine rests. Keep the drift
  goal or next survey action visible at 0%. Pressing Thrust would
  take control away from Rate.
- Show the next [survey action](tasks/ops/gameplay-repair/EVIDENCE.md#taking-the-second-reading-with-the-engine-off)
  alongside a long forecast. An engine failure still leaves a
  working scanner. Taking or filing the reading cannot remove the
  terrain under the orbit. Keep the manual warp check for that
  pass and derive it from the existing evidence on reload.
- Allow time to act on a [landing fuel warning](tasks/ops/gameplay-repair/EVIDENCE.md#choosing-approach-before-the-ship-climbs-out-of-range).
  At a fixed throttle the ship can start climbing as it burns
  propellant. The coasting rise after cutoff matters even if the
  pilot reacts immediately. Keep the 5 km Approach limit, the
  controller and the cost of thrust unchanged.

## Three-model pass · 31 December 2026 UTC

The [triage](tasks/ops/multi-model/TRIAGE.md) has every finding and reason.

- Protect a ship that the engine holds up. Under a landing assist, an
  Autopilot descent or climb, or a set throttle, a press on thrust takes
  over only after 100 ms. A climb above 5 km gives way at once. Cut
  never waits, from any device.
- Never advise a pilot to cut or disengage where the ship would fall.
  Name what flies and the way on instead. Execute and Engage advise
  Cut only in orbit or with half a minute of climb left above terrain
  and air, and withdraw it when that ends.
- Ignore a new press on a disabled jet. Browsers still report it. A
  finger that was already down stays live while the gear settles, so
  a pilot can climb away from a bounce.
- Return Pace to 1× as soon as the gear stops settling. A hand-flown
  ship never runs faster than the display says.
- Slow time warp once before bare ground, then honour a deliberate
  fall up to 100×. Thrust by hand can't confirm the warning.
- Count the landing, the air and the fuel aboard before offering a
  mission. Send a low tank to a station first. Assume a full tank
  only in Sandbox.
- Keep up to 25 m/s to turn the ship when a burn is planned, and at least
  5 m/s when it is armed. Say why a burn
  can't be flown before the pilot arms it.
- Put a time limit on a download that stops, not on one that is slow.
  A retry goes on from what arrived.
- Show **More ↓** on panels with more to read. It turns the page and
  never reaches the control under it.

## 2026-12-31 · Seven fixes from the player-experience review

- Let the homepage's Moon landing link skip the first-flight briefing. The owner
  accepted the exception. The landing explains itself in one line, and the way
  on to Earth offers the lesson.
- After a crash, make **Try again** gold only when the flight that ended has no
  save, checkpoint or recovery copy. Never recommend another flight.
- Say when a flight saves next in the ordinary colour, and keep amber for a
  real loss or an unknown cause. Name only an event that the save follows.
- Warn on the path to an escape, while the free tow can still reach the ship.
  With a moon of the same body as the target, wait until the path is well past
  it, so that a hand-flown transfer isn't interrupted. Once shown, keep it
  until the engine stops or turns against the path. Sandbox refuels anywhere
  and doesn't warn.
- While Autopilot flies a transfer, ignore the periapsis around any body but the
  destination. The next body bends the path before it becomes the primary.
- Never offer a later time for the first burn of the Moon course. It would spend
  most of the tank and miss the Moon.
- Rehearse a turn before arming the pilot's own burn. Refuse only what guidance
  itself would miss.
- Quote real minutes beside **Engage** as a range at the default coast speed.
  Seven minutes cover the extra corrections on nearly every trip between moons.
  Leave the row out when no honest estimate exists.
- Open shared locations directly when a post adds known campaign tags. Tags
  are discarded, so only the whole address and the location have a limit.
- Allow 250 kg of steering fuel in every check of the manual Moon course. Its
  orbit, engine and next burn still have to fit. Offer Autopilot instead only
  when it could quote the trip.
- Limit cloud save transfers by the memory they reserve. Charge uploads for the
  bytes that arrive, never for a declared size alone, and cap each player's share
  so that one player cannot hold up the rest.
- Close the **Mark** form on **Cut** or a new danger, because it covers the
  controls the pilot needs. Ignore taps and Enter for half a second afterwards.
