# F2 · Review of 63b14b85

**Approve with small corrections.** No harm found. 250 kg holds.

## Corrections

1. **False reason, `src/physics/lunarPlan.ts:57`.** Steer 306 kg, never burn, open Orbit after the window: "Your orbit no longer matches this course", though the orbit hasn't changed. Say "This flight no longer matches the course." Update the test that quotes it.
2. **The tests don't notice a false Autopilot hint.** They pass with either the Δv or the orbit condition (lines 50 and 51) removed. In the "rails coast" test, after `missed`, assert no "Autopilot" with 7,000 kg, and with periapsis 6,400 km. Tried: each catches its break and the fix passes.
3. **My judgement, `src/ui/lunarDraft.ts:61`.** Nothing mentions executing until **Add burn** is done. At 390 × 844 that button is then below the fold and **Return to flight** is highlighted. Use "Fill draft, then Add burn to preview. Execute next burn flies it."

## Answers

- **Steering:** 37 full headless flights, 0–294 kg, before, after or split, at 50× to 10,000×, including tumbles. None lost the course. Moon passes 4,905–5,100 km, orbits 295–304 × 6,231–6,342 km, 2,024–2,198 kg left.
- **Where it closes:** 271 kg before departure or after one tick of thrust (0.9 kg). Both reasons are true.
- **Other ships:** 54 lunar orbits that never flew the course, 2,425–2,680 kg, were offered **Lower periapsis**. All flew it safely. I flew no foreign flyby to **Brake**.
- **Autopilot hint:** shown in 40 of 41 Earth orbits. Autopilot quoted all 40.
- **Far Lantern:** reachable. The final orbit needs about 1,800 m/s and the ship has under 1,380, so all 37 got the free tow. On an emulated phone, in imported stages: tow, dock, refuel, then an Autopilot descent from 104 km to a stable touchdown with 7,374 kg.
- **After Add burn:** "Coast at 1000× and execute next burn", pressed at once, flew all four burns. From flight, I reopened Orbit 8.7 s after the alert and armed with 30.1 s left. **Plan in progress** still gives the 10 s advice.
- **Loading:** no cycle, and the same files load up front. The Orbit chunk grows 0.8 kB.

## Checks

Types, lint, Prettier, 89 unit tests and browser tests `draft` and `burn` passed in Chromium. Text fits at 320, 390, 844 and 1440 wide. The old code and three deliberate breaks fail the new tests. Not run: WebKit, a real phone.
