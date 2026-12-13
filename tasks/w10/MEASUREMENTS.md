# Device measurement protocol

Present a link to the hosted build with ?selftest. The lead checks the HTTPS
service and sets a finite explicit TTL covering the agreed test window,
then records expiry in PROGRESS.md. Require no installs. The owner opens it
in existing browsers and exports locally. Native iPhone and iPad Safari
must complete the interaction flow (launch, steer, scan, map, settings,
resume and export). Their numeric results are descriptive. Mark browser
family, OS, M-series or integrated-GPU class as owner-attested. Collect no
device IDs or personal fields.

Reject a mismatched build SHA or scenario version. Cold navigation runs
start from a new browser context with a fast connection. Reject cached,
truncated or hidden-tab captures, suspended timers, disjoint queries,
changed resolution and thermal interruptions reported by the tester.
Require a 60 Hz or faster display for High. Use actual backing pixels,
not CSS viewport size. Disable dynamic resolution for controlled runs.

| Metric | Fixed protocol | Release condition |
| --- | --- | --- |
| High | Three 60 s passes after 15 s warm-up each at 2560×1440, M-series Safari and Chrome, frames / active monotonic seconds | ≥60 fps each, record intervals and refresh quantization separately |
| Low | Same three passes on integrated graphics at 1920×1080 | ≥30 fps each |
| Frame cost | p95 per High pass, measured simulation, submission CPU excluding simulation, asynchronous GPU timestamps | ≤3, ≤5, ≤12 ms respectively |
| Startup | Three uncached loads, navigation start to first rendered controllable frame, sum transferSize through that frame including preload | Each ≤6 s and ≤15,000,000 bytes |
| Terrain | Replay a fixed descent and ascent through all supported transitions, three times. Record longest main-thread task and synchronous frame work on crossing and adjacent frames | Neither exceeds 50 ms |
| Heap | Ten minutes after warm-up on the same looping route, one sample/s. Compare per-minute minima and fitted slope | Last two minima mean within 2% of first two and slope ≤0.2% of initial baseline per minute |

Measure the same reviewed code on Boat for functional checks and trend
detection. Label software GPUs explicitly. Record unsupported GPU queries,
missing heap telemetry (expected in Safari), insufficient samples and
unobservable tasks as unknown. Never infer a pass. Keep the gate open
until valid matching evidence is provided or the owner explicitly changes
the requirement. Make thresholds, trace summaries and failure reasons
visible before generating the local report.
