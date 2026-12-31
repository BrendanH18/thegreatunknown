# F4 review · Claude Opus 5.6 High · `2d5dc1b7`

**Approve with small corrections**

No save is lost or delayed. I found no calm line over an unsaved reward. The
corrections only change words. In a scratch copy, 1 and 3 worked and the 129
`flightResume` and `flightCheckpoints` tests still passed.

## Corrections

1. **A crash says "Autosave pending."** `flightProgress.ts:683`. Moon practice
   link, X to cut thrust, crash, **New flight**: the menu showed it in 2 of 2 runs.
   That save never comes. Base: "Autosave waiting for safe flight".
   Before that line add
   `if (t.endCause) return 'Flight ended · Autosave stopped'`.
2. **Leaving a station says "Saves when docked."** `flightProgress.ts:105`.
   Dock at Meridian, **Depart**, **Move clear**: it stayed for all 60 s, until
   **Close station** saved. It also shows 8,250 km from a station. Use a phrase
   true throughout, such as "Dock or close to save".
3. **"Saves after landing" when no landing is coming.** `flightProgress.ts:133`.
   A 13 km lunar orbit, engine off, showed it for 30 minutes. A pass
   through Earth's air (low point 92 km) showed it for 256 s, then left and
   saved in space. When neither `landing.assisted` nor `landing.local` is set and
   `orbit.periapsis > primary.body.radius`, return "Saves in open space".

Add a test for each.

## Checked on real flight code

- Event to stored save: 0.1–1.9 s after burns (escape, empty tank, second node,
  warp at once, into air) and 0.3–0.7 s after Autopilot burns. Retries run
  every 2 s, so a shorter gap between burns could miss one.
- Every `saveProblem()` text matches. A reworded one falls through to amber,
  never wrong. Unit tests catch burn and Autopilot rewording, not surface texts.
- A reward in mid-burn or mid-docking turned amber in the same step and stayed
  amber through an 8 s write. A failed write and another tab's save did too.
- `checkpointFailed` clears on the next stored save. Retries are unchanged.
- Station line at 1440, 844, 390 and 320 px: one copy, visible, nothing covered.
  One text change per opening.
- With the old `flightProgress.ts`, 23 tests fail. All 28 Chromium cases in
  `countdown-save`, `survey-save`, `spot-links` and `flight-recovery` pass.

## Suspicion, not reproduced

`index.ts:1033`: if landing gear fails to load while station controls are open,
the line could move to the hidden Target box. Skip the move while `landingOpen`
is set.

## Not tested

WebKit, live cloud, a real screen reader.
