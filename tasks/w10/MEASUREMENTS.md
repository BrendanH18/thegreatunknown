# Device measurement protocol

The owner opens the hosted ?selftest page in an existing browser, confirms
device class, OS and browser, and exports locally. No installs or terminal
commands. Keep reports in memory until explicit download or share. Collect
no device IDs, account details or player data. The lead verifies the HTTPS
service, chooses a finite TTL covering the test window and records expiry
in PROGRESS.md. Reject mismatched build SHA or scenario version on import.

## Scenario version 1

The composition root owns the five named replays, initial states and input
schedule. W10 selects one by calling DeviceAdapter.begin(scenario). Only
public controls and read-only counters are available during the run.
The root creates a fresh isolated Sandbox, Sol, seed 1, epoch J2000. Every
scene uses the same flight code, settings and assets as normal play.
Disable dynamic resolution. Mark missing scenes or incomplete replays
unknown. Bump scenarioVersion for any route or workload change.

- high and low use a 15 s Earth orbit warm-up and a 60 s measured route.
  Hold the opening 400 km chase composition for 20 s at 1× with planet,
  atmosphere, vehicle, HUD, sky and clouds visible. At 20 s target Earth,
  start the scan and pan the chase camera 45° toward the limb over 10 s. Return over 10 s.
  Switch to cockpit at 40 s, then chase at 50 s, and keep flying until 60 s.
  Recreate initial state before each pass. Keep simulation, UI, streaming
  and all preset effects enabled. Reject runs missing a required transition.
- heap repeats the same 60 s sequence ten times after one 15 s warm-up.
  Do not reload, replace the session, drop caches or force GC between loops.
- terrain uses the reviewed guided approach and ascent, equatorial Earth
  from 400 km to 10 m above ground and back, High, 1× in the terrain zone.
  Review the physical approach, timing and autopilot as a distinct replay
  before accepting terrain results. Repeat three times. Log LOD
  levels and crossing times. Require every supported level in both directions.
- native uses the actual device size. Walk through launch, steer, scan, map,
  settings, pause, resume and export. Require owner confirmation on iPhone
  and iPad Safari. Phone and tablet numeric results are descriptive.

## Acceptance

Each High and Low pass measures complete frame intervals divided by elapsed
monotonic seconds between the first and last frame timestamps. Sample the
display separately for 5 s before the run using unloaded animation callbacks.
Calculate measuredHz as completed intervals / elapsed calibration seconds.
Use the median interval to check stability. Reject power throttling, hidden
or suspended pages, calibration p95 above 1.5 times the median,
and displays below nominal 60 Hz for High or 30 Hz for Low (allow 0.2% for
fractional refresh). Record raw fps, refresh, missed slots and pass duration.
At nominal cadence (±0.2% of target), including 59.94 Hz, require all slots except
at most one boundary slot and zero intervals longer than 1.5 refresh periods.
Specifically require completed intervals N ≥ floor(elapsedSeconds × measuredHz) − 1,
with elapsedSeconds between the first and last measured callback. A result
below the numeric target at nominal cadence is labelled refresh-limited
only if it passes that slot rule. This may be the browser callback cap.
Keep that gate open for a faster callback source or owner decision. Never
round a sub-target reading up. At faster refresh require the numeric target.
Use the same rule for Low. Use fixed drawing buffers, independent of CSS.

| Metric | Required browser and method | Release condition |
| --- | --- | --- |
| High | M-series Mac Safari and Chrome, three 60 s High passes at 2560×1440 | ≥60 fps each |
| Low | Integrated GPU including an M-series integrated GPU, Chrome, three Low passes at 1920×1080 | ≥30 fps each |
| Frame cost | Each High pass, both browsers, p95 over frames. Sum all ticks per frame, measure submission CPU separately and match valid async GPU timestamps to source frames | ≤3, ≤5, ≤12 ms respectively |
| Startup | Both High browsers, three uncached navigations from new contexts. Navigation start to first controllable rendered frame, sum transferSize including preloads through that frame | Each ≤6 s and ≤15,000,000 bytes |
| Terrain | Both High browsers. Longest main-thread task, synchronous frame work and presented frame interval at each crossing and both adjacent frames | No value over 50 ms |
| Heap | Chrome, one sample/s for 600 s. Per-minute minima, fit a least-squares line to all ten minima | Last two minima mean ≤102% of first two minima mean and slope ≤0.2% of initial baseline per minute |

For startup require an attested fast connection, measured separately on the
same host at ≥50 Mbit/s with RTT ≤50 ms. Record both. Reject cached startup,
missing resources or incomplete transfer data. A disjoint timer invalidates
GPU data. Invalidate interrupted runs including hidden tabs, lost devices,
suspended clocks, resolution changes and reported thermal interruptions.
Use nearest-rank p95. Require at least 95% valid GPU samples with no
duplicates and all CPU frames. Rank missing GPU samples as over budget.
Missing GPU, task or heap probes yield
unknown. Never infer hardware from a user agent. Label Boat software GPUs.
Keep unknown gates open until valid matching evidence or an explicit owner
decision. Report unsupported measurements even on browsers where they are
informational. Show results and reasons before export.

## Report interpretation

The four statuses are pass, fail, unknown and refresh-limited. Fail means
a valid measured miss. An explicit owner decision is required to close
an unknown or refresh-limited gate without valid passing evidence. Keep
stock browser defaults. Never require feature flags or developer tools.
If Safari omits task or GPU timing, show the missing evidence. Record
the scope of each metric in the export. Orbit CPU and GPU statistics
do not measure terrain. JS heap alone cannot attest to native graphics,
typed array or WASM retention. Always report raw frame intervals alongside
terrain work. A frame interval over 50 ms is a miss even if cadence or OS
scheduling contributed. Record the number of refresh intervals separately.

Replay inputs use simulation ticks at 60 Hz and 1×. Reject dropped ticks or
interrupted routes. Heap uses the fixed High drawing buffer and preset for
all ten loops. Manual device tests never assert a scripted pass. See A006
in INTERFACES.md for the exact sentinel, phase and cancellation rules.
