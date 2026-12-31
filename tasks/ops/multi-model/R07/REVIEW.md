# V07 · Independent review of R07

Reviewer: Claude Opus 5.6 High. Commit `69955206`, compared with `9eeae26c`.
Sandbox `bx_hu3taf32`, production build, software graphics.

## Verdict: changes needed

Two sentences must change. Both were accurate before R07. The other fixes
hold, and nothing moved at 100% text size. The new strings below are small
enough for a targeted recheck.

## Original findings

| Finding | Result | What I saw |
| --- | --- | --- |
| M10.2 Engine upgrade warning | Fixed | Bought Main engine 1 at 390 × 844. The Moon course then refused and Autopilot → Fly to… → Moon could still engage, as the warning says. |
| M10.3 "Sol flight" names | Fixed, wording poor | No "Sol" mode name is left in the game. See finding 3. |
| M10.4 Recentre camera | Fixed | HUD label, tooltip and key binding agree. No old label is left in `src`, `tools`, `public` or the README. |
| M10 suspicion: Preserved copies | Fixed in the game | Says Account & saves with accounts configured, for a guest and a signed-in pilot, and Import file is there. Says Import & restore without accounts. The README still has the old name, finding 5. |
| M10 suspicion: Landing controls | Partly fixed | One "Landing →" cue remains, finding 4. One new cue misleads, finding 1. |
| M10 suspicion: "maneuver" | Fixed in source | I did not fly an Earth Return to this refusal. |
| M06.2 Text size, in part | Fixed | Briefing, account and transfer pages scale and stay usable. |
| M12.2 Try again note | Partly fixed | The destination is now right. The note no longer says the journal restarts, finding 2. |

## Must fix

### 1. "Landing controls → Cut · 4.5 km" reads as "cut at 4.5 km"

- **Steps:** Two bearings at Enceladus. Abort the survey burn, stop the drift
  with Rate → Zero rates above 4.5 km, then close Landing controls. This is
  the "Rate above Approach range" case in `manual-coast.spec.ts`.
- **Expected:** The cue says to cut now and coast down, as
  "Landing → Cut · Coast to 4.5 km" did.
- **Actual:** "Impact risk · Landing controls → Cut · 4.5 km", above a Pad gap
  of 5.958 km. A pilot who waits for 4.5 km never arrives, because Rate holds
  height. The gap was 5.882 km after 4 minutes and 5.878 km after 8.
- **Frequency:** The cue appeared every time in both engines. I timed the
  wait once.
- **Source:** `src/core/missions.ts:35`
- **Replacement:** `Landing controls → Cut and coast`. With "Impact risk · " it
  is 46 characters and stays on one line at 360, 390 and 844 px wide.
  "Cut, coast down" wraps at 360 px. The open panel still gives the 4.5 km.
  Update `tests/surfaceSurvey.test.ts:862` and `:921` and
  `tests/e2e/manual-coast.spec.ts:277` and `:288`.

### 2. The landing retry note no longer says the ship and journal restart

- **Steps:** Resume a Sandbox flight parked on the Moon with one field sample
  (the `flight-v5` fixture, with the walker back aboard). Launch, choose Cut
  at 26 m and crash. Read the note, then choose Try again.
- **Expected:** The note says that Try again starts with a fresh ship and
  journal, as it did before R07 and still does for ordinary crashes.
- **Actual:** "Restart this Moon landing at the same site." The Field log
  showed 1 sample before the crash. After Try again the ship was 25 m above
  the site with fresh fuel and no Field log. The old flight stays
  recoverable, and the next sentence mentions that, but nothing says the
  journal restarts.
- **Frequency:** 1 of 1 for the lost sample. The phrase is missing from every
  landing retry note: Earth, Mars, Titan, a shared Moon link and a resumed
  landing, on the first and second crash.
- **Source:** `src/flight/journeyPanels.ts:681-685`
- **Replacement:** `Restart 25 m above the same Moon site with a fresh ship and journal.`
  Take the name from the landing's own world, not the crash site. That also
  replaces "Restart this landing at the same site", which does not say where
  a pilot who practised on Earth and crashed on Mars will restart. I read
  that second case in the code and did not fly it.

## Minor

### 3. "Exploration · Earth" does not work as an adjective

On screen, "Fixed Exploration · Earth window · Stock engine, full tank" reads
as a list whose first items are "Fixed Exploration" and "Earth window". Seen
at 1366 × 768 and 390 × 844, every time. Keep the name only where the pilot has
to choose that flight. All in `src/physics/lunarPlan.ts`:

| Line | Replacement |
| --- | --- |
| 32 | `Your orbit no longer matches this course. Check approach and fuel.` |
| 46 | Keep. It names the flight to start. |
| 119 | `The fixed window needs the 400 km starting orbit and a full tank.` |
| 125 | `Fixed departure window · Stock engine, full tank, 400 km start. Check the forecast.` |
| 138 | `Fixed course correction · Check for a Moon crossing before coasting at high warp.` |
| 251 | `This course assumes the stock engine and fuel budget. Plan manually.` |

`tests/m6-lunar-plan/course.test.ts:192` and `:238` require the mode name in
lines 251 and 32, so they change too. Line 212 stays with line 46.

### 4. One cue still says "Landing →"

`src/game/missionBearing.ts:91` shows "Landing → Cut · Keep this orbit" when a
pilot closes the panel with Rate on in a clear survey orbit. Landing is also
the tab that starts a new practice flight. Use
`Landing controls → Cut · Keep orbit` and update `tests/surfaceSurvey.test.ts:831`.
The handoff lists this as outside its scope. Found in source and in that
test, not flown.

### 5. The README still sends pilots to Import & restore

`README.md:352` says to open a preserved copy with Import & restore. On
thegreatunknown.space that button is Account & saves. Use
"**Account &amp; saves → Import file**".

## Checks

**Moon course disclosure.** From an Earth flight with one world surveyed, I
started a fresh flight, selected the Moon and opened Orbit → Moon course. The
course was offered. The previous flight was in the backup with the same
digest, so "This device keeps your previous flight" is true.

**Crash notes.** Destination, button and save sentence agreed for practice on
Earth, Mars and Titan (two crashes each), practice over an existing Sandbox
save (two), a shared Moon landing link (two), a resumed Moon landing (two), a
resumed Sandbox orbit and an ordinary Exploration crash, apart from finding 2.
I did not get a shared orbit link to crash: my deorbit burn was too short. It
uses the same retry data as the resumed Sandbox orbit, which restarted in
Moon orbit as expected. Earth Return has its own ending and does not use this card.

**Text size.** Briefing (Earth, The Great Unknown, invalid seed, Sandbox,
signed in), account, manage account, transfer review and transfer done:

- At 100%, every element matched the old build in position, size and font at
  1366 × 768, 1920 × 1080, 390 × 844, 360 × 640 and 844 × 390, in Chromium and
  WebKit.
- At 150% and 200% there was no sideways scrolling, no overlap and no
  unreachable control in either engine. The transfer list scrolls above its buttons.
- Chromium also passed with a real 32 px default font and a 24 px minimum
  font. Playwright's WebKit has no minimum font setting, so that is untested.
- At 200% on a 360 px phone, the closed "The Great Unknown" menu loses part of
  its last letter. The heading below repeats the name. No change needed.
- Clerk's own sign-in form was a stub, so its scaling is untested.

**Tests.** With the new tests on the old source, all 8 selected browser tests
and 14 unit tests failed, covering every changed area that has a test. On R07:

| Run | Result |
| --- | --- |
| Related unit files | 183 passed |
| Eleven browser specs, WebKit | 129 passed, 1 skipped |
| Eleven browser specs, Chromium | 129 passed, 1 failed |
| `burn.pw.ts`, not run by the builder | 8 passed, 4 in each engine |
| Type check, and lint on the changed areas | Passed |

The Chromium failure was "Rate above Approach range" in `manual-coast.spec.ts`,
which reached its 3 minute limit while other jobs shared the sandbox. It
passed alone in 1.4 minutes.

No code compares the changed `bearingSteps` text with a stale copy. The panel
and warning code use the shared constants.
