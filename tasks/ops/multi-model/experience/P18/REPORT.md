# P18 · The owner with one week

I flew nothing. The order is my judgement, and nobody has costed the work.

## 1. Answer

Spend the week on the first half hour. That is what new people will judge.

**With one day: D01's smallest version.** **Try a Moon landing** on the homepage, a gold **Try again** after a crash (fault C), and **Fly from Earth** once landed. The landing and walk already work, and saves don't change.

## 2. The week, in order

First, turn your own iPhone during a flight. Rotation broke in the emulator (P05, P14). If it breaks there too, fix that first.

1. **The Moon link**, as above. Small.
2. **Next: Ejecta ridge** after the first sample (P34), where they would get stuck. Small.
3. **Lesson and Moon course repairs.** Small each:
   - Refuse a burn the ship can't line up for in time (P32).
   - Say "You're still at 400 km. You'll reach 435 km in about 46 minutes."
   - Allow 250 kg of steering fuel in the manual Moon course (E1).
   - Say that its first burn misses on purpose, and landing needs a refuel at Far Lantern (P22).
   - Replace "Autosave paused" with "Saves after this burn" (D04 row 4).
4. **Fuel warnings during burns**, and a tow refusal that gives the reason and offers the earlier checkpoint (faults A and B). Small to medium.
5. **Pace 4× in Autopilot**, with "Burn left". A Moon trip drops from 8:27 to 3:13 with an identical flight (E3). Start every burn at 1×. Medium, the riskiest item.
6. **Two next jobs under a filed report** (D06). Medium. Drop this first.

Last day: build nothing, and play the whole path on a real computer and phone.

## 3. What stays out

| Idea | Why |
| --- | --- |
| Saturn link | Cheap, but it arrives with no next step or way back to Earth. Add both first |
| **Coast to high point** | The sentence in item 3 gives much of the value |
| Turn and Stop lesson steps | Lesson skippers never see them. Question 2 helps everyone |
| Moon course from the lesson's orbit | Proven (E1), but medium. Week two |
| Arrival choice and new looks | Best cure for sameness, but they touch mission advice. Week two |
| Stronger engines, new merit | E2 estimates that 188 of 1,083 arrival worlds would become traps |
| Mars as a next goal | D06 suggests it. P21 calculates that a landed ship can't climb back |
| Landscape keys (fault D) | Practice hovers on Rate, so the keys can stay closed |
| Earth Return | Don't link it until its speed and retry are fixed |

## 4. Only the owner can decide

1. **May the Moon link skip the first-flight briefing?** Yes. Offer the lesson at Earth.
2. **Should turns stop when the key is released on new flights?** Yes, with Manual one press away. P25 and P32 both met endless spin. If yes, add it to item 3.
3. **May Autopilot burns run faster than 1×?** Yes, at 4×. This replaces `DECISIONS.md:389`.
4. **Who sees it first?** Orbital mechanics players. Promise a hand-planned flight to lunar orbit, not to a landing.

## 5. What the draft misplaces

**Buried or missing**

- Missing: iPhone rotation and endless spin.
- Also missing: one tap of steering closes the manual Moon course (`lunarPlan.ts:115`), which the draft's audience will try.
- The impossible lesson burn is marked PENDING. The source supports P32: Execute checks only that ignition is ahead (`planning.ts:303`).
- Waiting (69% of the long flight) isn't in "Before promotion".

**Too high**

- "Rewards unsaved" lasts about 0.1 s. "Autosave paused" covers 86% of a Moon trip (E3). Keep only the second.

## 6. Is the draft easy to act on?

Not yet. Ten changes, twenty faults and six ideas compete, and the decisions come late.

- Open with one page: verdict, week's list, questions.
- Move changes 7 to 10 under "Later", and minor faults to an appendix.
- Cut "Untested ideas" and the evidence column.
