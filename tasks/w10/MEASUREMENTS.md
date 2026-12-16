# Device measurement protocol

The owner opens the hosted ?selftest page in an existing browser, confirms
device class, OS and browser, and exports locally. No installs or terminal
commands. Keep reports in memory until explicit download or share. Collect
no device IDs, account details or player data. The lead verifies the HTTPS
service, chooses a finite TTL covering the test window and records expiry
in PROGRESS.md. Reject mismatched build SHA or scenario version on import.

## Owner checklist

1. Open the current hosted `/?selftest` link. Keep the build prefix shown
   in Flight lab with your notes. Use the normal browser settings. Choose
   your actual device, system, browser and numeric browser version. Confirm
   normal power and temperature only when true. Keep this tab in front,
   with a fixed window size and orientation. Use **Stop for heat or low
   power** if conditions change.
2. On an M-series Mac use Safari and Chrome separately. In each browser,
   choose **Startup** once per new private session. Save the result before
   closing all private windows. Repeat for three sessions. Supply download
   speed and round-trip time only if already measured separately on this
   same host. Leave missing numbers blank. Cached or incomplete transfers
   and unverified connection speeds cannot give a pass.
3. In each Mac browser run **High** and **Terrain**. Each selection runs
   three passes automatically, unless interrupted. In Chrome also run
   **Low** and **JS heap** on integrated graphics. Allow about four
   minutes plus loading for each set of three orbit passes and at least
   eleven minutes for heap. The browser can still be compiling game code
   during this run. Keep the first result, including any growth. Do not
   extend the warm-up or substitute a later ten-minute window. Wait for
   the result before leaving the tab.
4. In Safari on iPhone and iPad choose **Manual flight**, then **Launch
   flight** after refresh sampling. Steer, scan, open and close the map
   and settings, then pause and resume. Tap **Test** to return to the
   checklist. Check only actions you completed and choose **Confirm flight**.
   This temporary flight stays silent. Save, load and travel are disabled.
5. **Add another test** keeps this tab's previous results. Use **Download
   JSON** for one attempt or **Download packet** for all attempts. To
   combine separate sessions, open **Check or combine saved reports** and
   select the original files together, once each. Keep one build, device,
   system and browser version together. Review the contents and save the
   combined packet. **Share file**, where available, opens the system share
   sheet only when tapped. Send a packet only if you choose to. Avoid
   sending both a packet and its individual files. Keep interruptions and
   failures for review. An interrupted attempt stays in the record even if
   a later attempt succeeds. The strict reader flags either a failure or
   an incomplete run for review. If a documented interruption invalidates
   a run, record the reason and the separate owner decision alongside the
   original packet. Never edit the export or discard a measured miss.

After saving your report, you can check sound separately in the main
game on iPhone or iPad. Start with the volume low. In flight, tap
**Enable** beside **Sound off**. Listen for the music, try **Mute**
and check that sound stops. If the device interrupts audio, check that
it stays quiet until **Resume**. Include any issue in your notes.
There is no sound score in the downloaded packet.

## Scenario version 2

The composition root owns the five named replays, initial states and input
schedule. The lab releases the previous flight and allows two browser
callbacks for canvas retirement before beginning the full five-second
refresh sample. It calls DeviceAdapter.begin(scenario) for each selected pass. Only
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
- terrain uses a controlled lunar camera at 2560×1440 High, scale 1 and
  51° field of view. Flight instruments stay frozen in Earth orbit at J2000.
  A pass moves from 1,200 km to 10 m over lunar ground and back, 192 steps
  each way, including worker waits and the final two adjacent callbacks
  (387–3,600 measured frames). Count every displayed change from the globe
  (−1) to the actual submitted quadtree level and back, including jumps
  and repeated transitions. Require level 18 at turnaround. Each event
  records its zero-based frame j, relative time, new level, intervals
  from j−1, j and j+1 to their next callbacks, maximum synchronous work
  in those three frames and longest task overlapping [j−1, j+2).
  Also check the whole approach and climb, including steady levels,
  uploads, worker waits and the last submission through its next callback.
  This supersedes the A006 single-level rule. The camera never performs
  a landing. Earth Return remains a separate gameplay regression.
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

| Metric     | Required browser and method                                                                                                                                                                        | Release condition                                                                                  |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| High       | M-series Mac Safari and Chrome, three 60 s High passes at 2560×1440                                                                                                                                | ≥60 fps each                                                                                       |
| Low        | Integrated GPU including an M-series integrated GPU, Chrome, three Low passes at 1920×1080                                                                                                         | ≥30 fps each                                                                                       |
| Frame cost | Each High pass, both browsers, p95 over frames. Sum all ticks per frame, measure submission CPU separately and match valid async GPU timestamps to source frames                                   | ≤3, ≤5, ≤12 ms respectively                                                                        |
| Startup    | Both High browsers, three uncached navigations from new contexts. Navigation start to first controllable rendered frame, sum transferSize including preloads and worker traffic through that frame | Each ≤6 s and ≤15,000,000 bytes                                                                    |
| Terrain    | Both High browsers. Every interval, synchronous frame and overlapping long task across the full traverse, including each crossing and both adjacent frames                                         | No value over 50 ms                                                                                |
| Heap       | Chrome, one sample/s for 600 s. Per-minute minima, fit a least-squares line to all ten minima                                                                                                      | Last two minima mean ≤102% of first two minima mean and slope ≤0.2% of initial baseline per minute |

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
typed array or WASM retention. If all ten minute minima match exactly,
the trend stays unknown. A rounded counter could conceal growth. Keep
the reported values and the computed slope. Inspect the longest observed
interval even on fast displays where the average rate meets its target.
Always report raw frame intervals alongside
terrain work. A frame interval over 50 ms is a miss even if cadence or OS
scheduling contributed. Record the number of refresh intervals separately.

The terrain `crossings` verdict covers the full flight. Exactly 50 ms is
within budget. A measured value over 50 ms fails on an eligible device
even with a later interruption, missing sample, task buffer overflow or
incomplete calibration. Without such a miss, any gap in coverage leaves
the result unknown. A software run can show a stall but cannot fill a
native hardware slot.

Terrain result objects retain the individual crossing windows. On this
build they also require `traverse` with four fields.

- `finalIntervalMs` measures from the last submitted frame to the first
  drain callback. Later drain intervals and drain work are excluded.
  `longestMs`, cadence and elapsed time still describe the intervals
  between measured callbacks. Both interval maxima count toward the limit.
- `syncSamples` counts measured frames with valid synchronous timing.
  A pass needs one for every frame. `syncMs` retains the largest observed
  value even when another frame lacks timing.
- `taskMs` is the full duration of the longest main-thread task overlapping
  the time from the first measured callback up to, but excluding, the
  first drain callback. If interrupted earlier, keep tasks observed up to
  the stop. The stop time cannot replace a missing callback. Zero means
  continuous observation with no matching task. Use −1 when coverage is
  incomplete and no task was observed.

An attempt interrupted after a single measured frame retains its work
and any observed task. The interval and cadence readings remain unknown.

Orbit replay inputs use fixed wall ticks at 60 Hz and 1×. Reject dropped ticks or
interrupted routes. Heap uses the fixed High drawing buffer and preset for
all ten loops. Manual device tests never assert a scripted pass. See A006
in INTERFACES.md for the exact sentinel, phase and cancellation rules.

## Local reader

`src/diagnostics/report.ts` exports `importPacket(json, {sha, scenarioVersion: 2})`
for either a single report or an ordered packet of up to 24 attempts.
Each compact JSON report has schema 2, data and recomputed results.
Packets wrap those complete reports under schema 2 and reports. There are
no session IDs, device IDs, wall-clock dates or private exception strings.
Keep original files intact. The reader compares the entire representation,
including all recomputed verdicts, rejects mismatches and refuses v1. Keep
historical v1 files as archives with their original builds. They cannot
establish coverage for this workload.

Individual reports are bounded to 65,536 characters, 240,000 measured frames
and 128 terrain events. Missing numeric probes use −1 and missing heap
series use an empty array. Interrupted attempts stay in the packet. A
proven over-budget terrain measurement still fails if a later interruption prevents
completion. An unknown result never closes a release gate. The reader
checks format and consistency only. The reviewer verifies the source,
distinct runs, browser and hardware claims and fresh contexts separately.
