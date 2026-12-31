# D04 · Words for saving and other normal events

Source read at `857d515d`. Nothing was run. Pictures are in the operators' folders.

## 1. What the player sees

**Rule.** Off-white (`--ice`) means the game is doing its job. Amber means the pilot can lose something, or should act. Red means the ship is in danger. Today one style, `.saveWait` in amber, covers all nine save states.

- **First scan and dust, desktop and phone.** The flight log says "Earth orbital dust · +2 resources", with no "Unsaved". The target box says "Saving…", then "Saved on this device" for two seconds.
- **Moon departure.** "Saves after this burn", off-white, for the whole burn. If the pilot collects something during it, amber "Reload loses rewards" appears as it does today.
- **Landing.** "Saves after landing" until the ship has settled.
- **Crash in Moon practice.** "Hard landing · 10.1 m/s down, engines off. Aim for 0.5 m/s." **Try again** is gold and first.

On phones the save line keeps its place, in the target box or beside the entry readings on the landing deck. The longest new line, "Saves after this burn", is one letter longer than "Reload loses rewards", which fits there today. "Still saving" uses the existing two-line form.

### Saving, in flight

Text is in `src/ui/index.ts:249-291`, states in `src/flight/flightProgress.ts:549`. "Help" is the button's tooltip and spoken description.

| # | When | Today | New | Why |
| --- | --- | --- | --- | --- |
| 1 | Reward earned, write under way (`pending`) | "Rewards unsaved", deck "Rewards unsaved · Wait to reload", amber | "Saving…", off-white. Help: "Saving on this device. Wait a moment before reloading." | Normal, and follows a promise to save (`O2/13-dust.jpg`) |
| 2 | Same, still going after 5 s | Same as 1 | "Still saving" / "Wait to reload", amber | Keeps the warning when a write is slow. It may take up to 60 s before it fails |
| 3 | `pending` becomes `ready` | Nothing | "Saved on this device", off-white, 2 s | True only then: the write is verified. Doesn't claim a cloud copy |
| 4 | Burn or Autopilot burn, no new rewards (`blocked`) | "Autosave paused", deck "· Wait to reload", amber | "Saves after this burn", off-white. Help: "Reloading now goes back to your last save. Anything you scan before the burn ends is saved then too." | On screen for minutes (`O2/68-firing.jpg`) |
| 5 | Descent, hover, settling or flight in air, no new rewards | Same as 4 | "Saves after landing", off-white. Help: "Reloading now goes back to your last save. Land, or fly back to open space, to save." | Shown at touchdown (`O1/48-touchdown.jpg`) |
| 6 | Climbing from the ground, no new rewards | Same as 4 | "Saves in open space", off-white. Help as 5 | "After landing" would be wrong (`O3/61-climb.jpg`) |
| 7 | Station controls open, not docked, no new rewards | Same as 4 | "Saves when docked", off-white. Help: "Dock or close station controls to save. Reloading now goes back to your last save." | Normal docking |
| 8 | Untouched practice hover (`approach`) | "Land to autosave", amber | "Saves after landing", off-white. Help unchanged | Nothing has been earned yet |
| 9 | Any other `blocked` cause, such as a broken visit log | "Autosave paused", amber | **Unchanged** | May never clear by itself |
| 10 | Flight has ended, behind the crash card | "Autosave paused", amber | Nothing | The flight is over (`O3/35-crash.jpg`) |
| 11 | Reward earned during a burn or docking (`blockedWithRewards`) | "Reload loses rewards", amber | **Unchanged.** Help adds "Saves after this burn" or "Saves when docked" | Real loss (`O1/37-lunar-dust.jpg`) |
| 12 | Reward earned near the ground (`landingWithRewards`) | "Land to save rewards", amber | **Unchanged** | Real loss, and says what to do |
| 13 | Save changed elsewhere, storage failed, pilot changed | Three two-line warnings, amber | **Unchanged** | Real loss |
| 14 | Flight log after a reward, state 1 | "Unsaved · Earth · 288 K · +4 data", white | "Earth · 288 K · +4 data" | The reward is the news |
| 15 | Flight log after a reward, state 11 | "Unsaved · Moon orbital dust · +2 resources" | "Moon orbital dust · +2 resources · Saves after this burn" (or "when docked") | Reward first, truth kept |
| 16 | Flight log after a reward, states 9, 12 and 13 | "Unsaved · …" | **Unchanged** | Needs action |

### Saving, in menus

| # | When | Today | New | Why |
| --- | --- | --- | --- | --- |
| 17 | New & saved flights, write under way (`flightProgress.ts:597`) | "Autosaving…", white | "Saving…" | One word for one thing |
| 18 | Same, rewards queued and nothing blocking | "Rewards unsaved · Wait for autosave before reloading" | "Saving your rewards · Wait a moment before reloading" | Normal |
| 19 | Same, rewards blocked | "Rewards unsaved · " + advice | **Unchanged** | Real loss |
| 20 | Same, no rewards, blocked | "Autosave waiting for safe flight" | The words of 4 to 7. Otherwise unchanged | "Safe" suggests danger (`O2/70-safe-save.jpg`) |
| 21 | Same, edit queued | "Autosave pending" | "Saving soon" | Plain |
| 22 | Line below, Autopilot burn, no rewards | "Keep Autopilot on until the manoeuvre finishes", amber on brown | "Your flight saves when Autopilot finishes this burn. Loading before then goes back to your last save.", off-white | Gives the reason and the consequence |
| 23 | Same place, burn plan kept | "Burn plan loads disarmed · Review in Orbit", amber | "Your burn plan is saved. After loading, review it in Orbit and execute it again.", off-white | Normal, and still says that it won't fire |
| 24 | Resume from the interruption copy (`journeyPanels.ts:845`) | "Flight recovered" | "Flight resumed" | Closing a tab is normal. Don't say "where you left off": it can be earlier |
| 25 | Docking panel button (`portPanel.ts:277`) | "Saves / Check autosave" | "Saves / View flights" | Reads like a chore. The accessible description stays |
| 26 | Cloud sync waiting to upload (`cloud/player.ts:53`) | "Saved locally · Upload pending" | "Saved on this device · Uploading soon" | Same truth. "Soon" applies only to `pending`. The "Sync paused" states stay |

### Flight events

| # | When | Today | New | Why |
| --- | --- | --- | --- | --- |
| 27 | Hard landing (`landing.ts:544`, `landingGear.ts:288`) | "Hard landing · check speed, drift and tilt" | One cause, the reading furthest over its limit: "Hard landing · 10.1 m/s down, engines off. Aim for 0.5 m/s." / "Hard landing · Sliding 3.4 m/s. Stop drift before touchdown." / "Hard landing · Tilted 15°. Level the ship first." | The fall was upright and straight. Say "tank empty" if it was. Keep the prefix: tests and players know it |
| 28 | Landed on water (`landing.ts:541, 585`) | "Water or shoreline" | "Landed on water or shoreline · Choose dry ground" | A cause, not a label |
| 29 | Crash, and this flight has no save of its own | Gold **Load save** opens another flight. **Try again** is second | **Try again** gold and first. The other button names its flight: "Load Exploration · Earth" | Gold led away from the retry (`O3/35-crash.jpg`) |
| 30 | Crash, and this flight has its own save or earlier checkpoint | Gold **Load save**, or **Load earlier checkpoint** | **Unchanged** | Try again starts a fresh journal. Gold must not lead there when progress is saved |
| 31 | Burn firing (`ui/guidance.ts:16`) | "Duration 317.5 s", fixed | Before ignition: "Duration 317.5 s". Firing: "Time left 204 s", counting down, then "<1 s" | A number that never moves looks stuck. Use ignition + duration − flight time, never below zero |
| 32 | Autopilot braking into orbit (`game/guide.ts:125`) | "Impact risk · Check periapsis", red | "Impact risk without thrust", amber, only while Autopilot's engines fire | O3 row 76: a normal capture. The phrase exists and tells the pilot not to disengage. Red returns when thrust stops |
| 33 | Fuel at or below 1,800 kg, main readout and landing deck | "934 kg", white | "934 kg · Low", amber. Once, on crossing without Autopilot: "Low fuel · Under 1,800 kg left" | The one place that is too calm (`O3/64-low.jpg`). `guide.ts` already uses 1,800 kg |
| 34 | Tank empty | Dial "No fuel", mass white | "0 kg · Empty", red | ART_DIRECTION: "clear red critical heat, collision and fuel warnings" |
| 35 | Shield at work, more than 20% left (`ui/entry.ts:12`) | "Ablating", gold. Log "Heat shield · ablating", alert sound | "Shield absorbing heat", off-white. Log the same, ordinary sound | This is the shield working. "Shield low", "Shield depleted", "Hot" and "Hull damage" stay |
| 36 | Heat shield card (`ui/upgrades.ts:21`) | "20 MJ/kg ablation in the thermal model · no refill" | "Each kg absorbs 20 MJ of heat" (the number follows the level) | "No refill" is false: **Service ship** restores it free |
| 37 | Buying or trading the shield (`upgrades.ts:42, 129`) | "No refill or repair." | "This doesn't refill or repair your shield. Space stations do that for free." | Keeps the true half, corrects the rest |
| 38 | Lesson, before Execute (`tutorial.ts:85`) | "… The manual Moon course needs a fresh flight. Return to decline." | "… Autopilot can still take you to the Moon afterwards. The manual Moon course starts from a new flight. Return to decline." | Sounded like losing the Moon. The condition stays |
| 39 | Lesson, burn time passed without Execute (`tutorial.ts:59`) | "Missed ignition" | "Burn time passed" / "This burn wasn't armed, so it didn't fire. Open Orbit and plan a new one at T+60 s." | Gives the cause. For an armed burn that ran out of time to align: "Too late to line up" |

### Homepage

| # | When | Today | New | Why |
| --- | --- | --- | --- | --- |
| 40 | "Ready to fly?" (`about.html:336`) | "Play in your browser. No installation required.", always replaced by the script | Its own line, never replaced: "Play in your browser. Nothing to install." The save note follows in `.launch-note` | The best reassurance is never seen |
| 41 | Same, account selected (`home-session.js:98`) | "Flights autosave here. Cloud sync needs an internet connection and an active sign-in." | "Flights save on this device, then sync when you're online and signed in." | Same facts, no demand |

**Checked and kept:** every "You'll lose…" dialog, "Autosave paused · free up space on this device", "Autosave unavailable…", "cannot preserve the previous local save", "Over-budget burns excluded from autosave", "You could be stranded", all descent and terrain warnings, "Autopilot off · Re-engage…", and all save conflicts.

## 2. The smallest version

Rows 1 to 16, 29, 31, 33, 36, 37 and 40. Leave for later: 27 and 28 (they need the crash readings), 32 (a safety display, so review it alone), and the menu wording.

## 3. Where it goes

- `flightProgress.ts`: keep `surveySave()` and its nine states. Return `ready` after `t.endCause`. Add `saveWhen(): 'burn' | 'landing' | 'space' | 'docked' | ''`, using the checks in `journeyRecord.ts:87`. Autopilot `burning` is `burn`. Autopilot `steering` is `landing` for a descent and `space` for a climb. An unknown cause returns `''` and stays amber. Never show "Saved on this device" when `ready` comes from a crash.
- `core/contracts/runtime.ts`: one optional `Session.saveWhen`. Pass it on beside `watchSurveySave` in `actions.ts:936`.
- `ui/index.ts`: words, the 5 s and 2 s timers, and a `quiet` class. `flightSpace.css:118`: its colour.
- `ui/flightMenu.ts:280`: gold only if `choice.value === picked`, which starts as this flight's mode, and only for a recovery copy of the same mode. Move **Try again** first in the DOM when it is gold.
- `ui/guidance.ts`, `upgrades.ts`, `entry.ts`, `landing.ts`, `tutorial.ts`, `about.html`, `home-session.js`: text.
- README lines 344 to 346 and INTERFACES lines 2096 to 2104 describe the old words.

No save format, slot or cloud type changes, so old and cloud saves are untouched.

## 4. What could go wrong

- **A calm line hides a real loss.** DECISIONS.md: "Show that autosave has paused before a survey. Warn of losing earned rewards only when the checkpoint actually lacks them." Rows 4 to 7 still show the pause, and row 11 keeps the warning. The visible "Wait to reload" goes when nothing new was earned. A long burn can still be lost by reloading, and only the help and the menu say so.
- **A promise that isn't kept.** "Saves after this burn" is wrong if the cause is something else. That is why unknown causes stay amber.
- **Gold on Try again** must never appear when this flight has its own save.
- **Row 31** is an estimate. If thrust tails off, "<1 s" may stay for a moment.
- Row 31 overlaps D05, rows 38 and 39 overlap D02, and row 24 overlaps D10. Agree on one owner for each.

## 5. How to know that it worked

- Unit: every `check()` reason maps to the right `saveWhen`, and an unknown one to amber. "Time left" falls and never goes negative.
- Browser: extend `countdown-save`, `survey-save`, `flight-recovery` and `save-safety`. Hold a write for 6 s and expect amber. Collect during a burn and expect "Reload loses rewards". Reload during a burn and compare the result with the help text.
- About a dozen test files quote the old words. Change expectations only where this table does.
- Screenshots at 1440 × 900, 390 × 844 and 844 × 390, with the landing deck open.
- Watch a person: do they open the saves screen to check, as O2's second pilot did (B07)? After a crash, which button do they press first, and can they say why they crashed?

**Not known:** how long "Rewards unsaved" stays up on a normal computer. If it is usually under half a second, skip "Saving…" and show only "Saved on this device".

## 6. Whether to do it

**Yes.** Four reviewers reached it on their own, it touches no physics or save data, it corrects a false statement ("no refill"), and it stops the gold crash button from opening another flight. It is slightly larger than "small": the words are easy, but the game must first know why saving waits.
