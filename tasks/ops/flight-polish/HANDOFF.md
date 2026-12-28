# Flight polish · 27 December 2026

**[Later review](../basic-play/HANDOFF.md) on 28 December UTC.**
The combined build exposed problems in the first round trip, autosave
and the lesson. Resolve these before the observed playtest described below.

**Ready for a small observed playtest. Hold broad promotion.** The
remaining checks need first-time players, real touch and audio hardware,
and a working development sign-in. See the [session guide](PLAYTEST.md)
and [independent review record](../../../reviews/LOG.md#flight-polish--27-december-2026).

The public build inspected was `5066be86`. The revised game
was built from `7e390bbda38d84775fc123b3932906c3bc3bb946`. These are
local changes. No deployment or public announcement was made in this
pass. The [45 assignments](../flight-polish.md) covered implementation,
playthroughs and 15 independent reviews. Each review has its own scope
and revision. Later test changes through `c2128878` check the crash card,
save timestamps, a next-day visit and the last warning on a shared hover.
The production code is unchanged since R14.

## What happens to a flight

| Try this | Confirmed behaviour |
| --- | --- |
| Choose Earth from the homepage with an existing survey | [Continue has focus](evidence/start.png). It shows the slot, location, survey count and time. Cancel and reload leave the original intact. A newly opened tab cannot inherit consent. |
| Leave Earth for The Great Unknown | The [earlier message](evidence/switch-before.png) warned about replacing a flight even with an empty destination. The [revised message](evidence/switch.png) explains the two saves. It also fits [844 × 390 in WebKit](evidence/switch-wide.png) and [480 × 320 in Chrome](evidence/switch-short.png). Cancel and reload kept the survey and left the distant slot empty. |
| Pick a checkpoint after a crash | The message names the save that will rewind. Selecting a flight without a checkpoint hides the action and clears its warning. Going back to an earlier point loses progress in that slot since the checkpoint. |
| Reopen a phone the next day | After refuelling in Sandbox, a reload resumed that ship with 18,000 kg of fuel. [Load Earth](evidence/next-day.png) showed the original save date, minute, seed and survey. Cancelling, reopening and confirming restored the name Blue Harbour, the survey, inventory and the engine upgrade. |
| Start over twice and make a real edit each time | The first earned flight is still in [Preserved copies](evidence/preserve.png). The file fingerprint matched the original. Export it and choose **Import & restore** to fly it again. This also protects an earned backup displaced by an import or cloud restore. |
| Close the tab after collecting dust or aborting a lesson burn | The flight offers the next useful action. [Review saved burn](evidence/resume.png) states that nothing is armed. The player can inspect the plan, return to flight, reopen the planner and execute once. A custom plan stays editable. |
| Accept Two bearings during the lesson | The scanner handles both mission readings. The lesson can continue at Collect. Finishing the lesson burn earns credit even if the optional comparison is skipped. |
| Open a shared location with an occupied save | The location is a preview. The game explains what the first change will save. A tagged lunar approach explains the Earth fallback and offers the validated clean link. Following it left the local flight unchanged. |
| Return from a paid jump and reload during the first write | The active arrival gets interruption protection before verification finishes. A stale tab must check the pending copy again. The WebKit rollback reproduced before the fix. The revised multi-tab replay kept the arrival and its fuel charge. |

Ordinary entry resumes the latest flight. The Earth, distant and Sandbox
slots remain independent. Check the autosave status before switching.
If the game cannot write the current state, the next session resumes
at the last good save. Preserved files stay on the originating device
and can accumulate. They are separate from the previous save and cloud
history. Export a practice flight before replacing it if you want to keep
it. A practice run without earned progress can rotate out.

## What the pilot sees

The screenshots show the revised game in disposable guest profiles on
Boat, including one that chose to fly silently. The desktop, portrait
and landscape comparisons used Chrome with software WebGL2. The local
guest build shows the horizon icon in the account position. The earlier
and revised switching captures use matching local guest configurations.
The additional Earth Return and expedition captures use Chromium.

- The first manoeuvre keeps the planetary plot at true scale. A separate
  altitude comparison shows a rise from 400.0 to 435.4 km in
  [portrait](evidence/burn.png), [landscape](evidence/planwide.png) and
  [desktop](evidence/desk.png). The [measured result](evidence/result.png)
  was 0.20 m below the prediction on this flight. The comparison explains
  the difference between an instant forecast and an actual engine burn.
- The [flight controls](evidence/steer.png) leave the ship in view.
  Rotation and translation sit on opposite sides. **Hide tips** leaves
  guidance active, **Abort burn** cancels it and **Resume** continues a
  paused flight. The pilot can choose **Fly silent** once in this browser
  and re-enable sound at the speaker.
- At Meridian, guidance brakes and the pilot chooses [Capture](evidence/capture.png).
  [Reloading at the berth](evidence/refit.png) kept the Cobalt hull and
  Spectrometer. Departure states the release speed.
- [Pause after landing](evidence/landing.png) keeps pad clearance and
  surface-relative velocities on screen. A hard impact, retry, stable
  touchdown, [first walk](evidence/walk.png) and reload on foot all
  worked. The camera clears the ship so the sample site is visible.
- Autopilot keeps the promised 1× after jump review. System and Atlas
  disambiguate destinations. Framing explains when another body blocks
  the target. The Observatory controls leave room for the subject.
- Earth Return explains the rotating speed reference, the need to
  [decide before clearance falls to 830 m](evidence/return.png) and what
  **Wait** does. Repeated Escape cannot cancel the prepared descent.
  The tutorial yields while that decision is open. Desktop and touch
  flights landed, previewed sunset, took off under power and held a
  [20 m hover](evidence/hover.png). Both resumed the original flight
  with the expected fuel and could start a fresh return.

### How much of the view stays open

All [58 individual frames](evidence/hud-counts.csv) met the
[85% clear-view target](../../../docs/ART_DIRECTION.md#how-to-measure-an-open-view).
For each frame, the test took a screenshot of the flight, hid the
3D canvas and captured every visible interface pixel against transparency
at the same simulation tick. A second decoder recounted every non-zero
alpha value in the saved PNGs and matched the recorded counts.

| Flight | Cases | Tightest view | Clear |
| --- | ---: | --- | ---: |
| Chromium first survey | 28 | 480 × 320 powered cockpit | 85.05% |
| Chromium opening and return | 15 | 844 × 390 powered cockpit | 85.27% |
| Linux WebKit opening and return | 15 | 844 × 390 powered cockpit | 85.31% |

In the [short cockpit](evidence/short-powered.png), the
[interface mask](evidence/short-powered-mask.png) covers 22,964 of
153,600 pixels at [tick 300](evidence/short-powered.json). That leaves
76 pixels before reaching the limit. On the short opening view, the
Controls label touches the tip of a solar panel. In portrait the log
sits across a cockpit bracket. Both remain readable in these captures.
Check this crowded area again with real thumbs and native fonts.

Two special views also need a small-phone check. At 320 × 480 in the
component playthroughs, the Earth Return prompt covered the tip of the
ship and the lower edge of the black hole's ring faded under the
Observatory controls. The instruments and actions stayed readable.
Hiding the Observatory controls showed the full image. These are
separate from the normal-flight measurements above.

## What the checks cover

All project runs used isolated, expiring Boat sandboxes. Builds used the
pinned dependencies. The checks follow [the public CI workflow](../../../.github/workflows/checks.yml).
The results below are from the local candidate. Counts for focused
reruns overlap with the larger suites.

- TypeScript, lint, formatting, production bundle, notices, craft,
  Earth and lens data validation and eight HTTP checks passed.
- The unit run with full lunar and correction sweeps passed 2,691 tests
  across 278 files. One database-only check skipped in that run. All 50
  save, retired-account and archive-transfer checks passed in a separate
  disposable PostgreSQL 16 cluster.
- Five browsers opened the production build and passed the delivery
  probe. Chromium used software WebGPU. Chrome, Linux WebKit, Firefox and
  Edge used software WebGL2. The graphics, local HTTPS, context recovery
  and warm Observatory checks passed. Firefox and Edge passed 26 device
  checks between them.
- All 12 browser groups on `7e390bbd` finished without retries or
  failures. With the screen matrix enabled, Chromium passed 347,
  Chrome passed 336 and Linux WebKit passed 333. That makes 1,016 passes.
  The suite skipped 11 checks in Chrome and 14 in WebKit by design.
  Matching the test titles from all 12 logs confirmed that every one
  of those cases ran and passed in Chromium. The later targeted tests
  below are separate from this total.
- The control, landing, port, mission art and mission panel groups passed
  142 checks across Chromium, Linux WebKit and Firefox. The planner editor
  and first-burn groups passed eight each.
- The first-survey, Moon warning and opening checks passed on four
  survey layouts and three opening layouts. All eight additional
  onboarding journeys passed in Chromium and in separate fresh WebKit
  processes. The 51 focused flight menu and landing practice checks
  passed in Chrome, Chromium and WebKit. Across those browsers, all 12
  save safety cases passed, including the new selected-slot test.
- Audio tests verified silence, gain, pause, device replacement,
  interruption, Abort and sound controls in 14 applicable cases.
  Two Chromium-only checks were excluded on WebKit. Both desktop and
  phone journeys through the Observatory returned to the original ship.
  Four guidance checks covered cancellation, reload and changing targets.
- Both expedition tests passed on `c2128878` with the same production
  bundle. Desktop used the normal clock. On the phone a real reload
  advanced the browser calendar by a day. It retained all three slots.
  The save date in the capture uses the browser's UTC clock.

### Failures that shaped the final run

- A phone expedition crossed midnight. The game correctly showed the
  previous day's date, but the test expected **Saved today**. The
  [flight checks](../../../tests/e2e/flightAutosave.ts) now compare the
  displayed date and minute against the stored timestamp in the
  device's time zone. Playwright's simulated clock changed the animation
  time origin and hid renderer measurements. The [next-day visit](../../../tests/m6-flight/journey.ts)
  advances the calendar on reload after the jump cooldown and refuelling.
  Animation timing and the renderer's measurements stay native.
- A focused Chrome replay of the shared hover ran out of its 120 seconds
  in the final tap. The trace shows 119.8 seconds used before the thrust
  cut. The test now allows 240 seconds for the three layouts together
  and also checks for **Manual** immediately after the cut. The individual
  control and descent warning assertions retain their original timeouts.
  Two repeats each passed in Chrome, Chromium and WebKit.
  The final combined Chrome rerun then passed all 27 applicable cases
  across flight resume, landing, mode selection and Sandbox orbits.
  The same four files passed 38 cases in Chromium and 26 in WebKit.
- A WebKit onboarding check expected a replacement warning even for a
  new slot. The corrected test checks for an empty destination, reads
  the actual prompt and compares both flights after cancellation and
  reload. Two earlier Linux WebKit runs crashed while creating a page
  or context, before the game loaded. The final eight cases ran one per
  fresh process. This leaves a browser stability question for long runs.
- The first Chrome speaker journey exceeded its 120-second test timeout
  during the final control checks on a busy software renderer. The test
  now allows 240 seconds overall, keeps all tap checks and confirms the
  menu closes and Cut thrust stays visible. The six focused cases and
  the affected browser group passed.
- In the earlier build, a quick key after closing a modal could arrive
  while the ship was still unable to receive input. A real gesture test
  caught this on Execute and Engage in all three browsers tested. Done
  in Settings also reproduced it in both browsers checked. All 18
  focused runs passed after the fix. The
  [test](../../../tests/e2e/flightFocus.ts) sends the next command in the
  event that closes the panel.
- A guest recovery run hit Playwright’s default 30-second overall
  deadline while polling the second save. The trace already showed the
  recovered survey. Nine repeats passed with unchanged game code. The
  test now gives the two launches 120 seconds total, keeping the 60-second
  checks on each save and the assertion that recovery is retired.
- During a stalled graphics request, availability of **Retry loading**
  is separate from terminal startup failure. Slow imagery and a stalled
  adapter both have regressions covered. The restart path reloads the
  document and checks the latest save again.

### Repeating the journeys

Use a fresh Boat fork with the installed browser dependencies and the
matching production bundle. Run the checks in the
[workflow](../../../.github/workflows/checks.yml), including the four
shards of each browser with the screen matrix enabled. The following
additional checks exercise a whole Earth Return, the manual flight
option, the survey, sound and later journeys. Give each a separate
output directory. Playwright clears its output at start.

```sh
pnpm install --frozen-lockfile
pnpm run build
unset M4_FIRST_BURN
out="$(mktemp -d)"
for suite in m4-flight m6-flight m6-guide m6-sound m7-flight m8-hud; do
  OUT="$out/$suite" xvfb-run -a pnpm exec playwright test \
    -c "tests/$suite/playwright.config.ts" --workers=1 --output="$out/$suite/views"
done
xvfb-run -a pnpm exec playwright test -c tests/m6-onboarding/playwright.config.ts \
  flights.pw.ts --workers=1 --output="$out/opening"
```

For the WebKit isolation check, select one case per process with
`--project=webkit -g` and its unique test title, including the layout.
Keep each case’s output in a fresh directory.

## Remaining evidence

Scripted account tests exercised the real game and save API with
synthetic identities. A separate registration attempt in the isolated
Railway Dev environment stopped at **Verifying your request**. It used
the existing Dev deployment. It cannot establish real Clerk sign-in,
transfer or offline reconciliation on this candidate. Test those with
disposable Dev pilots on a matching preview. No production account or
real pilot data was used.

The native acceptance report still lists the Mac, iPhone, iPad and
integrated graphics runs as unknown. A Linux browser with emulated
touch cannot establish thumb reach, native frame pacing, thermal limits
or the sound of a real device. The Mac self-test is owner-operated.
Use the [playtest guide](PLAYTEST.md) to observe fresh players without
coaching, then check interruptions and conflict recovery on the same
build before deciding on broad promotion.
