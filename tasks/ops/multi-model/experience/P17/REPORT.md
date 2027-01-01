# P17 · Do the plans fit together?

Checked in the source. Nothing was run.

## 1. Answer

Not if all twelve are built at once. Seven plans edit `ui/index.ts`, five edit `compact.css` and five want the mission strip. They fit in three waves, one owner per file, without D09.

## 2. Conflicts

**Files**
- `ui/index.ts`: D02–D06, D11, D12. `actions.ts`: D03–D05, D07, D11. `runtime.ts`: D03, D04, D06, D08, D11.
- `missionBrief.ts`: D06, D08, D09. The Mars fix and D08 share `missionLaunch.ts`.
- `Autopilot.limit()` sets the warp limit. D03 caps it and D05 reuses it for Pace. Keep two values.

**Screen**
- **Phone warp row:** D11 adds a camera, D05 keeps the arrows during burns, D12 moves the row down. Warp already moves into the guidance box on coasts and disappears during burns. Place the camera separately.
- **Mission strip:** D06's goal, D10's Missions button, D11's new star, D07's look, D08's landable moon. Order: warning, message, mission, goal. One arrival line.
- **Lesson's last card:** D01, D02 and D03 add buttons. Use **Fly to the Moon yourself**, **Preview Moon trip**, **Finish**, with D01's link below.
- **Landed panel:** D01 and D11 add to it. D12 shrinks it but never draws it.

**Words**
- D04 "Time left", D05 "Burn left": use D05's.
- Unarmed burn: use D03's words, plus D04's "Too late to line up".
- D04 says "on this device", AGENTS.md "in this browser". Choose one for guests.

**Crash button.** D01's rule still leaves gold on an Earth checkpoint or recovery copy. Use D04's.

**Saves.** Only D09 is risky: an older tab or a rollback can reject a save made under the new merit.

**Rules to amend first**

- AGENTS (owner decides): guests go straight to the briefing (D01, Saturn).
- INTERFACES: homepage checks only slot keys (D10, owner decides), phone warp placement (D05), lesson doesn't change the target (D02).
- DECISIONS: burns run at 1× (D05), course needs a fresh flight (D02), Moon button only quotes (D03).

The draft says that pausing after an absence amends INTERFACES.md. I found no such promise; D10 means the homepage line.

## 3. Plan steps that must change

- **D01:** add Saturn, with **Fly to Titan** on arrival (P28, P31).
- **D02:** allow 250 kg in every fuel check. Offer the course up to 40 km off the departure point and two orbits late (E1). Say that the first burn is meant to miss and that landing needs a refuel (P22).
- **D03:** the station check is settled: 164 kg to Meridian (E1). Refuse Execute without time to turn (P32).
- **D04:** show "Saving…" only after one second (E3). Drop rows 31 and 38; D02 makes 38 false. Row 33's low-fuel warning comes after escape, so add "Leaving Earth · Cut engine" (P26).
- **D05:** 4× only. Return to 1× after a pause and for each burn. Allow 5 minutes for corrections (E3).
- **D06:** make the goal a button (P32). Add Second camp and Ground truth (P27). Leave Mars out until its landing offer is fixed (P21).
- **D07:** use E2's limits. Ice resembles pale rock, so name the kind.
- **D08:** show D07's look and preselect an unseen one.
- **D09:** wait. Engines would turn 188 of 1,083 arrival worlds into traps (E2). Ranks ran out at minute 25 (P27).
- **D10:** the card must mention an empty tank (P26).
- **D11:** put the on-foot message in the walking panel (P29).
- **D12:** include landscape keys (P25) and the Mark state (P34).

## 4. Order of work

**Agree first (one integrator):** optional fields `saveWhen`, `cap`, `suggestion`, `arrivalId` and `look`, wired through `actions.ts`; lesson hooks in `index.ts`; words, strip order and rules. Only they edit README, INTERFACES and DECISIONS.

| Wave | Agent | Owns |
| --- | --- | --- |
| **1** | Homepage: D01, Saturn, D04 | `about.html`, `home.css`, `home-session.js` |
| | Crash (C), **Fly from Earth** | `flightMenu.ts`, `ui/landing.*` |
| | Lesson: D02, D03 | `tutorial.ts`, `ui/lesson.ts`, `lunar*.ts`, `orbit.ts`, `briefing.ts` |
| | Save words, fuel (A), goal button | `ui/index.ts`, `flightProgress.ts`, `journeyRecord.ts`, `guide.ts`, `entry.ts`, `upgrades.ts` |
| | Tow (B) | `meeting.ts`, `portPanel.ts` |
| | Landscape keys (D), wave 1 styles | `hud.css`, `compact.css`, `flightSpace.css`, `controls.ts` |
| **2** | Pace, "Burn left", pilot's names | `autopilot*.ts`, `pace.ts`, `guidance.*`, `index.ts`, `actions.ts`, `hud.css`, `compact.css` |
| | Next jobs, Mars, Jupiter dust | `nextGoal.ts`, `mission*`, `campaignHint.ts` |
| | Looks, touchdown colours | `rockLook.ts`, `planetary.ts`, `formation.ts`, ground shaders |
| | Next site, Mark, crash cause, Pace near ground | `expedition.*`, both `landing.ts` |
| | Pause after an absence | `play.ts` |
| | Earth Return speed, retry | `tools/flight/` |
| **3** | Arrival choice and line | `orbits.ts`, `journey*.ts`, `atlas*`, `surveyDestinations.ts`, `missionLaunch.ts`, `missionBrief.ts`, `actions.ts` |
| | Phone panel, planner, camera, keys, focus, speaker | `index.ts`, `glass.ts`, HUD CSS, `ui/landing.*`, `arrival.ts`, `orbit.ts`, `chartSurface.ts`, `bindings.ts`, `settings.ts`, `flightSound.css` |
| | Copy link in preview | `photo.ts`, `photos.ts` |
| | Homepage line | `archive*.ts`, `home-session.js` |

Promote after wave 1 and a check on a real computer and phone.

**Later:** D10's card, after D06. D09, once the game warns about worlds a ship can't leave.

**Cut:** D12's bottom row, 16× on touch, D11's banners, cues and Autopilot camera, D10's account wording and import, D06's Moon-walk line and settings, D08's low sun.

**Can't tell:** whether the lesson card fits a phone held sideways.
