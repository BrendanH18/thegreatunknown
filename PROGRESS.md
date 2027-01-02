# Flight log

## 2026-12-13 · M0 in progress

- Verified pi5 aarch64, Boat CLI 1.0.151, private GitHub origin, write-capable
  project deploy key, Claude Code model and effort flags, and T3 providers.
- Stopped tgu-base after verifying Node 24.22.1 LTS, pnpm 10.34.5,
  Bun 1.3.14, Playwright 1.66.0, rustc 1.97.1 with wasm32, wasm-pack
  0.15.1, ffmpeg 6.1.1 and Git 2.43.0. Exact snapshot generation 4 restored
  into tgu-review. Git fetch and browser readbacks repeated there.
- WebGL2 pixel probe passed in Chromium 160, Chrome 151, WebKit 27.2,
  Firefox 162. Edge 159 created a context too. Evidence in ignored
  artifacts/ops/base/base-graphics.log. This is tooling evidence only.
- GitHub rejected adding the new repo to the existing Boat CI installation
  with 403. Requested owner selection at 19:41 UTC. Retry after first workflow.
- A001 is the first architecture gate. No milestone or release claimed.
  Next up are pinned tooling, the empty scene, HTTPS isolation and flight foundations.

### 20:00 UTC · Architecture revision

A001 and A002 requested changes. See reviews/LOG.md. Reworked step accounting,
reference frames, worker boundaries and review credentials. Stopped base at
snapshot generation 6 with only the fetch key usable by forks. The former
write key registration was revoked. GitHub denied a dry-run push in review.
W10 M0 candidate 438b266 separately passed its two unit and ten HTTP/browser
checks in Boat. W2 is building only the empty M0 scene. M1 remains gated.
The hosted device test is the owner's chosen path for Apple evidence.

### 20:02 UTC · Foundation cards

A001 and A002 revised. The device protocol fixes thresholds, invalidation
and local export. W2 empty scene is separate from M1. Raw timing and
fallback screenshots from W10 are in artifacts/w10/tooling/.

### 20:10 UTC · Architecture approval

Fable approved A001 round two. Remote main and review/A001 match b4d175f.
Integration reproduced all five browser readbacks. W1 and W4 are preparing
foundation work. A002 round two needs repeatable workloads and refresh
handling. No unreviewed cards or application code have entered main.

### 20:12 UTC · Rendering and tooling

F010 received approval for b9599b0. The W2 candidate at 60d77a6 returned
matching empty-scene pixels with WebGPU in Chromium and WebGL2 in Chrome
and WebKit. Recovered Chrome from forced context loss. Screenshots inspected
in artifacts/w2/empty/. All timings are Linux software graphics. The A001
integration snapshot has a stopped rollback fork. A003 will combine the
work when the predecessor approvals are in hand. No M0 sign-off yet.

### 20:15 UTC · Combined branch

A003 at 1dbfb78 passed six unit tests, ten HTTP/browser checks and the W2
graphics probe. The first compile caught HTMLElement leaking into workers.
The UI mount now has a generic root type. Native devices and the public
URL remain pending. W3 is preparing Sol, W5 the first Earth material and
W10 a server isolated from all repository credentials. Reviewed branches
only will enter main.

### 20:21 UTC · Foundation evidence

A002 approved 1f05d6a. F002 requested readable Chrome interruptions.
116e835 now shows the message during active and suspended WebGL loss and
recovers matching pixels. Re-review underway. A003 and A004 requested
changes to controls, worker entries, metrics and license visibility.
W1 and W4 worker tests passed. Their independent reviews are pending.
CI permission remains separate from direct Boat results.

### 20:29 UTC · Integration and physics

Main advanced to 0e1c1e0 after F010, F002, A003 and A004 approvals. Exact
integration passed 6 unit and 15 HTTP/browser checks plus WebGPU, WebGL2,
suspend and recovery probes in Boat. F011 and the public preview remain
open. CI permission is outstanding. M0 still needs its full milestone review.

C101, C104 and C103 are separately under review. On 35176eb in the perf
fork we verified 33 pole rotations and all 32 child conics with the shared
W1, W3 and W4 implementations. Earth 365.25439235 days and Moon 27.28460580
days passed the period limits. The Moon uses a speed fit to mean orbital
size. See CREDITS.md. This check does not prove long-term ship integration.
Input, HUD, audio, journal and propulsion work started on A003 interfaces.
### 20:41 UTC · M0 CI permission outstanding for one hour

The Boat GitHub installation still omits BrendanH18/thegreatunknown.
GitHub denied the API request with HTTP 403 at 19:41 UTC. The owner has
the [installation link](https://github.com/settings/installations/184500011).
The main workflow queued and has no completed CI run. Recheck immediately
when repository access changes. This blocks the CI acceptance gate, while
direct builds and checks continue on detached commits in Boat. Fable
approved production staging at 51f91f7, now on main. The integration disk
has a rollback fork of the preceding approved build.

### 20:42 UTC · M0 hosted candidate

[Live graphics check](https://box-node-0347c799cd00aea3-4173.on.boat.dev)
at 51f91f7. Current host expiry 21:40 UTC, 13 December, subject to renewal.
The M0 view shows the clear colour, graphics backend and software notices.
Flight and the device self-test are still in development. No native Apple
performance or completed milestone is claimed.

| Browser in a separate Boat fork | Backend | Ready from navigation | Response body bytes | Capture and measurements |
| --- | --- | ---: | ---: | --- |
| Chromium 160 | WebGPU | 235.48 ms | 220,403 | [Image](docs/evidence/m0/chromium.png) · [JSON](docs/evidence/m0/chromium.json) |
| Chrome 151 | WebGL2 | 219.74 ms | 220,421 | [Image](docs/evidence/m0/chrome.png) · [JSON](docs/evidence/m0/chrome.json) |
| WebKit 27.2 | WebGL2 | 320.30 ms | 219,783 | [Image](docs/evidence/m0/webkit.png) · [JSON](docs/evidence/m0/webkit.json) |

All three used software graphics on x86 Linux. Single samples cover document
and script bodies and time to the backend label. These do not measure
flight FPS or release performance. Three sampled pixels agreed per browser.
Both isolation headers survived the proxy. A worker changed a shared word
from 41 to 42. Source, repository and staging paths gave 404. Integration
passed 16 unit checks, 15 HTTP/browser checks and the [context-loss
test](docs/evidence/m0/chrome-interrupted.png).

A001, A002, F010, F002, A003, A004 and F011 approved. Full-repository
M0 review and CI runner permission remain open. Next up are the 60 Hz
presentation clock, near-to-far sweep, true-scale Earth, numerical gravity
and the isolated local-export route. Fable requested a better separation
of seeded streams, period fits to preserve synchronous moons and more
precise solver profiling before we adopt the first numerical branches.

### 21:06 UTC · Boat CI access restored

Boat now lists the private repository. The run for the approved
[evidence branch](https://github.com/BrendanH18/thegreatunknown/actions/runs/49161346193)
passed at 40f48c7 on a Boat runner. The original main job had no runner
assignment, so the lead restarted the [main check on the same commit](https://github.com/BrendanH18/thegreatunknown/actions/runs/49162121037)
and cleared redundant queued push jobs from before access was granted.

M000 approved the evidence branch and withheld milestone approval. F012
stages the W10 checks that require actual graphics pixels, readable
recovery, suspension, resource disposal and a loopback TLS test in CI.
The production assets remain unchanged. Repeat the independent M0
milestone check on the strengthened workflow before marking it complete.

### 21:30 UTC · M0 approved

Fable approved F012 and the full milestone on condition that main take
ff5ad427e01c6ca8aa58d360d2454a3ea0ae42f6 unchanged. The fast-forward and
review/F012 tag both resolve to that SHA. [Boat Actions attempt four](https://github.com/BrendanH18/thegreatunknown/actions/runs/49163865894/job/151241738130)
passed all checks, including recovery and isolated TLS. Earlier failures
involved a WebKit timeout, an apt mirror and firewall startup. The separate
[post-integration run](https://github.com/BrendanH18/thegreatunknown/actions/runs/49166079803)
also hit firewall startup on its first attempt. The install stopped before
dependencies. A retry keeps the same firewall.

[Public graphics check](https://box-node-0347c799cd00aea3-4173.on.boat.dev/)
on tgu-integration, lease through 22:28 UTC on 13 December 2026.
All six public files match the accepted build byte for byte. The reviewer
also reproduced the four captures from the M000 record.

[Chromium WebGPU](docs/evidence/m0/chromium.png) ·
[Chrome WebGL2](docs/evidence/m0/chrome.png) ·
[WebKit portrait](docs/evidence/m0/webkit.png) ·
[Chrome recovery prompt](docs/evidence/m0/chrome-interrupted.png)

Readiness observations from separate Boat runs range from 220 to 648 ms.
All use Linux software graphics. Response byte counts above use different
browser counters. The interrupted image comes from the lifecycle probe.
No measurements of sustained play, Apple hardware or native Safari yet.
The next acceptance gate is the M1 precision flight. Connect the same
flight to a temporary device test with an explicit local export.

## 2026-12-13 · 23:01 UTC · First integration of approved flight components

The M0 public preview still serves the accepted empty scene. The main
workflow on the M0 evidence commit 9fe8ed8 passed on the
[Boat runner](https://github.com/BrendanH18/thegreatunknown/actions/runs/49168521121/job/151253606018).
The preflight integration combines reviewed core timing, input, frame
transforms, the precision viewport, Sol, conics, pilot, survey and sound.
The browser entry, workflow, public files and production server stay at M0.

The separate flight candidate has reached lunar orbit in a controlled-clock
WebKit trial. This is preliminary evidence from a private integration.
The player-facing build still needs the boundary, orbit chart and release
checks before publication. Keep M1–M8 and native performance open.

## 2026-12-14 · 03:18 UTC · Orbital flight candidate

The [M0 preview](https://box-node-0347c799cd00aea3-4173.on.boat.dev/) remains
separate during integration review. The I111 rehearsal 5e420f5 passed
578 unit, 90 browser and four lunar tests. Two pilot runs retained 2,675 kg
after lunar capture and an additional orbit. The software WebGPU opening
frame gap was 1,117 ms in the clean pass. Apple results remain open.
The independent I108 R3 review approved startup and loss recovery and
identified a scheduling-sensitive manual profile suite. Keep that result
visible alongside successful isolated runs.

See [the assembly record](tasks/ops/first-flight/HANDOFF.md) and
[review results](reviews/LOG.md). Next verify the exact release revision,
including C1210's strict polar regression, then obtain the branch and
milestone verdicts. There is no landing or persistent voyage in this build.

## 2026-12-14 · 04:50 UTC · The first public orbit

[Play the orbital preview](https://box-node-0347c799cd00aea3-4173.on.boat.dev/) at
[the reviewed I111 revision](https://github.com/BrendanH18/thegreatunknown/commit/b0bceaeb3c795f8920b3b48f02ad73b202358c6f).
V switches to the cockpit. Press M and give the forecast a moment to
finish. The [flight guide](README.md) describes how to reach the Moon.
Reloading restarts the flight. Galaxy travel and surface operations
are still in development.

### M1 · Scale and precision

The controlled run from 10 m to 1 AU and back covered 679 frames with
509 rebases per renderer, plus 49 coast frames. On all three routes each
of the eight nearby polar checks recorded zero arc hits. The WebGPU
sweep had a 240 ms p95 frame interval in software. Transition and pixel
checks measure continuity independently of hardware speed. C1210 and
I111 were approved. Full milestone review requested.

[10 m](docs/evidence/orbit/controls/webgpu-10.png) ·
[1 AU](docs/evidence/orbit/controls/webgpu-149597870700.png) ·
[Return](docs/evidence/orbit/controls/webgpu-return.png) ·
[Measurements](docs/evidence/orbit/controls/summary.jsonl)

### M2 · Solar System

Earth and Moon sidereal tolerances, physical reference checks and the
conic oracle passed. The isolated 100-orbit numerical test at 1,000×
measured peak relative energy change of 1.09 × 10⁻⁹. The transfer uses
Kepler coasts at high warp. A satellite close to strong perturbers can
diverge from the numerical solution. I111 was approved. Full milestone
review requested, including the limits of the J2000 elements.

[Earth](docs/evidence/orbit/live/chromium-start.png) ·
[Departure plan](docs/evidence/orbit/controls/02-departure-plan.png) ·
[Lunar orbit](docs/evidence/orbit/controls/07-bound.png)

### M3 · Ship and planner

Both controlled lunar flights ended with 2,675 kg of fuel after capture
and one more orbit. In a separate [public input check](docs/evidence/orbit/live/public.log)
the ordinary page became active in 1.63–2.27 s, with 1.42–3.32 MB of
encoded response bodies recorded by then. All three browsers consumed
fuel during a held burn. In [fresh sessions](docs/evidence/orbit/live/planner.log)
each forecast covered the new 10 m/s command with the initial fuel
intact. I111 was approved. Full milestone review requested, including
the time available to enter and authorise each manoeuvre.

[Cockpit](docs/evidence/orbit/live/chrome-cockpit.png) ·
[Phone burn](docs/evidence/orbit/live/webkit-burn.png) ·
[Completed forecast](docs/evidence/orbit/live/chromium-planned.png) ·
[Lunar ignition](docs/evidence/orbit/controls/06-capture-ignition.png)

### Verification and next steps

The detached build passed 578 unit tests, nine separate correction cases
and 90 browser tests. The clean opening gap reached 1,367 ms on software
WebGPU. The lead passed 8/8 profile cases. The reviewer passed 5/8 and
reproduced the same three interruptions on a control. Fable approved the
assembly after comparison. The build uses foundation audio. The first
gesture may stall WebKit. Native Apple and hardware performance remain open.

[Branch CI](https://github.com/BrendanH18/thegreatunknown/actions/runs/49204416544)
passed on the release SHA. Both attempts at
[main CI](https://github.com/BrendanH18/thegreatunknown/actions/runs/49214396147)
stopped before the project install. The Socket Firewall wrapper could
neither fetch the latest release nor use a valid cache. Keep the gate
closed until the runner can start the firewall. Next investigate the
bootstrap, review the milestones and connect verified star and journey
work. The private contact runtime stays out of the hosted build.

## M4 candidate · Earth Return · December 16, 2026

[Play the hosted candidate](https://box-node-ddfc86e7aee22940-4173.on.boat.dev/) and try
[the Earth Return route](README.md#return-to-earth). **Owner visual check
requested** for the Earth limb, cloud depth, readability of the cockpit,
landing and sunset. This is a temporary Boat URL. Inspect on your device
in the browser. The optional [self-test](https://box-node-ddfc86e7aee22940-4173.on.boat.dev/?selftest) exports locally.

All ten production streams are present in one build. The public HTTPS
check caught a compressed catalogue response whose encoded length differed
from the decoded bytes. The fix authenticates the actual data and handles
content encoding. The retry reached the first return picture on the public
host. Initial browser tests exposed regressions in Atlas and pause UI.
The integrated build preserves the original intentional pause. Earth
Return is a choice in Flights.

### Flight and images

These original frames are from the same public stage at 63a1f8fa, the
game code reviewed in round one. Both the 1280×720 desktop and 390×844
touch runs were on Boat Chromium with software WebGL2. Each kept the ship
on Cancel, settled for 120 ticks, rose 5.001 m over 88 charged ticks and
completed under power with 20.023 m of pad clearance at 0.040 m/s.
The pilot's seat and sunset views returned to the same landing.
Close and Restart returned the player to a working orbit.

- [Approach on a phone](docs/evidence/m4/approach.png)
- [Touchdown on desktop](docs/evidence/m4/landed.png)
- [Lifting off on a phone](docs/evidence/m4/ascent.png)
- [The pilot's seat on desktop](docs/evidence/m4/seat.png)
- [Sunset at the landing site](docs/evidence/m4/sunset.png)

### Performance and review

The hosted phone flight took 5.5 minutes. The desktop run exceeded its
original 15 minute limit, then finished in 17 minutes with a 30 minute
limit. With captures, median callback intervals were 685 ms on desktop
and 365 ms on phone. The 95th percentiles were 1,211 and 720 ms.
Drawing buffers were 446×250 and 227×492. Software rendering is slow,
with soft ground and visible edge aliasing. Native GPU frame time,
phone memory and Safari performance remain open.

At 19f6b24f the six gates passed, with 1,500 unit tests, one skip and
327 browser tests. Three Opus 5.5 High reviewers approved their scopes.
Four requested changes. Some stable landings were refused, and a
4096-pixel texture limit could cost the player a whole flight.
The new support test checks an actual loaded diagonal and a nearby
third pad under sustained weight. Both map sets now have real transfer
checks. Compact views take the smaller set. New regression cases include
the reported coast openings and roll input. Updated dependency notices
record the available evidence and limits in [CREDITS.md](CREDITS.md).

The second candidate also brings relief into ordinary flight around solid
worlds, with the same terrain in the arc forecast and collision checks.
Try **New flight → The Great Unknown**, seed 1, to see the ocean planet.
On entry to the region near a world the renderer replaces the globe with
worker tiles. Rocky, ice, ocean, desert, volcanic and lava materials share
the path. The terrain team rendered six examples including a lava fixture.
A generation test covers a real synthetic lava moon. We have no flight
capture of that particular moon yet. Distant shores can look angular.
Moving cloud patterns on Earth drift without a weather evolution model.
Earth Return remains the guided landing and takeoff route.


## M4 shipped · Earth Return · December 16, 2026

[Play M4](https://box-node-ddfc86e7aee22940-4173.on.boat.dev/) and choose **Flights → Earth Return**.
After landing try **View** twice, **Sunset**, then **Back to ship**,
**Depart**, **Ascend** and **Hover**. Please inspect the Earth limb,
the cockpit and the sunset on your own screen. The optional
[Apple device check](https://box-node-ddfc86e7aee22940-4173.on.boat.dev/?selftest) exports results
only on request. The URL is a temporary Boat preview.

**Main now contains 7fd98c9bdff176f416e1890d1fb777dc6838c9ea**, tagged
`review/M4-R3-1`. The first review found that a quiet lander could be
rejected on unevenly loaded pads and that a 4096 texture limit could
end the sortie. Both are fixed, with regression flights. Seven round-two
reviewers approved the game. The final notice and CI update passed
independent architecture, gameplay, visual and distribution checks.
The first distribution recheck was interrupted. A replacement reviewer
completed it. See [review outcomes](reviews/LOG.md).

The release passed format, lint, 1,532 unit tests with one skip, build,
327 browser tests, type checks, notices, graphics recovery, TLS,
both texture sizes, controls and audio. All 39 served files matched
an independent build. The first [main CI run](https://github.com/BrendanH18/thegreatunknown/actions/runs/49856841204)
failed because Socket Firewall could not obtain its latest executable.
No project packages were installed on that attempt. A fresh protected
attempt got through startup. Browser and OS downloads are outside
Socket's registry coverage.

### What the hosted flight looked like

[Landing](docs/evidence/m4-live/supported.png) ·
[Cockpit](docs/evidence/m4-live/cockpit.png) ·
[Sunset](docs/evidence/m4-live/sunset.png) ·
[Powered hover](docs/evidence/m4-live/complete.png)

The desktop journey took 7.8 minutes at 1280×720 using software WebGL2.
The lander rested under its own weight for 120 ticks. Fuel fell from
4,784.50 kg to 4,737.92 kg over the 88-tick launch and to 4,057.89 kg
by the end of the powered hover. The pads were 20.023 m up and speed was
0.04 m/s. Restart succeeded. With captures, the median and 95th percentile
frame intervals were 444 and 811 ms on the reduced software tier.

The low-resolution ground looks soft, the sunset has a small straight
step near the horizon and distant coastlines can look angular. Clouds
move without evolving weather. Only Earth has the guided landing.
Other suitable solid worlds stream relief during orbital flight.
Physical Apple devices and native GPU performance are still open.
Next, fly the M5 galaxy route, verify the fuel ledger and return to Sol.

## M5 review build · The galaxy · December 16, 2026

[Try a binary round trip](README.md#visit-a-binary-star) in Sandbox,
seed 0. Try **G → Browse stars → Binary stars**, or **Explore regions**
for six samples across the Galaxy. Local catalogue entries distinguish
measured quantities from estimates. The background shows the larger
stellar distribution and has no invisible jump targets.

[Galaxy](docs/evidence/m5/desktop-galaxy.png) ·
[Ran](docs/evidence/m5/phone-ran.png) ·
[Binary preview](docs/evidence/m5/phone-pair.png) ·
[Arrival](docs/evidence/m5/phone-arrival.png) ·
[Companion](docs/evidence/m5/desktop-companion.png)

These are unscaled Chromium captures of ca3c650a, on Boat's software
GPU. The local journeys took 175 and 114 seconds at desktop and phone
size. Cancelling preserved 18,000 kg. The round trip left about 17,667 kg
with the fully upgraded drive. Loading the save preserved the visit,
fuel and cooldown. The initial system now appears in Visits even after
leaving. Star details keeps the orbit ruler on one line on a narrow screen.

The chart uses a lazy 4 MiB light field. Three browser engines reproduced
the generated records in both visit orders. Both stars move around their
common centre. Planet lighting uses the primary. The brightest spiral arms
look regular at the widest zoom. Some labels yield to higher priority
ones when crowded. The next gate is independent integration review.

## December 16 · M5 is on main

[Play the galaxy preview](https://box-node-3b3788b945426520-4173.on.boat.dev/) at
`4cc0372a`. In **Sandbox**, choose seed **0**. Press **G** and choose
**Browse stars → Binary stars**. Inspect the pair in **Star details**,
then review the fare. Press **N** after arrival to see the companion
on the system chart. The same build also has Earth Return.

[Galaxy](docs/evidence/m5-live/desktop-galaxy.png) ·
[Ran](docs/evidence/m5-live/phone-ran.png) ·
[Binary orbit](docs/evidence/m5-live/phone-pair.png) ·
[Arrival](docs/evidence/m5-live/phone-arrival.png) ·
[Companion](docs/evidence/m5-live/desktop-companion.png)

Both hosted trips preserved the fare on Cancel, debited about 166.67 kg
each way, kept the save through reload and ended at Sol with the visit
recorded. The flight renderer submitted 7,171 stars at home and 8,407
after arrival and reload. Desktop took 3.1 minutes and touch portrait
took 2.1 minutes with software graphics. The full release is 10.82 MB
uncompressed. Native timing and Apple devices remain open.

[Seven reviewers approved](reviews/LOG.md) the exact build, including
architecture, gameplay and visuals. All six gates passed, including
1,567 unit tests with one skipped and 330 end-to-end checks. The second
attempt at M4 CI run 49856841204 also passed after an initial firewall
download error stopped the first attempt before package installation.

Lighting still uses the primary. Some long companion approaches go beyond
a year's forecast. At maximum warp the game steps down near terrain.
An immediate double Escape and G can hide the HUD until G is pressed again.
The fix is in the M6 candidate together with a clearer jump map.

Next up are a paid trip to lunar orbit, naming discoveries, purchasing
upgrades and testing save and reload across all three modes.

## December 16 · M6 flight evidence before release review

The Moon course took the starting ship into lunar orbit with four
player-approved burns. The measured periapsis was 297.16 km above the
reference radius. At 750 km the scanner worked and the collector refused.
At 375 km the pilot earned two resources and saved with 2,194.43 kg left.

[Ignition](docs/evidence/m6-flight/departure-ignition.png) ·
[Before R2 · phone draft](docs/evidence/m6-flight/phone-draft.png) ·
[Before R2 · low pass](docs/evidence/m6-flight/low.png) ·
[Survey journal](docs/evidence/m6-flight/phone-unknown.png) ·
[Jump consent](docs/evidence/m6-flight/unknown-review.png)

The draft and low pass show a former palette defect. R2 restored
the grips and Add burn button. Compare the [revised desktop planner](docs/evidence/m6-live/standard.png)
and [revised colour-safe planner](docs/evidence/m6-live/colour-safe.png).

These are unscaled captures from the combined lunar trip at `04a73ba5`,
the journal at `b43ce369` and the survey selector at `5201b302`.
The visible journal and jump belong to separate flights. Linux WebKit
finished the lunar route in 8.7 minutes with software rendering. On
the 900 × 600 display, the planner scrolls and the whole time offset
is visible. The ship looks soft on Low. Native device testing is open.

[M5 CI](https://github.com/BrendanH18/thegreatunknown/actions/runs/49865077468)
passed on the first attempt. The [M6 handoff](tasks/ops/m6-release/HANDOFF.md)
covers player routes, earlier failures and the first fixes. Independent
approval and the public verification must cover the final release SHA.

## December 16 · Campaign release checks

[Play the campaign](https://box-node-e516991aa3bd3f5f-4173.on.boat.dev/) at
`61f4349b`. Save your flight first if you want to return to it.
For the Moon, start a fresh Sol flight with the stock engine and full
tank. Skip the practice burn. Survey Earth, collect dust, select the
Moon, and open **Orbit → Moon course** after the forecast is ready.
Use **Fill draft** and **Add burn** to review and commit each manoeuvre.
Return to flight and warp to the alert. Reopen Orbit promptly, within
ten seconds, then execute. The engine burns fuel throughout. Sample
lunar dust below 500 km. The game includes the originating Sol flight,
The Great Unknown and Sandbox. Saves live in this browser and site.
Export a copy before moving between previews.

[Earth survey](docs/evidence/m6-live/desktop-earth.png) ·
[Standard planner](docs/evidence/m6-live/standard.png) ·
[Colour-safe planner](docs/evidence/m6-live/colour-safe.png) ·
[Jump](docs/evidence/m6-live/phone-jump.png) ·
[New discovery](docs/evidence/m6-live/phone-unknown.png)

[Round one and the rechecks](reviews/LOG.md) found and cleared two
blockers. The Orbit planner colours work again in both palettes. Hiding
the empty reminder fixes a zero-width text rectangle in the arming
observation. The strict check remains intact. The six integration
gates passed, including 1,605 unit tests with one skipped and all 339
browser checks. The independent delivery review repeated all 339 without
retries. Hosted desktop and emulated phone journeys passed on `f4e51e67`
in 6.8 and 4.7 minutes, after the first desktop run timed out on
a Flight journal click. Both receipts have 30 steps and no browser
errors. The 39-file build was approximately 10.86 MB uncompressed.
WebKit completed the four-burn route in 8.7 minutes on the first
candidate. It reached a bound lunar orbit with periapsis at 297.16 km
and 2,194.43 kg of fuel remaining. Round two changed two stylesheets
and added a regression test. Later changes clarified the captures
and the release metadata. The playable source is identical. The earlier Moon planner images under
`docs/evidence/m6-flight` predate that correction.

Small landscape screens still go over 15% HUD coverage briefly while
scanning with the lesson offered. Reviewers measured 15.13% at 568 × 320
and up to 16.64% at 480 × 320. A mixed mouse and touch gesture could miss
the sound button in WebKit. M8 will address both. These runs used software
rendering. Apple hardware and native frame rates remain open.

Next is M7, with eight interactive Observatory targets and the GPU-baked
ship finishes, Earth optical detail and black hole disc.

## December 16 · Eight views from the pilot's seat

From **Flights → Observatory**, pan, zoom, press H for a clear view
and use **Capture PNG** to download the instrument image. Start with
the black hole, compare Dark sky and change the zoom. Select the nebula,
compare the rogue's relief with visible light, track the Jovian storm,
and try Corona. Return to the same paused or flying ship. In the cockpit
look at the panel details and toggle sound, then compare a burn in chase.

[Black hole](docs/evidence/m7-flight/desktop-hole.png) ·
[Nebula](docs/evidence/m7-flight/phone-nebula.png) ·
[Sun](docs/evidence/m7-flight/phone-sun.png) ·
[Flight](docs/evidence/m7-flight/orbit.png) ·
[Landed sunset](docs/evidence/m7-flight/ridge.png)

Both complete tours of the packaged build at `188b9b95` finished with
unchanged saved flights and no browser errors. The desktop took 72.05 s
and the touch layout 44.82 s. The `725f63f7` integration passed all
342 end-to-end checks, 1,642 unit tests with two skipped, type checking,
lint, formatting, build, notices, the graphics probe and local HTTPS.
The release has 55 files including on-demand downloads. M8 measures
the opening request set independently.

The [handoff](tasks/ops/m7-release/HANDOFF.md) identifies all capture
revisions. The coarse solar disc on the slowest sunset tier, native
frame times and physical keyboard, touch and audio quality remain open.
The [release procedure](tasks/ops/m7-release.md) calls for the full
suite, exact hosted comparison, fresh journeys and independent review.
Owner visual inspection is requested for M7. The next milestone targets
smooth flight, efficient delivery and native device evidence.

## December 16, 19:58 UTC · M6 promoted

M6 at `61f4349b8c2228fc31db8242ff590e150ddf2926` is the new
main and the target of the signed-off `review/M6-R4-1` annotated tag.
Both remote refs matched after one atomic fast-forward. The release
introduces one commit above M5. Author, committer and tagger use the
public noreply identity. Both final reviewers approved it for main.
The 23 earlier development identities did not enter main. Historical
addresses pre-dating this release still need attention before going public.

On that exact commit the six lead gates, both additional TypeScript checks,
39-file inventory, notices, graphics probe and local TLS all passed.
There were 1,605 unit passes, one skipped and 339 browser passes in
14.1 minutes. Both exact hosted campaigns passed in 5.0 and 3.3 minutes.
Each receipt covered 30 steps with zero errors. Both draft checks passed.
Independent builds matched all 39 hosted files. Main CI 49890978660
passed. M5 CI 49865077468 passed.


## December 16 · M7 release checks

The [M7 preview](https://box-node-f1ac0c0907f3128c-4173.on.boat.dev/) at
`1a9cccca02c969981b4e6d7525d6a39817026805` passed a clean
build, lint, formatting, strict type checking, 1,642 unit tests with
two skips and all 342 browser checks in 16.4 minutes. The 55-file
inventory, third-party notices, graphics and local HTTPS passed. All
hosted files matched. Both hosted desktop and touch tours completed
35 steps with zero errors in 2.4 and 1.2 minutes. The lead inspected
six frames from this exact build and requested owner visual inspection.
The [M6 main run](https://github.com/BrendanH18/thegreatunknown/actions/runs/49890978660)
passed on its first attempt.

## December 16 · Testing the ship and the device

[Phone flight](docs/evidence/m8-flight/manual-chase.png) ·
[Cockpit](docs/evidence/m8-flight/manual-cockpit.png) ·
[Compact survey](docs/evidence/m8-flight/short-scan.png) ·
[Consent before ignition](docs/evidence/m8-flight/short-consent.png) ·
[Local export](docs/evidence/m8-flight/packet.png)

The isolated [Flight lab](tasks/w10/MEASUREMENTS.md) uses the same
Sol renderer, physical ship, sky and controls as the game. The phone
flight at `94e1307e` completed a real control sequence, left no workers
running and downloaded a local report. The first software run missed
the manual flight deadline. A clean run on another Boat passed in
46.4 s without changing the test. A separate interruption test kept
both attempts and verified the downloaded packet after re-import.

Compact flight on `e6f5203b` met the 15% HUD budget in 28 measured
states. The busiest states covered 14.588% at 480 × 320, 13.841% at
568 × 320, 10.264% at 390 × 844 and 7.034% at 1280 × 800. This
integration passed 1,672 unit tests with two skips and all 345 browser
checks. The five cold starts on `622d1555` used at most 3,474,006 wire
bytes and 3,440 ms on loopback. They include the image worker's traffic.

These are software measurements. On the lunar traverse SwiftShader
missed 50 ms at 32 of 33 transitions. The 10 m view showed continuous,
soft, mottled regolith. Orbital relief and craters were distinct.
The first complete ordinary ten-minute Mesa flight showed 7.64% growth
in heap minima with stable scene counts. See the [release handoff](tasks/ops/m8-release/HANDOFF.md)
for the repeat and outstanding checks. Real device acceptance is open.

## December 16 · Engineering results before independent M8 review

The [updated Observatory](docs/evidence/m8-flight/desktop-jupiter.png)
draws the orbiting band only when it has projected area. The
[disc caption](docs/evidence/m8-flight/phone-hole.png) now says when
colour is enhanced. In both fresh Observatory flights on `5a38dce1`
all eight targets and the return to the original ship passed. Five cold
profiles ranged from 1.32 to 2.82 seconds, with a maximum of 3,474,021
wire bytes. The two highest byte counts include the 8K Earth promotion.

The additional ordinary memory control on `622d1555` kept all 600
samples over ten minutes. It missed both thresholds with a 4.764%
rise in heap minima and a 0.826% per minute trend. All 13 retired
graphics contexts were reclaimed, and the two workers, element count
and live scene allocation stayed flat. Compilation costs account for
some growth in a separate diagnostic. The evidence cannot attribute
each byte and the native measurements remain open. Preserve the
failure with the earlier measurements. No thresholds changed.

## December 16 · The release rehearsal

M7 reached main at 21:14 UTC. All seven independent reviewers
[approved the integration](reviews/LOG.md). Two full suites passed
342 of 342. One slower run saw 11 timeouts. All affected paths passed
in isolation. The main job is [49906504031](https://github.com/BrendanH18/thegreatunknown/actions/runs/49906504031).

[Play the earlier preview](https://box-node-7310a8d814d71a7f-4173.on.boat.dev/) ·
[Try the Flight lab](https://box-node-7310a8d814d71a7f-4173.on.boat.dev/?selftest)

[Sunlit cockpit](docs/evidence/m8-flight/cockpit-day.png) ·
[Planner](docs/evidence/m8-flight/planner.png) ·
[Ringed world](docs/evidence/m8-flight/dusk-after.png) ·
[Sunset](docs/evidence/m8-flight/sunset-crossing.png) ·
[Departure](docs/evidence/m8-flight/departure.png)

The first M8 preview at `2757a7192dc9fb8e348e4d1ec111c96c0f136a6f`
passed all 345 browser tests and 1,673 unit tests with two skips.
All 58 files matched. The desktop and touch pilots visited the eight
targets and returned to the same flight. This URL follows the release
build. Check the displayed revision before taking measurements.

The next integration fixes trackpad magnification, image request
timeouts, low-budget ship uploads, repeated downloads, terrain
shading, cockpit contrast and planner clipping. On `b2c3e249`,
1,706 unit tests passed with two skips. Five cold starts on Boat
transferred at most 3,474,768 bytes, reaching flight in 1.37–2.52 s.
All 12 planner checks passed. The compact survey, lesson and power
masks plus sunlight and eclipse checks peaked at 14.704% in the
separate HUD run. See the [originals and capture versions](docs/evidence/m8-flight/README.md).

The ordinary ten-minute checks on Linux still exceed the heap limits.
Growth was 4.94% with Observatory visits and 9.00% in a separate
continuously active orbit. Collected graphics contexts, workers and
retained-object measurements do not establish a leak. They also
do not certify stable memory. The hardware profile request was
refused before upload. All native results remain open.

## December 16 · M8 production checks and first review

[M7 CI](https://github.com/BrendanH18/thegreatunknown/actions/runs/49906504031)
passed on main in 15 min 29 s. The hosted integration
at `f6f7ebf84336da31104d1f6eace2ebc7b92e814c`
passed the lead's six gates and both tours. All 58 deployed files
matched a fresh build. The 345 browser cases ran in 15.8 min.
The unit run passed 1,706 tests with two skips. Five cold starts
used at most 3,474,754 bytes through the ready mark and took
1.92–4.17 seconds on Boat. Both the lab and the game ran on software
graphics. The opt-in lab kept its reports local.

The ten-minute software flight still missed both heap limits. Its
600 samples showed 3.62% growth and a 0.553% per-minute trend.
Live scene counts stayed constant. This remains an unresolved
measurement. No physical-device gate has been closed. The first
NVIDIA profile request was refused and supplied no timings.

The first review reproduced a gap in the terrain score. An interval
over 50 ms between changes of detail could be missed. Retain the
failure even when a later interruption ends the flight. The release
needs fresh reports from the corrected build.

[Dust map](docs/evidence/m8-flight/hosted-dust.png) ·
[Ring shadow](docs/evidence/m8-flight/hosted-rings.png) ·
[Eyeball world](docs/evidence/m8-flight/hosted-ocean.png) ·
[Rogue planet](docs/evidence/m8-flight/hosted-rogue.png)

The follow-up scripts distinguish the CPU rehearsal from hardware,
give one 36,900-tick unit test a 15-second timeout and check a second
software driver. See [the handoff](tasks/ops/m8-release/HANDOFF.md)
for failed and successful attempts, and the [coordination log](https://github.com/BrendanH18/thegreatunknown/blob/feat/ops/working-flight/PROGRESS.md)
for the exact deployment, further review and hardware status.

## December 16 · Corrected release candidate

[Fly](https://box-node-7310a8d814d71a7f-4173.on.boat.dev/) ·
[Flight lab](https://box-node-7310a8d814d71a7f-4173.on.boat.dev/?selftest) ·
[Owner checklist](tasks/w10/MEASUREMENTS.md)

Check the build prefix against the current [deployment record](https://github.com/BrendanH18/thegreatunknown/blob/feat/ops/working-flight/PROGRESS.md).
The URL follows the active Boat lease. The release review and
hardware acceptance are tracked separately.

The terrain report now checks every interval from descent through
the return to orbit and the first drain callback. It includes the
largest synchronous submission and overlapping long task even when
the level under the camera stays the same. The manual test starts
silently. Ten identical heap minima leave memory stability unknown.
The lead measured +3.62% in ten minutes against 2%. A separate
reviewer measured +4.57% across the first ten minutes. Both failures
stand. Compiled code accounted for much of the retained growth in
a separate diagnostic.

The [first-round findings](reviews/LOG.md) and [correction evidence](tasks/ops/m8-release/HANDOFF.md)
identify the affected revisions. The lead will post the exact
deployment and new review results in the coordination log. No
native performance or listening result is claimed.

## December 16 · Black hole motion and the silent Flight lab

[Play this build](https://box-node-f1ac0c0907f3128c-4173.on.boat.dev/) ·
[Open the Flight lab](https://box-node-f1ac0c0907f3128c-4173.on.boat.dev/?selftest) ·
[Device instructions](tasks/w10/MEASUREMENTS.md)

All seven independent reviewers approved `041a7193` for main.
[Release checks](https://github.com/BrendanH18/thegreatunknown/actions/runs/49922146279)
and the [main run](https://github.com/BrendanH18/thegreatunknown/actions/runs/49930843928)
passed. Main recorded 1,712 unit passes with two skips and 348 browser
passes. The first public M8 build remains on its
[original site](https://box-node-7310a8d814d71a7f-4173.on.boat.dev/) during its lease. Use
**Flights → New & saved flights → Export** there before switching
sites. Saves stay with the site. Keep device reports from each build
separate. Check exact revisions and lease times in the
[deployment record](https://github.com/BrendanH18/thegreatunknown/blob/feat/ops/working-flight/PROGRESS.md).

The [RTX 4090 profile](https://github.com/BrendanH18/thegreatunknown/blob/f8a5361b3196e45f0c8ea3f4a2c7340a9d99f969/docs/evidence/m8-gpu/README.md)
of `041a7193` recorded two burns and a visible WebGL2 Black hole.
WebGPU did not present a usable view. The ship reached flight in
2.392 s on the local server. The first burn's GPU p95 was 15.21 ms.
The lit disc drew 60 times over 2.945 s from first to last.
[Orbit](https://github.com/BrendanH18/thegreatunknown/blob/f8a5361b3196e45f0c8ea3f4a2c7340a9d99f969/docs/evidence/m8-gpu/orbit.png) ·
[Burn](https://github.com/BrendanH18/thegreatunknown/blob/f8a5361b3196e45f0c8ea3f4a2c7340a9d99f969/docs/evidence/m8-gpu/burn.png) ·
[Disc](https://github.com/BrendanH18/thegreatunknown/blob/f8a5361b3196e45f0c8ea3f4a2c7340a9d99f969/docs/evidence/m8-gpu/hole.png)

Open **Flights → Observatory → Black hole** on High or Ultra. The
moving disc can now use each 60 Hz callback. With an identical
one-second sequence of 61 simulated callbacks including both ends,
the Observatory drew 61 frames, up from 21. This checks scheduling
only. The NVIDIA run predates the change. The separate manual Flight
lab stays silent on first input. Check sound in ordinary flight.

Native acceptance remains open. The timed software heap and terrain
misses above still stand. Next, collect matching reports on the
Mac, integrated graphics, iPhone and iPad.

## December 17 · Autopilot candidate

The owner asked for a complete autopilot. Press `Y`, or choose
Autopilot in the HUD or the Maps menu. Pick one of eight programs,
read the quote, and engage. Steer or press Disengage to take over.

The lead wrote the contracts and shared helpers first. Seven builders
then worked in parallel on separate files, each on its own Boat sandbox
with a finite lease. Two agents proved the programs in headless real
flight. One drove the real game in Chromium and WebKit. AP-R1 approved.

Real flights through the game's own actions, clock, pilot, guidance and
n-body stepper, from the opening orbit unless stated:

| Journey | Wait, flight | Δv quoted → used | Ends in |
| --- | --- | --- | --- |
| Earth → Moon | 9.5 d, 5.1 d | 3,952 → 3,904 | 107 km orbit |
| Moon → Earth, full tank | 5.7 d, 4.9 d | 3,940 → 3,897 | 384 km circle |
| Earth → Mars | 230 d, 192 d | 6,118 → 6,094 | 210 × 1,854 km |
| Earth → Venus | 117 d, 137 d | 6,118 → 6,094 | 386 × 7,341 km |
| Ganymede → Callisto | 12.4 d, 5.4 d | 1,993 → 1,990 | 146 km |
| Titan → Saturn | 11.5 d, 3.2 d | 6,118 → 6,092 | 3,496 × 153,221 km |
| Altitude 400 → 2,000 km | minutes | 780 → 771 | circular |
| Moon descent, hover, climb | about an hour | 3,809 quoted | 250 m ± 0.3 m |

Checks at that point: typecheck, lint, format and build passed.
Vitest 221 files, 2,093 passed, two skips (main 205 files, 1,729 passed,
two skips). The full Chromium Playwright suite passed 120 of 120. The
autopilot specs passed on Chromium and WebKit. Burns stay at 1× and take
up to 90 s to align. Hover never lands. See the
[handoff](tasks/ops/autopilot/HANDOFF.md).

On December 18 a council of three models reviewed it in 13 rounds, with
fixes after each. The last scores were 9.6, 9.5 and 9.2 out of 10. The fixes
for round 13 were checked by the lead and not scored again. The candidate now
has 220 test files with 2,118 passed and two skips, and 120 of 120 in the full
Chromium suite. One
supervised GPU profile on RunPod cost $0.033.

## 2026-12-19 · Flight performance

Six parallel builders and the lead worked from `1d4c8030`.
The [task card](tasks/ops/perf50.md) assigns the sandboxes and scopes.
Five paired physics runs measured median speedups of 61.3× for Earth
forecasts and 90.5× for forecasts with a planned burn. Numerical flight
at normal speed improved 1.19×. On the first integration, 24 focused
Chromium journeys passed. With the clock held, five pairs of production
flight images matched exactly in Chromium WebGL2 and WebGPU on desktop
and phone sizes and in WebKit at phone size. These are software runs.

On `04c408be` the three-pair software bench measured 2.07 to 3.41
submitted frames/s on High and 4.64 to 7.52 on Low. The median time
from submission to observing the GPU fence fell by factors of 42.8
and 41.7 respectively. One baseline planner run timed out. Both sides
of that Low pair were repeated. Five desktop engines passed cold-load
delivery checks. Chromium, Chrome and WebKit each passed 121 tests.
Opus approved the physics, navigation, terrain and streaming scopes.
The renderer review found two queue defects. The first RTX 4090 pair
also showed missed draws during fast flight. The new candidate revises
the queue, reuses Earth programs and starts work on edits within the
human input handler.

### Follow-up on the production build

The reviewers approved the revised queue and the timing corrections.
Late catalogue delivery on a phone then exposed a startup failure.
One hidden cockpit view staged the star tables without drawing. Changing
cameras before drawing could exceed the next upload budget. `a21004c4`
completed each preparation in its own pose. Six delayed cases up to
7.5 seconds passed with at most 950,272 of 1,048,576 bytes uploaded.
The ten-minute Chrome software check still exceeded its heap limits on
both the original game and that revision.

Comparing all the flight code revealed a slowdown missed by the isolated
autopilot test. The Moon transfer took 2.15 seconds of CPU-driven play,
up from 1.62 seconds. Profiling showed extra time in frame translations.
On `c9b0e492` the first vector starts the compensated sum. Comparisons
against the original matched in all 58,320 frame pairs. In seven runs
per route, all 28 complete transfers improved, with 1.15–1.36× median
gains. Earth-orbit forecasts improved 68.51× and forecasts with a burn
93.97× across five runs. Type checking, lint, formatting, asset checks
and 2,177 unit tests passed with two skipped. See the
[performance handoff](tasks/ops/perf50/HANDOFF.md) for scope and methods.

### Flight and input on c9b0e492

The final Opus 5.5 High review approved the runtime and one replacement
GPU comparison. All 60 scripted flights finished with thrust off at 1×.
From navigation through an engine burn, both camera changes, a chart
visit, pause and resume, all 24 Chromium pairs improved. Median wall
time improved by factors of 1.16–2.71×. Compact WebKit held at 3.31 s.
Timing just the controls after flight became active, the same Chromium
pairs improved 1.25–5.80×. WebGL2 High took 779 ms, down from 4,518 ms.
All 80 cold starts passed the delivery test. The updated build used
8,405 more bytes at the median in each browser.

During nine burn edits in Chromium with SwiftShader, median time from Apply
to an enabled Execute fell from 456 to 4.105 ms on High and 364 to
2.81 ms on Low. Completed frames per second increased by factors of
1.30–1.53× across the two software drivers. On Chrome with llvmpipe
the compact ignition took 177 ms, up from 170 ms. There is no measured
50× increase in whole-game speed.

The final Chromium and HTTP suite passed 127 tests. Chrome and WebKit
each passed 121. Five controlled orbit images and four lunar terrain
captures matched the originals byte for byte. The ten-minute software
heap check still failed, at 2.546% growth versus 3.841% in the original
and a 2% limit. The physical device work and M8 remain open.

Another 24 visits tested the whole edit session from a fresh load. In
six pairs per preset, the time through the ninth verified edit fell
from 24.31 to 3.57 s on High and 7.07 to 4.01 s on Low. These times
include field entry and automation. The separate control timings
measure how quickly the application enabled the next action.

### RTX 4090 comparison

The original and `c9b0e492` both drew in every measured interval
within the two burns and the cutoff. The median interval was
16.665 ms on both. The update deferred three opening callbacks while
the first visible frame finished. Its longest first-burn gap fell
from 267 to 200 ms. The median full-detail GPU timer rose from 1.05
to 2.11 ms. This was one original-first comparison in WebGL2 at
2560 × 1440. The hardware and Observatory receipts passed independent
checks, and both temporary Pods were deleted.
The [settled bills](ops/RUNPOD.md#flight-performance--19-december-2026)
for the two comparisons totalled $0.065180220990441740. A fresh audit
at 11:20 UTC verified $0.185914321918971835 across all nine paid jobs.

### Endurance and Observatory

The ten-minute failures prompted a longer diagnostic. Both games
released 242,659,363 graphics bytes at the 23rd measured return from
the Observatory as Earth left view. The fixed graphics count check
stopped both runs. A separate copy recorded failures and continued
to 30 minutes. Both flights finished with one canvas, two workers,
one live context and no page errors. Both failed the early heap check.
The first two windows exceeded the slope limit on the update. The
third included the Earth eviction. The stock tests are unchanged.

Eight alternating pairs of short flights showed faster back-to-back
visits in every pair. Taking the median after three warmups, the time
for the cameras, black hole, Sun and return checks fell from 1.50 to
1.39 s. The longer flights with the original first showed a slowdown,
from 1.71 to 2.08 s on the 30-minute route.
On a different worker with the update first, the same route took
1.507 s on the original and 1.494 s on the update. Time inside the
Observatory was nearly identical. Both builds again missed the first
heap window and the graphics counts changed at the same point. There
is no consistent gain on long Observatory visits.

### 19 December 2026 · Whole game performance

Six teams worked on [the second pass](tasks/ops/whole-game.md).
The integrated build `2af85fdd` retains the original physics rate,
visual settings and content. A short display stall can now leave the
flight controls and simulation running. A display freeze stops those
interim updates after one second. The release still requires the
existing memory and native device checks.

The [flight comparisons](tasks/ops/whole-game/HANDOFF.md) use
`1d4c8030` as the original and `c9b0e492` as the previous version.
The five ordinary routes ran 1.74–3.95× faster than the original.
The 10 ms polling cross-check on a second worker measured
1.51–5.18× against the original and 1.22–2.95× against the previous
build. It finished sooner in 14 of 15 blocks against the previous build.
With six graphics completions the routes ran 1.48–8.61× faster.
Sustained WebGL2 throughput rose 1.46–1.65× on software graphics.
The latest change to that throughput is within the observed spread.
The 50× target remains open for the whole game.

The updated build ran near 60 ticks per second, dropping no time
during 15 measured burns. WebGPU submitted fewer frames at both
presets than the previous build. WebGL2 High resume took longer by
median. The build, lint, format, 2,206 unit tests and 372 browser
tests passed. Two unit tests were skipped. The ten-minute Chrome
memory check **failed**. Heap growth was 2.352% and the fitted trend
was 0.367% per minute, above limits of 2% and 0.2% per minute.
The [review log](reviews/LOG.md) records the display correction,
measurement recheck, visual comparisons and review limitations.

## 2026-12-20 · Orbital light

The [reviewed game](docs/evidence/orbital-light/README.md) lights
the Skiff from the Sun and nearby worlds. Cloud shadows, the upper
atmosphere, glare and star visibility change during flight. The Moon,
Mars, Jupiter and Saturn have new Sandbox starts. Photograph pauses
the active journey and lets the pilot orbit, set exposure, hide the
ship and save a PNG. The [review log](reviews/LOG.md) records Opus
and Neon approval at `5deb2062`.

The [production checks](tasks/ops/orbital-light/HANDOFF.md) passed
2,269 unit tests with the lunar sweep and Earth detail checks and 390
end-to-end tests. The five-browser delivery check passed. Compared
with `5b9eecbe`, the WebGL2 software test completed 24.2% more
frames per second on High and 7.7% more on Low. High took 36 ms
longer to open. Both Low WebGL2 routes took longer from launch to
resume. A preview or distant Earth now needs 60 MiB less transfer
from the decoder.

The [RTX 4090 WebGL2 pair](tasks/ops/orbital-light/results/HARDWARE.md)
compared the original and `f92ccd5c` at 2560 × 1440. Median submission
intervals were 16.67 ms with 2× and 4× MSAA respectively. The single
pair cannot establish a hardware speedup. Native Apple measurements
remain open.

The ten-minute Chrome memory check remains open. On the approved
build it passed once and missed the slope on a second run. Growth
was 0.787% and 1.508%, with slopes of 0.178% and 0.301% per minute
against the 0.2% limit. The original failed both limits. The
[measurements](tasks/ops/orbital-light/results/endurance.csv)
retain all six runs without changing the acceptance test.

[G014](ops/RUNPOD.md) is settled. The two matching reads included
141.325 seconds of compute, $0.03493868187069893 in total and no
disk charge. The lead verified deletion and reconciled all ten paid
jobs and the G009 refusal. Lifetime spending was $0.220853003789670765.

### 20 December 2026 · Flight memory and Railway

The [stability work](tasks/ops/stability/HANDOFF.md) reproduced both
failures on `229ea1f6`. Rechecking the catalogue bytes without decoding
the full catalogue on a repeat station visit still missed the memory
limits. With the idle lookup tables retired, two fresh ten-minute Chrome
controls passed and both halves of a separate continuous flight passed.
The desktop and phone tests also verified that the closed Observatory
can release its optical sample and recover on the next visit.

The earlier build with the lookup change passed 2,272 unit tests,
390 browser tests and loopback HTTPS checks in Chromium, Chrome and
WebKit. The release probe checks the live Railway policy on both entry
points and the actual flight workers. Native Apple acceptance remains open.

Two later controls exposed a compact Earth map that was still live at
the first return to flight. At `5594ec9d` the paused flight can finish
those uploads behind the current globe. A further run at `967b0f52`
missed both heap limits. At `d95ed379`, the Observatory explicitly
disconnects its controls and releases the previous instrument and
renderer. All three fresh ten-minute controls passed on that build,
including on the machine with the earlier failure. No test timing,
sampling or acceptance limit changed. See the [trial record](tasks/ops/stability/endurance.csv).

The final production code passed 2,273 tests with the lunar sweep and
Earth detail checks enabled, 390 browser tests and five cold starts.
The first extended flight on this code was incomplete. After a stall,
two heap readings missed their slots. Two more 20-minute flights on
separate machines passed all four windows with no missed readings.
Each released the idle flight cache once. See the [handoff](tasks/ops/stability/HANDOFF.md)
for all results and limitations. The change at `cda97749` adds a
camera regression assertion only.

[ST-3](reviews/LOG.md) approved `751f759e` for release after independently
reproducing all 30 rows and checking the camera test. [PR 8](https://github.com/BrendanH18/thegreatunknown/pull/8)
merged as `be12888c` and passed the [main checks](https://github.com/BrendanH18/thegreatunknown/actions/runs/50610492308).
Railway served all five headers on both pages and fresh worker loads.
The public probe failed when the edge returned a 304 without those
headers on the star worker. Direct checks reproduced this on all four
workers. The follow-up keeps hashed workers in the browser cache.
ST-4 caught a missing-worker 404 that the proposed rule would also
have cached. The revised rule applies only to 2xx and 304 responses.
The public probe now checks both private caching and missing files.
ST-5 approved `a9e2ffda` for deployment with a live check of the
original worker URLs, including revalidation with both encodings.

[PR 9](https://github.com/BrendanH18/thegreatunknown/pull/9) passed all
eight checks and merged as `589e10ae`. The first complete public flight
on `be12888c` had 1.2629% heap growth and a 0.2023% per minute trend.
The trend exceeded the 0.2% limit. The follow-up at `d1257462` releases
the decoded catalogue on the existing idle deadline and retains the
verified compressed image for subsequent offline queries.
Three ten-minute controls passed with the original limits and all
1,800 readings on time. Both halves of a continuous 20-minute flight
also passed, including the second window entirely after retirement.
See the [test record](tasks/ops/stability/HANDOFF.md) for the paired
heap snapshots and offline recovery checks.
ST-6 approved `c404111b` and identified two missing lifetime checks.
The added test catches both a retained observation-only record and a
compressed image left in the disposed store. All 2,276 expanded tests
passed with this check. The game and endurance driver did not change.

ST-7 approved `d6f9423b`. After the review found intermittent false
failures when tests ran out of order, `1b948b7a` let the lifetime test
wait up to five turns for V8. Eight shuffled runs passed, both leaks
still failed as expected and all 2,276 expanded tests passed again.

Railway deployed `589e10ae` after the [main checks](https://github.com/BrendanH18/thegreatunknown/actions/runs/50620539302).
Once the old uncompressed cache entries expired, both public pages
and all four original worker URLs passed the live policy checks on
200 and 304. Chrome confirmed shared memory on both pages. A flight
with this hosting change and the earlier game code passed at −0.1868%
heap change and +0.1051% per minute. Keep the previous miss in the
record. The catalogue change still needs its own public flights.

## 2026-12-20 · Player accounts and cloud saves

[thegreatunknown.space](https://thegreatunknown.space) is live on the
existing Railway deployment. The [old address](https://thegreatunknown.up.railway.app)
also works. Leave it accessible for guest exports. Cloudflare hosts DNS.

Added optional Clerk accounts, separate local archives, verified JSON
imports and a persistent upload queue for manual saves. Conflicting
flights need a player choice. A device can undo its last transfer, and
each account can restore up to three versions per mode. Railway PostgreSQL
holds the catalog and a private bucket holds compressed flights. Signed
Clerk deletion events retire cloud saves and queue their removal.

Boat passed 2,277 unit tests and all 402 HTTP and browser checks. The
two-device transfer also passed in Firefox and Edge. The [task
handoff](tasks/ops/player-accounts/HANDOFF.md) records the setup, screens
and limitations. Production still uses browser-only saves. See the
[release guide](ops/PLAYER-ACCOUNTS.md) before enabling accounts.

The owner approved Railway storage and deployment after staging. Production
has private PostgreSQL and `FlightSaves`. The owner created an empty `Dev`
environment. Its test app has separate storage. The combined build with
`b8172eb3` passed 2,286 unit checks, 24 focused HTTP and browser tests
and loopback HTTPS on Boat. Railway runs the Node host and a private
storage check from [railway.json](railway.json) for the candidate.

The owner approved `sfw@2.0.6` for fresh Railway builds. The pinned
Dev release `921067ad` passed real PostgreSQL and bucket write, read
and deletion checks. Chrome verified both entry points, including
worker validation on HTTP 304. A guest export from the original Railway
host loaded in Dev and round-tripped byte for byte without account traffic.

Dev `1d39ff17` also passed the hosted isolation, guest route and storage
checks. The integrated browser suite passed all 402 tests with one
rerun after restoring Git metadata in the test directory. The additional
warm-cache check verified nine conditional responses. Production's first
step is guest transfer support. Account activation still requires Clerk
verification. See the [handoff](tasks/ops/player-accounts/HANDOFF.md).

CodeQL identified a large allocation based on the declared upload size.
The API now hashes and compresses incoming data incrementally. All 2,289
unit tests passed. A signed 128 MiB loopback transfer with PostgreSQL
returned the original digest.

The owner saved a flight on Railway Dev with a real Clerk session.
Three authenticated uploads returned HTTP 200. The private test bucket
contained three objects. The flight menu now distinguishes a committed
device save from cloud confirmation for that revision. The public game
description and privacy policy are available in the candidate without
Clerk, scripts or an account.

The owner deleted the Dev account. Railway accepted the signed Clerk
event with HTTP 204. The save catalog went from one slot to zero.
Cleanup removed the three private objects and emptied the queue.
Local browser copies remain on their devices.

The [homepage](tasks/ops/player-accounts/homepage/HANDOFF.md) now offers
guest and account entry at `/`. The game opens at `/play` and the old
Railway root still launches the game. **Account** in the dashboard and
**Flights → Account & saves** open the same panel. Players can manage
their profile in a new tab while the flight stays paused.

Dev `935b24ab` passed hosted flight and self-test isolation checks.
Chrome and WebKit showed the email, Google and GitHub options, and
rejected unsigned webhook requests. Cold starts and account transfers
passed on five browser configurations. The owner configured both
production Clerk variables. The old static revision lacked the Node
start command needed to rebuild with the new production settings, so
Railway kept serving the previous healthy build. The candidate supplies
that command. The guest-only switch keeps the first rollout independent
of sign-in while preserving the credentials.

Rehearsed both release steps on Dev at `f56c5799`. Both private storage
checks passed. The original guest export survived a round trip. Google
and GitHub both generated the expected authorization requests with
Clerk's development callback. The browser stopped before provider login.

The [account review](reviews/LOG.md) covered stalled downloads, failures
when fetching signing keys, restoring after a history refresh and signing
out when the device remembers a different pilot. Regression checks cover
the four corrections in the server and browser.

The [homepage](tasks/ops/player-accounts/homepage/HANDOFF.md) keeps
the opening scene and leads with sign-in for new visitors. In-game
views of the planner, atmospheric return, atlas and Observatory show
what to do after launch. Returning pilots get **Continue playing**.
New accounts and guests share the optional
[first flight lesson](tasks/ops/player-accounts/HANDOFF.md#first-flight).
It follows actual flight events from the first scan to comparing a
measured orbit with the plan. The player controls thrust and saving.
An interrupted guest tutorial leaves the in-flight invitation available.
The storage fallback test keeps both web storage APIs and IndexedDB
unavailable from the account page through the first survey prompt.

The homepage split also affected [Earth Return](README.md#flight-guides).
The end screen, Fresh orbit and transfer recovery now preserve the game
path and query. The phone-sized flight test landed, lifted off, held
the pads 20.02 m above the terrain and restarted into orbit.
See the [route checks](tasks/ops/player-accounts/HANDOFF.md#earth-return).

The [parallel workflow](tasks/ops/player-accounts/HANDOFF.md#parallel-checks)
splits browser tests by project. The first run stopped three jobs during
firewall startup. The owner retired the launcher for this project.
CI, Boat and Railway now use the package managers directly. Both Socket
GitHub checks remain enabled.

## 2026-12-20 · Accounts in production

[PR #14](https://github.com/BrendanH18/thegreatunknown/pull/14)
passed 18 checks. All nine checks on the squash merge `ee964db0`
passed too. The [release](tasks/ops/player-accounts/HANDOFF.md#production-verification)
serves the introduction, sign-in, guest onboarding and game on
thegreatunknown.space. The old Railway address remains a guest origin
for visiting and exporting local flights.

The first [gameplay expansion](tasks/expansion/landing.md) adds contact
and a paid ascent to the ordinary flight loop. It uses the same terrain,
propellant and elapsed time as the orbit above it.

## 2026-12-20 · Manual landing and ascent

The [pilot guide](README.md#flight-guides) covers a sunlit start or custom
coordinates, powered descent and return to orbit. The real 104 km lunar
round trip lands on the actual gear and reaches a bound orbit on the
same tank. A separate manual test flies every metre of the 25 m approach.
The [handoff](tasks/expansion/landing/HANDOFF.md) records coverage and
physical limits. The two [review findings](reviews/LOG.md) involved cloud
admission for v4 and pre-contact network failure.

Opus approved both corrections. The subsequent PR review covered
lighting from the cockpit, the pilot's explicit choice of camera bearing,
late terrain errors and a skipped retry while paused. The browser
regression checks the return of the landing gear with the clock stopped.

On Railway Dev, stable Chrome remembered a rejected import even after
the game retried it. The build now supplies the exact asset for a new
request. A separate paused-camera issue prevented reuse of the backdrop
at some hover positions. Both have browser and focused regression coverage.

## 2026-12-21 · Landing release and expeditions

PR #15 merged at `de23a79e`. Its tree matches the approved `e0154b5d`.
The final Railway Dev run recovered from a gear interruption, landed,
saved, restored in a phone-sized touch browser and lifted off.
All nine jobs on main passed, including a retry after the package
repository refused a WebKit setup request. The [release checks](tasks/expansion/landing/HANDOFF.md#production-verification)
confirmed `de23a79e` on both public addresses, a successful storage probe
and four live landing journeys on the primary site.
The [next stage](tasks/expansion/field.md) adds a pilot on foot and a
persistent field log.

The walking solver follows the rotating ground. Returning within 8.5 m
allows boarding. A radio link limits the walk to 1 km and field samples
remain in a flight log on the next launch. Opus approved the v5 save
migration at `630dd928`. Older slots keep their original bytes and
cloud history until an explicit save.

The integrated excursion and orbital field log passed FE-2 through
FE-4. A follow-up separates recorded stakes from the survey route.
Moving a landing six metres can create fresh sites while retaining
the previous outcrop at its saved coordinates.

## 21 December 2026 · Orbital ports

PR #16 merged at `097d4c42`, identical to the approved `45cbb710`
tree. [FE-5](reviews/LOG.md#surface-expeditions--fe-5--21-december-2026)
confirmed the return to a previous field site. The next
[stage](tasks/expansion/stations.md) adds moving stations, docking,
a fitting bay and flight record v6.

Five stations now fly repeatable two-body orbits. The rotating berth,
docking history, fitted equipment, previous excursions and survey
history travel together. The flight guide in the README covers the
approach and manual controls. OP-3 through OP-5 approved the integrated
save, control and visual paths. The follow-up at `8a11a25c` passed all
2,415 tests with PostgreSQL, Earth detail and the correction sweep.
See [station evidence](tasks/expansion/stations/HANDOFF.md).

## 21 December 2026 · Flight assignments and return surveys

PR #17 merged at `9b4c9b37` with the reviewed `b7ba2db7` tree and
18 passing checks. Production deployment `3be4334d` passed the storage
probe and both Railway and custom-domain checks. A guest docked at
Meridian, refitted, saved, restored the berth on a phone viewport and
departed on the deployed service.

The [fourth expansion stage](tasks/expansion/missions.md) connects nine
assignments, return routes, six ranks and ship markings. The flight record
is now v7. Version 3 through 6 saves start with an empty ledger. A repeated
survey uses the normal scanner and leaves the discovery income unchanged.
The homepage includes two more real flight views of walking and docking.

[Opus review](reviews/LOG.md#flight-assignments--ms-1--21-december-2026)
covered the archive, tracker, controls, routes and powered departure.
The journey tests fly two lunar expeditions with a refuelling stop.
A second route starts in Sol Campaign, flies from Meridian to Far Lantern
and delivers a lunar sample with the original engine. The
[mission handoff](tasks/expansion/missions/HANDOFF.md) describes the
checks, limits and controls.

Opus MS-6 approved `575755f0`. All 2,526 tests passed with PostgreSQL,
the Earth detail asset and the correction sweep. Follow-up flight testing
found that the default Earth practice landing could leave too little fuel
for open space. The added regression takes two samples on Earth and
makes two paid jumps to regain orbit. New practice starts there carry
16,000 kg. Saved flights and campaign starts keep their previous balances.

MS-7 approved the Earth return at `959b8dbb`. All 2,528 tests and the
five desktop browser delivery checks passed. The next Chrome flight
exposed a missing reminder during launch. The landing instruments now
show the assignment while they cover the usual objective. A restored
field excursion checks the hint again upon boarding on a phone.

The follow-up at `b6064bd6` passed the same 2,528 tests, 36 landing
panel cases and three browser field journeys. A Chrome flight reached
open space with two Earth samples and jumped to Ran. The player had
never scanned Earth, so the mission lacked the shortcut to Sol.
The resolver now verifies the assignment's world alongside discoveries.
An unscanned berth or landing provides directions without granting
Return signal, data or merit.

MS-7 approved the route fix at `a888120d`. All 2,530 tests passed
with PostgreSQL. The Earth practice flight in Chrome reached 125.8 km
with 742 kg remaining, jumped to Ran, used **Find Sol in Galaxy**,
flew back and filed Ground truth for four merit. Railway Dev served
the reviewed revision and passed its private storage probe. A WebKit
rerun exposed a missed Galaxy shortcut immediately after closing
Missions. The dialog now releases keyboard focus in the same action.

Opus rechecked and approved `5d056130`. All 2,530 tests and six
hosted journeys passed. On Railway Dev a manually powered descent from
25 m over the Moon reached stable support. The saved flight reopened
on the surface and launched. A guest archive created at Meridian on
the live v6 release kept its digest when loaded on the v7 build.
One explicit save advanced the revision once, preserving the calls,
berth, Cobalt finish and Spectrometer.

The review follow-up covers delayed scan observations, station index
bounds, changing mission instructions on foot and free flight after
gear recovery. A second Earth flight exposed a search box that could
accept Enter while the first list of stars was still loading. The filter
now waits for those results. The surface journey passed in Chrome,
Chromium and WebKit, including the walking instructions and a second
device restore. The two panel suites passed 38 cases.
The delayed catalogue and both mission route cases passed across all
three browsers on rerun. One WebKit process exited before creating a
page on the first run.

MS-7 approved `c3fbfe49`. All five browser delivery checks passed,
with a maximum of 3,613,113 bytes. Railway Dev passed the storage probe,
six guest flight journeys and both homepage sizes. In the full Boat
suite, 2,532 tests passed and one stock lunar delivery stopped at an
uneven site. The test now fixes the timing of planning slices and
covers the recovery. The pilot sets 1 m/s east for five seconds and
zeroes the rates. The site must read clear before descent. The
delivery returned to Far Lantern with 865 kg left. The hover message
now points pilots to Rate. All 38 landing pilot and journey tests passed.

MS-7 approved the final lunar recovery at `9d701508`. All 2,533 Boat
tests and all 18 PR checks passed. The merged tree `4b9b4c82` is
identical. Railway production deployment `1d0135cb` passed the private
object write, read and removal probe. Both hostnames passed their
startup and isolation checks, including the original Railway root.
The primary site offered Google, GitHub and email login. Checks used
fresh guests and a separate test identity for account transfers.

### 21 December 2026 · Launch page and cockpit

The live mission release passed six gameplay journeys on Railway.
The Moon pilot landed by hand, saved on the pads, reopened and
launched. Another pilot took two samples on Earth, climbed past
120 km, jumped away and returned to orbit to file Ground truth.

[Launch checks](tasks/expansion/launch/HANDOFF.md) cover the four
gameplay captures, playable mode cards, optional Sol lesson and
flight instruments. LP-R1 and LP-R2 approved `bb77f3e3`. All 2,536
tests passed on Boat, including the Postgres tests, detailed Earth
data and lunar and correction sweeps. Five cold starts passed, with
a largest transfer of 3,614,170 bytes.

Railway Dev `a34278b3` passed the private storage check. Each mode
opened the requested flight by keyboard and touch. Both homepage
sign-in actions, public provider choices, the guest path, the device
lab and all six hosted journeys passed. A final layout change keeps
the cloud icon beside its label on phones.

LP-R3 approved the follow-up at `debf4116`. The final build passed
all 2,536 tests, the notices check, local HTTPS and cold delivery
in Chromium, Chrome, Edge, Firefox and WebKit. The largest response
total was 3,614,165 bytes. The launch page and account checks passed
27 cases in Chromium, Chrome and WebKit with the new stylesheet.
The [Dev screenshots](tasks/expansion/launch/HANDOFF.md#captures-from-railway-dev)
show the modes, first flight, phone, cockpit and planner on that build.

Both launch documents now include the Earth share card and the
standalone app manifest. The Boat release host passed 29 tests,
20 browser and HTTP cases, local HTTPS and five cold starts. Chrome
installed the game from the address bar and opened `/play` in a
separate window. The flight retained isolation and made no account
requests in the fresh profile.

LP-R4 approved `70cb3aab`. The full Boat run passed 2,538 tests,
the build and five cold starts. A guest flight saved and reloaded
across launches of the installed app on Railway Dev `f754ccfa`.
The reviewer raised the phone status bar as a risk. A simulated
59 px top inset exposed covered links on the introduction. The
follow-up protects homepage navigation in portrait and landscape.

LP-R5 approved the final app revision `9429818c`. Boat passed
2,538 tests across 261 files and 47 focused browser and HTTP checks.
Five cold starts passed with a largest transfer of 3,619,923 bytes.
On Railway Dev `72d86611`, the private storage check passed, the
homepage cleared the simulated status bar and all five footer links
cleared the bottom inset. The installed game could load a flight
saved in a normal Chrome tab in the same profile.

The Rates page now responds to temperature changes even when heat
flow and pressure stay constant. The regression failed on the earlier
layout. All 18 entry instrument cases passed on the corrected build.

## 2026-12-21 · Public launch and location links

Railway released the homepage and flight update at `7bd0cfba` after
all 18 checks passed on `68de5f4f`. The production private save check
succeeded. The root guest tutorial, replay, public entry points and
worker isolation passed on the deployed build. Both hosts returned
the standalone manifest and three icons. On the custom domain, Chrome
verified Rates and local saving at 390 × 844 and 1280 × 800 with no
guest account requests or page errors.

The location work covers fresh Sandbox orbits and approaches, standalone
Observatory targets, short copy feedback and manual copying. The first
integrated check passed 135 focused tests. Playwright verified that a
linked lunar approach, unknown primary, water site and mixed query left
the original Sol save intact, including a signed-in fixture's cloud copy.
Loading a second Sandbox link preserved the first slot. Its assisted
home could be loaded and shared again.

SP-R1 approved the integration at `668780d5`. The full rerun passed
2,549 tests with both flight sweeps, the Earth table and PostgreSQL.
All five browsers met the initial transfer budget. The clipboard and
indexing checks passed in Chromium, Chrome and WebKit. A transient
graphics failure on a valid link now offers an explicit retry at the
requested spot. The old build reproduced the failure in Chrome. All
three browsers passed the corrected retry and approach cases.

On Railway Dev, a controlled descent at seed 42, World 1, 0° N 2° E
reached uneven ground as the gear settled. The centre reading alone
missed the hazard. Explicit approaches and Copy link now check the
surrounding footprints on a slope. At 3° E the skiff landed, shared
the site, reopened the approach and restored the parked flight. A
separate Chrome regression reproduced a rejected mixed link turning
into a Sandbox flight on reload. Mode and briefing cleanup now clears
rejected location keys while retaining unrelated URL options.

SP-R2 approved `53a36964`. All 18 PR checks and the main branch
workflow passed. Railway deployed the matching tree at `e633e2bf`
and verified a private write, read and removal. On production Chrome
checked isolation, the manifest and the icons on both hosts. The
custom domain served the canonical links, sitemap and crawl policy.
The Saturn orbit and lunar approach copied through the native clipboard. On
World 1 the rejected site and mixed URL kept the earlier Sol save. The
skiff landed at the clear site and the parked save loaded again after a
fresh shared approach. The phone Observatory shared the black hole and
Sun. No guest account requests or unhandled errors occurred.

## 2026-12-21 · Optional crash reports

The public policy now explains the independent operator's support
contact, sign-in and hosting providers, local and account copies,
retention, access, revocation and deletion. The contact link stays on
the script-free notice. The lead checked published provider retention
periods and verified the production database had no scheduled backups.

On Boat `bx_6bgamkwe`, the 2,558-test run included PostgreSQL 16, both
flight sweeps and the Earth table. Synthetic reports retained build
and code references, with no raw exception text or pilot data. The
browser could save when the SDK was unavailable. Retry recovered an
imagery failure even when reporting was also offline. CR-R1 approved
`886ed9ff`. Both configured and disabled starts stayed below the
15 MB allowance in five browsers. On Railway Dev the lead checked
the Clerk library, guest lesson, worker isolation, private storage,
public pages, location links and a parked flight. Production
credentials stayed out of Dev and out of the test fixtures.

CR-R2 approved `9e53b0ee` with the handled startup label and the
clarification about network metadata. All 2,558 tests and 24
reporting, notice and indexing browser checks passed. Railway Dev
`48210c17` verified private storage, guest onboarding and isolation.
Five cold starts with a synthetic project measured 3,659,131 bytes
at most. In the same browsers with no DSN the maximum was 3,622,686
bytes. The browser envelope tests required IP inference to be off.
The receiver was intercepted before any report could reach Sentry.

CR-R3 approved `0791d3f7` after the lead reproduced a lost script
location and a lost storage error. A full timing buffer no longer
hides modules loaded later in the flight. Storage errors still reach
the reporter when the client has left. Cancelled uploads and downloads
stay local. A loopback HTTPS receiver verified the two-second timeout,
redirect refusal and response cancellation.

All 2,559 tests passed with PostgreSQL 16 and both flight sweeps.
Chromium and Chrome passed the browser cases. After one WebKit
startup crash, two isolated WebKit runs passed all eight cases each.
The largest initial transfer across five browsers was under 3.7 MB
with or without reporting. The production-only startup recipe now
includes the shared reporting module and passed on Boat.

## 2026-12-21 · Flight camera and Settings

Recenter camera sits beside Change view. A tap, the remappable `0` key or
a double-click on the flight view clears camera offsets and target framing.
The current view and flight target stay selected. Settings now uses the
same sliders in the toolbar and dialog.

On Boat, desktop and phone pilots brought Saturn back into view and
repeated the action after swapping keys. A lunar approach returned to
the same frame at a fixed simulation time with the landing controls
unchanged. Compact checks cover the lesson, speaker, burn controls and
held thrust. See the [camera handoff](tasks/expansion/camera/HANDOFF.md).

## 2026-12-21 · Galaxy Atlas and jump fuel

The Atlas opens on **Can visit**. View-only stars keep their details
without a fuel quote. **Review jump** can prepare a paused or warped
flight and explains any remaining restriction. Orbit and Autopilot show
the risk to a jump reserve before the pilot commits. The
[flight checks](tasks/expansion/atlas-jump/HANDOFF.md) include a paid
jump from The Great Unknown to Sol and a Mars transfer on a phone.

## 2026-12-21 · Registration and first flight

The [homepage](tasks/ops/player-accounts/homepage/HANDOFF.md) offers
registration at both launch points and sign-in in the header. Chrome
and WebKit kept a typed test address when switching Clerk forms and using
Back and Forward. New pilots can start the tutorial or fly independently
from one briefing. A returning pilot can continue with one click.

## 2026-12-21 · Flight sound, missions and refits

Silent flight now leaves a speaker beside Pause on desktop. Pilots can
enable sound from Settings, search for a renamed world by its catalogue
name and open Flights from a station refit. A Chromium pilot restored
the cobalt ship and its spectrometer on a phone, then departed Meridian.
See the [flight controls handoff](tasks/expansion/flight-ui/HANDOFF.md).

## 2026-12-21 · Flight controls and recovery

Chromium and WebKit pilots restarted a failed Mars practice flight at
the same site and loaded a saved Sol orbit from the recovery card. A
Chromium pilot used remapped controls on foot and at Meridian. The first
lesson now hands off to a Moon transfer quote while keeping the manual
course available. See the [verification notes](tasks/expansion/flight-controls/HANDOFF.md).

## 2026-12-21 · Flight resume and recovery

Ordinary entry resumes a guest or pilot save and offers a choice for
recovery, cloud restores and ambiguous dates. Manual save descriptions
use the ship's location, survey count and local calendar. Boat browser
checks covered a lost graphics context, a phone landing and takeoff,
docking at Meridian and a round trip to a binary system. They also
covered interrupted writes, competing tabs, guest imports and keeping a
shared flight after a manual save. The flight end screen describes the
selected save and retry uses the recovered launch site. See the
[resume handoff](tasks/ops/player-accounts/resume/HANDOFF.md).

## 2026-12-22 · Pre-launch checks

The sound controls and landing steering keys have separate space on
phones. Flight ended offers local recovery, and trying the launch again
protects the prior checkpoint. Confirmed Earth Return restarts leave
the saved or shared orbit. Guests return to their own archive and a
remembered pilot can sign in again when a cloud session expires.

The configured introduction explains cloud saves under the first launch
buttons. A short landscape briefing keeps both choices visible. The
Flights menu shows Earth Return in Sol and indicates when more choices
are available. Repeat visits reuse public images and flight models.
See the [pre-launch checks and captures](tasks/ops/prelaunch/HANDOFF.md).

## 2026-12-22 · Faster continuous integration

All 19 [Checks jobs](https://github.com/BrendanH18/thegreatunknown/actions/runs/51130233076)
passed in 10m 56s on standard GitHub runners. The original source tree
took [33m 43s](https://github.com/BrendanH18/thegreatunknown/actions/runs/51008486964)
and the recent main median was 28m 51s. The suite adds 82 passing cases,
including concurrent saves, lunar transfers, display sizing and Firefox
sound recovery. Combined runner time rose from 95m 30s to 105m 49s. See the
[timing and coverage notes](tasks/ops/ci-halftime/HANDOFF.md).

## 2026-12-24 · Search and the first orbit

The game document now requests `noindex` while remaining available to
crawlers, shared links and installed apps. The sitemap lists only the
introduction and privacy page. Google processes the change on recrawl.

Direct first visits and homepage guest launches share the flight
briefing. Pilots can correct a single draft value, check the predicted
height, fly the verified burn with or without opening its review and
compare the measured result. After an abort, the pilot keeps control of
the plan. See the [first orbit checks](tasks/ops/first-orbit-search/HANDOFF.md).

The launch follow-up keeps the selected lesson through a failed Earth
download. A save made in a second tab while the briefing is open remains
available for the next ordinary entry without taking over this flight.
WebKit reused the previous launch's code in the first retry test. The
test now leaves that document and verifies a new download was attempted.

## 2026-12-26 · Public release verification

Railway deployed `4ece3832` after all 20 Checks jobs passed. Both public
addresses passed the hosted verification. A guest saved a Sol flight,
opened a shared lunar approach, continued the original flight and
launched both other modes without replacing that save.

Candidate `9bd2f9ac` keeps Restart and Return to menu from repeating the
first-flight briefing after Earth Return. A pilot switching to guest now
gets the guest's own lesson and save choices across browsers. Opus 5.5
High approved the patch in PRR-R1. The full flight on a simulated phone
landed, took off, held at 20.02 metres and restarted. See the
[release checks and captures](tasks/ops/public-release/HANDOFF.md).
M8 remains open for build-specific native device evidence.

## 2026-12-26 · Earth Return and save repairs

Earth Return could not start after #15 bundled Rapier into its forecast.
Behind that, Meridian's fender stopped the first burn from #17 on. The
return now clears the station with its jets and flies to a supported
landing again. Checks fly it through the deorbit burn on every change.

A source audit of `7b29d3fb` also found faults in saves and controls.
Recover refuses a checkpoint that another tab has replaced or cleared.
Delayed autosaves can no longer replace newer ones, and an old cloud
version asks before replacing the latest. Cut stops a planned burn.
Thrust and Cut answer click-only input. Atlas panels follow the
colour-safe setting and Earth Return follows Reduce motion.

## 2026-12-26 · Night view

Pilots landing in darkness can turn on **Night view** in the surface
flight panel. It draws the ground's relief with range rings below the
ship and works on every world with a surface, including Earth. Browser
checks use it over Mercury's night side in Chromium and WebKit. Frame
times on real graphics hardware are still to be measured.

## 2026-12-26 · Automatic flight saves

Guest flights save in the browser. Signed-in pilots get a verified local
copy and automatic cloud sync, including retries after going offline.
There is no Save button, save shortcut or exit prompt. The game keeps
the last safe flight through a loss, restores interrupted edits and
protects against a second tab writing over newer progress.

**Transfer browser flights** appears at registration, in account settings
and in the game. It checks all three modes, backups and interrupted
flights. The original guest flights stay on the device. A pilot can
continue after transfer or start the tutorial. File import and export
remain available for backups and the old Railway address.

The original device date now determines resume order across modes,
including when a transfer partially succeeds and retries later. During
slow uploads the device keeps saving. The next routine cloud update
coalesces those changes, while a pause or milestone can flush them sooner.

Gemini Neon and Claude Opus 5.5 approved the integrated changes.
The [integration report](tasks/ops/autosave/HANDOFF.md) includes
the browser and database checks, screenshots and release limits.

## 2026-12-27 · Whole-game verification

Reproduced the guest reload failure from the checks on `565a4a67`.
The game now recognises an interrupted save that completed on that
page while keeping a real conflict between tabs visible. Rejected
locations stay in preview until the pilot flies. A coasting pilot sees
that autopilot will be off after reload.

Verified physical restoration before accepting an imported flight.
Damaged orbits, landings, walks, berths and burns no longer displace
a playable slot. When an old build already accepted one, the first
replacement edit protects the earlier backup and preserves the damaged
original. The same protection applies if checking the old landing needs
terrain that cannot load within four seconds. Chromium, Chrome, WebKit,
Firefox and Edge saved the new target offline, kept the docked backup,
exported the previous landing as exact JSON and reopened it after
reconnecting. All five also saved during a stalled download.

The same problem was reproducible when a valid Moon landing replaced
a damaged berth. Importing a file and transferring a guest save now
keep the last playable walk in the backup slot. A different file in
the preservation slot stops the write without changing any rows.

The revised game passed all 2,603 tests in 269 files and 61 Chromium
journeys against PostgreSQL 16. In the three release browser projects
821 checks passed with 19 planned exclusions. The expanded Firefox
run still flags the edges of two adjacent time-warp controls, although
hit tests and the command passed. [V-R8](reviews/LOG.md#v-r8--preserved-flights)
approved the revised recovery, Moon landing check and transfer paths.
The custom domain and legacy Railway host still serve `678e2be5`.

The [long flight results](tasks/ops/game-verification/windows.csv) keep
endurance open. The latest ten-minute control exceeded the limits at
7.10% growth and 0.73% per minute. Earlier local and public ten-minute
controls passed. Longer flights on both builds exceeded the heap limits.
The thirty-minute flight recovered in its last ten minutes. A separate
trace showed one-second samples missing low points after collection.
There was no sustained rise across 120 repeated visits after warmup
and forced collections. Native device results are still outstanding.

The [verification handoff](tasks/ops/game-verification/HANDOFF.md)
distinguishes the public hosts, local builds, browser journeys,
endurance measurements and outstanding hardware checks.

## 2026-12-27 · Browser and memory recheck

The [recheck](tasks/ops/game-recheck/HANDOFF.md) cleared all 18 Firefox
failures. The input driver keeps touch enabled and checks held mouse
input. The warp control layout check accepts adjacent edges while still
detecting a deliberate 0.125 px overlap. All five browsers ran the same
282 cases, with 1,373 passes and 37 planned exclusions overall. Separate
pilot and network tests passed 33 of the excluded cases. For the other
four, simulated safe areas kept both panels clear in Firefox and WebKit.

The game now reuses Earth draw ranges, menu entries and private station
samples. It computes the star texture in 32-row bands. The new textures
matched the old output byte for byte. Two independent ten-minute Chrome
flights and both halves of one uninterrupted twenty-minute flight passed
the original memory limits. The last window measured +1.02% growth
and +0.116% per minute. The [scores](tasks/ops/game-recheck/windows.csv)
retain the earlier failures. A separate diagnostic retired 243 of 244
graphics contexts after 240 Observatory visits.

The revised game passed 2,605 unit tests and 61 account and recovery
checks against PostgreSQL 16. Earth Return finished on desktop and phone.
The four-burn lunar flight earned its sample. The planner and lesson
sequence passed 14 checks after one WebKit process crashed during setup.

Repeating the new two-tab test exposed a simulated close firing on the
normal 30-second coast save. Both ships now pause before the test
interrupts the chosen edit. All 12 repeat checks and all 85 cases in
the previously failing Chromium group passed. Only the test changed
between the five-browser run and that replay. Native hardware and
completed Clerk sign-in remain unverified.

## 2026-12-27 · Exploration and Sandbox

The [flight mode update](tasks/ops/exploration/HANDOFF.md) groups the two
Exploration starts and keeps Sandbox available separately. Earth is the
default first flight. Returning players still resume their latest flight.
Claude Fable 5.2 High approved the implementation. Across runs, 451
targeted unit and integration tests, 79 Chromium cases and 20 WebKit
cases passed. A separate build with the save fixes from `925069d1`
passed 69 Chromium cases across runs, including an isolated timing
recheck. The mode changes now build on that revision.

## 2026-12-27 · PR 41 review

Both save reports reproduced on `e82b299a`. A refresh can now follow
its own interruption after a clock correction. A rejected link with
a launch mode keeps the fallback in preview until the pilot flies.
The [recheck](tasks/ops/game-recheck/HANDOFF.md#pr-41-review) records
the separate verification and how to reproduce the original patch hash.

## 2026-12-27 · Game fundamentals review

The [independent review and reproductions](tasks/ops/game-fundamentals/HANDOFF.md)
on `925069d1` found six open issues. Protect a usable checkpoint through
an unsafe approach and repeated retries, keep autosave working with an
unaffordable draft, and keep the impact warning visible during missions.
The review also covers the first purchases in The Great Unknown and
collecting orbital dust at Saturn.

## 2026-12-27 · Recovery, warnings and reachable surveys

The [fixes and replays](tasks/ops/game-fundamentals/HANDOFF.md#implementation-and-verification)
cover all six findings. Keep a separate earlier checkpoint during an
approach, preserve the original through retries and save flight progress
when an unarmed plan becomes unaffordable. Show hazards during a mission.
Offer a reviewed exchange for a first jump drive in The Great Unknown.
Use the same air-aware collection range for orders, guidance and rewards.
Opus 5.6 found a second recovery case on `afa84fd5`. A survey flown on
a retry could disappear on the next attempt. The original flight and
the earned retry now have separate restore choices. Chromium and WebKit
recovered both after two crashes and a reload, including cancellation
before committing a restore.

After a second Opus review, the archive protects both surveyed flights
through a restore in either order and another crash. Opus 5.6 High
approved all six fixes on `54fe948c`. A separate test then confirmed
that a damaged previous backup could block the first retry. Chromium
and WebKit now keep the damaged original available for export while
the new flight saves. A conflicting file leaves the archive unchanged.
Opus 5.6 High [approved the corrected archive](reviews/LOG.md#fg--game-fundamentals-recheck--27-december-2026)
and all six fixes on `4772edca`. See the [final verification](tasks/ops/game-fundamentals/HANDOFF.md#final-verification)
for the browser coverage, simulation results and storage limits.

## 2026-12-27 · Combined flight menu

Integrated the [Exploration and Sandbox starts](tasks/ops/exploration/HANDOFF.md)
with the recovery changes. The crash card offers recovery first and
explains what a fresh retry keeps. Both Exploration starts and Sandbox
retain their original save keys and links. The game code and tests
match the combined tree checked in the [final verification](tasks/ops/game-fundamentals/HANDOFF.md#final-verification).

The [combined checks](tasks/ops/game-fundamentals/HANDOFF.md#combined-delivery)
passed all 2,628 simulation and integration tests. A separate browser
test exposed an unwanted autosave after restarting a rejected launch.
Chromium and WebKit now keep it in preview through a failed graphics
start. A normal reload returns to the original Earth flight.

An [outbound coast past the Moon's orbit](tasks/ops/game-fundamentals/HANDOFF.md#a-possible-lunar-encounter)
exposed a second way to lose an earlier checkpoint. Chromium and WebKit
now keep both saves across reload and can resume from the earlier orbit.
The [combined verification](tasks/ops/game-fundamentals/HANDOFF.md#combined-verification-after-review)
passed 2,630 tests. Claude Opus 5.6 High approved the correction on
`06080f6c`. The same recovery succeeded in Chrome, Edge and Firefox.

The [Saturn restore check](tasks/ops/game-fundamentals/HANDOFF.md#sandbox-orbits-between-moons)
caught a classification error for stable orbits between moons. The
forecast now recognises the clear Mars and Saturn starts while keeping
the previous checkpoint for paths that could encounter a moon.
Two simulated Phobos collisions showed why the physical surface also
matters. Opus 5.6 High approved the correction on `8d07361a`. All 2,632
tests passed, along with the Saturn and Earth replays in three browsers.

## 2026-12-27 · First flight and return visits

Compared the public release `5066be86` with a local candidate built from
`7e390bbd`. The [flight polish pass](tasks/ops/flight-polish/HANDOFF.md)
protects guest progress across restarts and preserves earned backups.
The tutorial can pick up a survey, a sample or a saved burn. The planner
shows the predicted altitude change alongside the true-scale orbit and
compares it with the result. Closing a successful command gives keyboard
control back immediately. The ship, steering, sound, docking and landing
readouts were checked in play at desktop and touch sizes.

Thirty implementation and playthrough assignments and fifteen
[independent reviews](reviews/LOG.md#flight-polish--27-december-2026)
covered the changes. The combined game passed 2,691 simulation and
integration checks, 50 checks with PostgreSQL and 1,016 browser cases
across Chromium, Chrome and Linux WebKit. Both full Earth Return
journeys passed. All 58 measured flight frames left at least 85% of the
view clear. The shortest powered cockpit was close to that limit.

The public game is unchanged. The next step is an
[observed playtest](tasks/ops/flight-polish/PLAYTEST.md) on a matching
build. Dev registration stopped at the verification screen. Real Clerk
transfer and reconnect, native Apple hardware, sound and first flights
without coaching are still open.

## Basic gameplay review · 28 December 2026 UTC

**Hold promotion.** [Twenty further Claude reviews](reviews/LOG.md#basic-gameplay-review--28-december-2026-utc)
covered the [190 changed paths](tasks/ops/basic-play/coverage.csv) at
`af13e740` and traced player journeys through unchanged systems.
The earlier Earth Return runs covered the re-entry experience. In
ordinary Exploration, a direct Moon round trip left 32 kg of fuel and
a saved ship unable to reach Meridian or pay for a jump. Visiting Far
Lantern first let the pilot get home, jump and resume at another star.

The lead [reproduced failures](tasks/ops/basic-play/HANDOFF.md) in
lesson credit, progress during a countdown, flight selection, restore
and control focus. Resolve the opening route, save and lesson issues
before the next observed playtest. No build or public service changed.

## Gameplay repairs · 28 December 2026 UTC

The working branch now carries fixes for the [basic gameplay review](tasks/ops/basic-play/HANDOFF.md).
In the [stock guest run](tasks/ops/gameplay-repair/G20/HANDOFF.md) the
pilot surveyed Earth and the Moon, returned directly, bought the drive,
made two paid jumps and docked at Meridian for service. The lead repeated
the trip with 1,138.16 kg after returning to Earth. The [touch lesson](tasks/ops/gameplay-repair/G29/HANDOFF.md)
led to a paid jump too. [Dry ships](tasks/ops/gameplay-repair/G11/HANDOFF.md)
can request assistance. The [Stormwatch journey](tasks/ops/gameplay-repair/G26/HANDOFF.md)
reached Shepherd from a saved berth and filed the report.

Claude's [independent reviews](reviews/LOG.md#gameplay-repairs--28-december-2026-utc)
caught mistakes in the repairs, including transfer order after a clock
correction, a hidden route table on laptops, a hover losing throttle
and lesson credit lost after an edit. The lead reproduced the lesson
problem and verified a 35.4 km gain after correcting it.

Opus 5.6 High also identified an instruction to return to a station
that the pilot had just left, conflicting controls on an armed
flight and a second collision after enabling sound. The lead reproduced
those cases. The [departure checks](tasks/ops/gameplay-repair/EVIDENCE.md#just-clear-of-shepherd)
and [sound and steering captures](tasks/ops/gameplay-repair/EVIDENCE.md#sound-while-steering)
show the corrections. The [repair handoff](tasks/ops/gameplay-repair/HANDOFF.md)
tracks what is verified, the remaining limits and the checks before
promotion. No public release yet.

The [short phone flight](tasks/ops/gameplay-repair/EVIDENCE.md#a-low-fuel-moon-landing-at-320--480)
showed 12 kg on the pads. The pilot closed the deck, scanned, collected dust
and stepped outside in Chromium and Linux WebKit. Both saved proofs
survived without a launch. The [slow arrival checks](tasks/ops/gameplay-repair/G148/HANDOFF.md)
recovered a paid jump at 17,500 kg even when the first two archive
opens each took 3.5 seconds. An unavailable recovery slot now triggers
a warning if the verified save is still outstanding.

On a [dry Mars flight](tasks/ops/gameplay-repair/EVIDENCE.md#a-dry-survey-and-a-valley-climb)
the pilot could scan and collect with Launch disabled, then reload with
both proofs. In a Moon valley the survey needed a climb. The 320 × 480
panel now keeps the selected speed, Pad gap and next step visible
together. The pilot returned to the ground with 765 kg on the gauge.
[Gear deployment](tasks/ops/gameplay-repair/G153/HANDOFF.md) also
preserves a low fuel warning in a slow Rate hover on Mars and Io.

On [Mars after First light](tasks/ops/gameplay-repair/EVIDENCE.md#leaving-mars-after-the-first-survey),
an empty ship can file after reload. A pilot with 5,000 kg aboard can
buy a drive from the open landing deck and climb to jump altitude.
Chromium and Linux WebKit verified the directions through the purchase,
burn and coast. In the controller run the pilot paid both fares,
reloaded at Earth with 1,308 kg and scanned again. The separate task
to dock at Mars was still active. The [controller checks](tasks/ops/gameplay-repair/G157/HANDOFF.md)
also covered regaining a clear site on Mars with just 11.7 kg left
after landing.

[Two bearings](tasks/ops/gameplay-repair/EVIDENCE.md#a-second-reading-on-enceladus)
now has a route past the first scan on Enceladus, Miranda, Mimas and
Deimos. The four controller flights filed and restored with both
reports. On Enceladus the 320 × 480 flight reached 45.7° separation.
The fresh browser checks included reuse of the chart and the Moon
draft across Chrome, Chromium and Linux WebKit. The survey turn remains
a suggestion that the pilot can edit before executing.

The [missed turn](tasks/ops/gameplay-repair/EVIDENCE.md#missing-the-survey-turn)
also has a way home. The 320 × 480 flight returned to 1× during the
final descent and the pilot selected Approach after six seconds.
The controller continued through touchdown with a full hull and the
first bearing intact. The first fix also slowed deliberate departures.
The repeat left Enceladus at 100× and recovered a vertical flight
on Deimos after acknowledging the escape warning.

The [drift tests](tasks/ops/gameplay-repair/G169/HANDOFF.md) now follow
seven flights with a delay at each tap. A separate replay of 534
marginal starts recovered 18 of the 22 ships that had received
contradictory instructions. Four other pilots had to reverse their
next sidestep to land. On [Triton](tasks/ops/gameplay-repair/G165/HANDOFF.md)
a pilot who cut 3.2 seconds after the cue still had enough fuel for
two jumps. An assisted climb on Titania, Pluto or Triton keeps its
own cue until it finishes or the pilot takes control.

The last low-fuel cases were distinct. On Io the pilot selected Zero
rates on time, crossed 3.5 m during braking and was then told to climb.
[Allowing time to react](tasks/ops/gameplay-repair/G170/HANDOFF.md)
and guiding the remaining hover let that flight land with 1.10 kg
left. On Mars the feet could catch a shared triangle edge. Using the
adjoining faces for contact let the [same ship](tasks/ops/gameplay-repair/G173/HANDOFF.md)
settle on three pads, save, reload and launch at full integrity.

On a survey climb, trying to speed up with Rate flying, steering held
or the flight paused now explains the refusal. An accepted retry drops
that message immediately. The [Deimos flight](tests/bearingRecovery.test.ts)
also checks a fresh warning on a second departure.

Opus checked 598 parked ships on twelve worlds against the new contact
normals. Each restored and launched. All 1,363 paired hard arrivals and
obstructions kept the same outcome. Rare diagonal poses can take a
minute on Mars or longer on Deimos. The pilot can increase Pace while
the feet settle. On Io, repeating the flight with 57 seconds of fuel
revealed another instruction to climb. [The revised cue](tasks/ops/gameplay-repair/EVIDENCE.md#when-adding-fuel-changed-the-instruction)
helped the northbound pilot land with 8.98 kg. Opus repeated the
approach with 3.4 seconds to react. All four directions worked.

On a short phone, Controls carries Pe, heat and remaining Δv between
the hand controls. The horizon and sight remain clear. The lead checked
the actual ignition countdown, sound choices, takeover and view change
in Chromium and Linux WebKit. The ten control tests passed.

[Pausing during alignment](tasks/ops/gameplay-repair/EVIDENCE.md#pausing-with-the-steering-keys-open)
used to put those keys back over the readings and sometimes the timer.
They now leave the timer and manual takeover notice clear. All 14
steering and pause checks passed in each browser. Swiping on the
paused keys still scrolls back to Resume from the sound row.

Opus found that the paused chase summary could still obscure the
ignition time and the reason guidance stopped. The lead reproduced
[both cases](tasks/ops/gameplay-repair/EVIDENCE.md#the-default-camera-during-pause)
and moved the summary and keys down, leaving the landing panel alone.
The [Io comparison](tasks/ops/gameplay-repair/G177/HANDOFF.md) found
a four-second response could work on all 12 selected routes by
warning half a metre earlier during slow descent. The change leaves
the hover, fuel, gear and contact rules alone.

The lead completed a [fresh guest flight](tasks/ops/gameplay-repair/EVIDENCE.md#a-fresh-guest-on-a-phone)
on default graphics in Chromium and Linux WebKit. The first burn
counted after a pause to read the forecast and two turns of the
phone during countdown. On returning to the homepage a guest used
to see the cloud message for pilots. Continue playing now identifies
the local save. The lead also ran 15 steering and pause tests in
each engine and the separate Chromium swipe test. They passed.

The lead [checked both paused views](tasks/ops/gameplay-repair/EVIDENCE.md#pause-on-a-taller-phone)
at 375 × 667 and updated the flight HUD stub after OP122. G178–180
and the lead fixed [when the deck tells a pilot to stop](tasks/ops/gameplay-repair/EVIDENCE.md#when-to-stop-moving-sideways).
The cue now distinguishes an uneven site from a clear one at a slow
hover and names Zero rates as drift crosses 0.5 m/s. Both short and
tall phone checks passed in three engines. A heading that crosses a
narrow patch still requires a quick response.

G181–G185, G188 and the lead followed the [landing instructions](tasks/ops/gameplay-repair/EVIDENCE.md#where-to-stop-on-a-slope)
over steep ground. Opus repeated the failing Io and Mimas crossings
and landed both. The pilot can now follow a named climb speed back to
hover. The panel puts [the next command](tasks/ops/gameplay-repair/EVIDENCE.md#stopping-over-rough-or-clear-ground)
on screen after a stop. All 24 phone checks for that handover, clear
ground and the late Io sidestep passed across three engines on
`200bcda6`. A narrow clear patch can still pass before the ship brakes.

The lead [left Earth during a countdown](tasks/ops/gameplay-repair/EVIDENCE.md#closing-the-tab-during-the-first-countdown),
resumed from the homepage and completed the lesson with the sample.
G186 and G187 then reproduced and fixed a separate lost sample on
Linux WebKit when Collect and reload happened together. The busy
reader lost the reward three times before the fix. The final
ownership check passed six immediate reloads and 18 recovery tests
in Chromium, Chrome and Linux WebKit. Opus confirmed that a second
tab cannot replace a newer interruption when the original has no
pending commit ID.

G189 and G190 followed up the [storage and notification races](tasks/ops/gameplay-repair/EVIDENCE.md#reloading-on-the-survey-notification).
A retry now checks the last copy that reached disk. Chromium lost
the sample on three consecutive reloads at the earlier survey save
notification. With the warning held until cleanup finished, nine
immediate reloads preserved the sample in Chromium, Chrome and Linux
WebKit. The lead also kept [the climb target](tasks/ops/gameplay-repair/EVIDENCE.md#where-to-stop-on-a-slope)
visible between taps. All 27 related phone checks passed.

G191 tightened the [survey notification test](tasks/ops/gameplay-repair/G191/HANDOFF.md).
OP136 verified cleanup after loading an interruption and after a failed
refresh. A newer interruption still takes precedence. The lead reproduced
and fixed [crowded rewards](tasks/ops/gameplay-repair/EVIDENCE.md#collecting-before-accepting-the-lesson)
in the short phone lesson, invitation and coast. Six delayed-write
checks passed, including expiry and target changes.

G192–G194 [recovered interrupted survey turns](tasks/ops/gameplay-repair/EVIDENCE.md#braking-after-an-interrupted-survey-turn)
on Enceladus and Mimas. OP135 exposed two more outcomes. After an
early stop, release Rate and coast down. After a turn that leaves
a clear orbit, release Rate and take the reading in flight. Both
paths passed on the integrated controllers. At 320 × 480 and
390 × 844, six checks kept the next control in reach.

OP140 found that the closed Rate panel still hid the way back to
Cut. [The replay](tasks/ops/gameplay-repair/EVIDENCE.md#finding-cut-after-closing-the-landing-panel)
now checks the displayed warning and activates Cut on a small
phone. All five interrupted turns retained the route for 40 seconds.
The [landing controls](tasks/ops/gameplay-repair/EVIDENCE.md#keeping-the-same-controls-after-pause)
also keep their scroll position across the first frame after Resume.

OP142 approved the Cut cue. A [second touch replay](tasks/ops/gameplay-repair/EVIDENCE.md#waiting-for-the-second-bearing-in-rate)
confirmed the two remaining gaps. Both engines now show the heading
refusal, the return of the Cut instruction and the change to Scan at
45°. A pilot can take the second reading and file the report. The
throttle gauge distinguishes a powered hold below 1% from Cut.
On the Moon a [two-leg crossing](tasks/ops/gameplay-repair/EVIDENCE.md#a-longer-lunar-crossing)
reached clear ground in 62.6 seconds and ended in stable support.

Opus approved the refusal and power readings. Seven more interrupted
turns exposed the same reminder over drift and a clear orbit. It also
hid the prompt to retarget for the second reading.
On `0f345d0e` the [survey step](tasks/ops/gameplay-repair/EVIDENCE.md#drift-and-a-clear-orbit)
remains visible after closing the controls. Brief feedback and urgent
warnings keep their place.

OP144 found an ambiguous warning when Rate let gravity slow a climb.
[The same climb](tasks/ops/gameplay-repair/EVIDENCE.md#coasting-under-rate-control)
now shows 0% throttle and the next action. The Chromium and Linux
WebKit replays kept the drift goal visible with Landing closed.
OP145 reproduced the old message and approved the fix after replaying
the climb on Enceladus and Mimas. All 787 selected tests passed.

## 2026-12-29 · Late landing and survey warnings

The [fuel checks](tasks/ops/gameplay-repair/EVIDENCE.md#choosing-approach-before-the-ship-climbs-out-of-range)
now account for slow descents in air and the rise on fixed trim.
Opus landed 135 Rate flights but found a different failure on Level.
In two examples the pilot was already too late at the first prompt.
Six rising flights now leave five seconds to choose Approach. Three
more land after a missed prompt. The nine checks fail on the old
code. Both focused suites passed all 88 tests on the revision.

The [second bearing](tasks/ops/gameplay-repair/EVIDENCE.md#taking-the-second-reading-with-the-engine-off)
is visible during a coasting forecast. Filing now preserves the
guard against warping through the surface on the same pass.
Eight small-phone replays slowed to 1×, including four reloads.
Three controller replays continued to full support with five merit
and an intact hull.

Opus 5.6 High approved both rechecks. In OP152 the old warp code
reproduced three crashes. Keeping the report on file, accepting
Ground truth and running out of fuel all preserved the new slowdown.
OP153 independently reproduced all nine Level failures. On the
revision, 131 simulated pilots followed the first available action
and landed. Another 23 flights had no action to follow, and 35
deliberately ignored the early prompts. A long climb can still
exhaust the tank beyond the local guidance limits. See the
[review notes](reviews/LOG.md#integrated-gameplay-reviews--opus-56-high)
and [remaining limits](tasks/ops/gameplay-repair/HANDOFF.md#limits-before-promotion).

## 2026-12-29 · Integrated gameplay repairs

The [repair handoff](tasks/ops/gameplay-repair/HANDOFF.md) connects
the five [earlier problems](tasks/ops/basic-play/HANDOFF.md) to
flight evidence and tests. A pilot flying the stock ship can return from the Moon,
buy a drive, pay for two jumps and reach service. Reloading an
interrupted countdown kept the survey and required a fresh command to
ignite. A slower tutorial run earned credit for the burn the pilot
actually flew. The phone checks include steering, input recovery,
fuel warnings, takeoff and a second survey reading.

The combined [test runs](tasks/ops/gameplay-repair/lead/checks.csv)
used the same 109 production files from `c2f0ad66`. The subsequent
test edits supply the orbit missing in a takeover fixture and check
the actual Cut cue on a fuel-limited climb. The [screen measurements](tasks/ops/gameplay-repair/lead/final-views.csv)
separate the steering tray from the normal flight view.

The [paired launches](tasks/ops/gameplay-repair/lead/startup-pairs.csv)
showed that the previous build could also miss the six-second
target. All launches met the transfer budget. Two fresh bundles
matched all 109 files from the combined checks.

[Opus 5.6 High approved the combined repairs](reviews/LOG.md#final-gameplay-review--29-december-2026-utc)
at `a6812a95`. The independent reviewer brought eight stock ships
home from the Moon and took 20 dry ships through tow, docking and
service. The [file index](tasks/ops/gameplay-repair/coverage.csv)
identifies matching builds from the 154 focused reviews and rechecks.
The combined review brings the total to 155. Live account checks in
Dev and [observed play on real hardware](tasks/ops/flight-polish/PLAYTEST.md)
remain open. The hosted game is unchanged.

### Registration follow-up

Account creation now keeps the requested flight and public galaxy seed
in the [first briefing](tasks/ops/gameplay-repair/HANDOFF.md#registration-follow-up).
Choosing **Continue playing** after a transfer still resumes the latest save.

The [checkpoint test](tasks/ops/gameplay-repair/HANDOFF.md#browser-checks-after-registration)
now compares against the last Sandbox autosave before recovery. All ten
focused browser runs passed on Boat. CI splits each browser across five
jobs to give landing and mission tests separate time budgets.

The [two-device check](tasks/ops/gameplay-repair/HANDOFF.md#shared-flights-on-two-devices)
now leaves Earth on the phone before the desktop saves Sandbox. A
35-second replay reproduced the unwanted Earth upload and verified
the new sequence through conflict recovery. The shared approach test
has time for all seven rejected links. Eleven tests moved out of the
last group, with all 484 cases still listed once per browser.

## 2026-12-31 · Three-model review and repair

Claude Opus 5.6, Codex GPT-6.3 Astra and Gemini Neon reviewed the whole game,
repaired it in nine parts and reviewed each other's work. The
[handoff](tasks/ops/multi-model/HANDOFF.md) says what changed for a pilot, what
the owner has to decide and what is still open. Opus approved the combined build, and
the [final run](tasks/ops/multi-model/HANDOFF.md#checks) of every suite is
settled.

The [player-experience review](tasks/ops/multi-model/FOLLOW-UP.md) that the
owner queued followed it.

## 2026-12-31 · Player-experience review

Finished the review the owner asked for after the multi-model pass, enlarged at
their request. 63 agents took part: 17 Codex GPT-6.3 Astra operators recorded 22
journeys and checks, and 46 Claude Opus 5.6 High agents wrote 26 reviews, 12
plans, 3 experiments and 5 panel reports. No game code changed. The verdict,
seven small fixes before promotion, the order of later work and four questions
for the owner are in tasks/ops/multi-model/experience/REPORT.md. Nothing is
built until the owner chooses.

### Seven fixes before promotion

The owner approved the seven fixes at the top of the
[report](tasks/ops/multi-model/experience/REPORT.md) and let the Moon link skip
the first briefing. Codex GPT-6.3 Astra built each one, Claude Opus 5.6 High
reviewed each one, and the lead made the corrections. The [brief](tasks/ops/multi-model/fixes/BUILD.md)
has the cards, with a handoff and a review beside it for each fix.

- The homepage offers **Try a Moon landing**, 25 m up. Gold on the crash card
  never leads to another flight, and the landed panel offers **Fly from Earth**.
- The manual Moon course survives 250 kg of steering and explains its wide first
  burn and the refuel before landing.
- **Execute next burn** refuses a burn that the ship can't line up for in time.
- The save line says when a waiting flight saves next.
- Manual thrust warns before the free tow is lost, low fuel shows during burns,
  and a refused tug says why and offers **Earlier checkpoint** when one exists.
- **Autopilot** shows **Time to fly** in real minutes, and **Burn left** counts down.
- Shared locations open directly when a post adds campaign tags.

Astra then played the combined build as a new guest, on a phone and by hand, and
Opus reviewed it as a whole and for lost progress. Their
[reports](tasks/ops/multi-model/fixes/PLAY.md) led to these corrections:

- **Leaving Earth · Cut engine** lasts until the engine stops or turns against the
  path. It used to end when the tow was lost, 2 s in with the Moon as target.
- The Autopilot trip to the Moon no longer shows a false impact warning. The Moon
  bends the path before it becomes the primary.
- The flight saves as soon as a burn ends, and **Fly from Earth** waits for the
  landing to be stored.
- A late first burn of the Moon course is cleared, never moved later.
- After a crash the save line says that autosave has stopped, and Saved flights
  gives its station advice once.

The full run on `5f1eaa16` passed 23 of 24 jobs. In the last, one Chromium test
of a paused countdown ran out of time while its sandbox was starved: the tests
around it took 4 to 6 times as long as usual. It then passed 10 of 10 repeats.

Still open, and older than the fixes:

- **Target Earth** shows during a Moon trip when Earth is unscanned.
- Trimming the course from Pluto to Charon waits about 12 minutes at 1×.
- A leftover plan silences the escape warning.
- The touch camera test uses half of its 30 s limit.

The owner saw the result and asked for a pull request with both passes. The
hosted game stays unchanged until it merges. Next are a trial on real devices
and six people playing uncoached, as the report describes.

## 2026-12-31 · Browser checks after the merge

The first Chrome and Chromium groups hit the 45-minute job limit on
`2bb254b2`. The [CI repair](tasks/ops/ci-shards/HANDOFF.md) initially split
each browser into seven groups. The thrust test now reads the temporary
advice as it presses the switch.
The first Chromium group ran its tests in 27.2 minutes. Two timing checks
failed there. Both passed on all three browsers on Boat after controlling
the clock for the phone resize and rapid taps.

In Chromium group 5, a correct landing cue measurement took 5.009 seconds.
The test now allows the first measurement to finish before starting the
five-second retry window for a visibility mismatch.

Chrome group 7 hit the job limit during the final lunar hover. Splitting
that group puts Orbit lessons and survey saves on separate runners.

The first-flight test now waits for the signed-in save with both Earth
rewards to finish syncing. A delayed receipt reproduced the old failure
and passed with the revised check.

The real Thrust tap now uses the browser's clock so the flight can read
input between slow frames. A separate test checks the exact 100 ms pulse
for ten rapid taps. All 609 cases appear once per browser across eight
groups.

## 2027-01-01 · Landing form and cloud save limit

Astra and Neon checked the live build for a wide launch. Two of their findings
are fixed and [approved](reviews/LOG.md#2027-01-01--landing-form-and-cloud-save-limit)
by Claude Opus 5.6 High.

- **Cut** and any new danger close the **Mark** form, so the landing controls
  come back. While the form is open, the deck says how to reach them.
- The server limits cloud save transfers by memory instead of four at a time for
  everyone. About 256 ordinary saves can be in transit together.

Uptime monitoring, the trial on real devices and six people playing uncoached
are still to do.
