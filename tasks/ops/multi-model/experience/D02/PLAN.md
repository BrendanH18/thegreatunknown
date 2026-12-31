# D02 · A lesson that flies, and leads to the Moon

From source and captures. Nothing was run. A test flight must confirm **arithmetic**.

## Why the manual course needs a fresh flight

`src/physics/lunarPlan.ts` holds one fixed recipe: 3,128 m/s at one instant, 93.5 minutes after the start, then one fixed correction. `earth()` refuses it unless:

- the ship passes a checkpoint within 200 m and 0.2 m/s. The lesson's 10 m/s burn breaks this.
- `ship.fuel === tank`, exactly. **Any turn breaks this too**, because the turning jets burn about 1 kg/s.

**It can start from the lesson's orbit (arithmetic).** One lap takes about 22 s longer, so the ship passes the departure point 22 s late and already 10 m/s faster. Leave then with about 3,118 m/s and the path is nearly the same. The Moon has moved about 22 km, against a planned pass 5,100 km up.

## 1. What the player sees

| Step | Title | Cue | Line |
| --- | --- | --- | --- |
| Turn | **Turn the ship** | Desktop: **Hold A or D · left stick**. Phone: **Controls → hold Yaw** | Small jets turn you. Your path stays the same. |
| Stop | **Now stop the turn** | Desktop: **Z · left trigger**. Phone: **Tap Stop rotation** | You let go, but nothing in space slows the turn. |
| Scan | **Scan Earth** | As now | Your engines are off. You’re moving so fast that you keep falling around Earth. |

- Keys follow the pilot's bindings. The control in use gets the gold outline.
- Turn completes after 10° of steering, Stop when the ship is nearly still. About 15 seconds.
- **Scan works throughout** and jumps ahead. **Skip** still ends the lesson. **Replay lesson** starts at Turn.
- The outside camera doesn't turn with the ship, so Earth stays in view.
- If the pilot fires the engine and the orbit is still safe: **You fired the engine** / “Your orbit changed. That’s fine. Carry on.” Today the lesson says nothing (`O3/13-early.jpg`).

The briefing's first item becomes “**Turn and survey** Steer the ship, scan Earth and collect dust.”

**Before the burn**, replace “The manual Moon course needs a fresh flight. Return to decline.” with “You can still go to the Moon afterwards.” Autopilot already makes that true.

**On the last card** (D03 decides what comes before it):

- **Fly to the Moon yourself** · “Four burns. You approve each one.”
- **Preview Moon trip** and **Finish**, as now

The first button targets the Moon and opens **Moon course** in Orbit. It is hidden when the course doesn't fit. Phones stack the buttons.

Replace the course's “reopen Orbit within 10 s” with “Use the **Coast** button. The ship lines up by itself.” It did for O2-moon (M12, M13).

## 2. Smallest version

1. The Turn and Stop cards, and the engines-off line.
2. The new sentence before the burn.
3. Accept a few kilograms of turning fuel in `lunarPlan`, so steering alone doesn't cancel the course.

The second change is the course from the lesson's orbit and its button.

Leave out hand-flown thrust (one second the wrong way spoils the course), a general solver, later windows, and a button for a fresh flight, which would set aside the one just earned.

## 3. Where it goes

| File | Change |
| --- | --- |
| `src/game/tutorial.ts` | Stages `turn` and `settle` before `scan`, ahead of the `forecast()` check that answers steering with “Coast at 1×”. New copy. |
| `src/ui/lesson.ts` | Cues in `control()`, short tips, phase 1, outlines, the Moon button |
| `src/ui/index.ts`, `controls.ts`, `compact.css` | Tray outlines, Moon target, stacked buttons |
| `src/cloud/briefing.ts` | First item |
| `src/physics/lunarPlan.ts` | Fuel tolerance. Then find when the ship passes the stored departure point. Suggest the stored velocity after the burn minus the ship's own. Same at the correction. |
| `src/ui/orbit.ts`, `lunarDraft.ts`, `README.md` | Remove “fresh flight” where it no longer applies |

Old local and cloud saves stay valid: no save or shared type changes. With Earth already surveyed, Turn appears only on Replay.

## 4. What could go wrong

- **The later course may miss.** Suggest it only inside limits proven by test flights.
- **The window closes** about 93 minutes of game time after the start. D03's 46-minute coast fits. O3's 87-minute overshoot may not.
- **Gamepad.** Turn, Stop, Scan and Collect work. The planner has no pad buttons today, so a pad-only pilot still can't finish.
- **Crowding.** Portrait fits the card and open tray (`O3/13-early.jpg`). Landscape is unchecked.

Promises touched:

- DECISIONS: “The tutorial changes the path, and an engine upgrade changes the burn duration, so teach the stock course on a fresh Sol flight.” The second change ends this for the lesson's orbit.
- INTERFACES: “The lesson can suggest a destination to the Autopilot panel without changing the ship's target.” The new button changes the target when pressed.

## 5. How to know that it worked

**Tests**

- `tutorial.test.ts`: turn, stop, scan early, skip, replay, fire early, rebound keys.
- `course.test.ts`: turn first, then fly the stock course. Then lesson burns at 1, 2, 5 and 10 minutes, each flown to lunar orbit.
- Browser: 390 × 844, 844 × 390 and desktop, by touch, keys and pad. Update `tests/m8-hud/flight.pw.ts:126` and `burn.pw.ts:196`, which quote the old words.

**Watch five new people.** Do they turn without help? Ask “Why are you moving?” after Scan. Count who chooses the manual Moon course and who reaches lunar orbit.

## 6. Whether to do it

**Yes to the smallest version**: small to medium. It answers “Take the controls” within 15 seconds. The fuel fix is worth making alone.

**Yes to the second change, if the test flights pass**: medium. If they fail, drop the button.

Don't promise a quick trip. O2-moon took about 12 minutes to reach lunar orbit, mostly waiting.
