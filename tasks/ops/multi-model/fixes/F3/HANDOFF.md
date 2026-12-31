# F3 · Turn time

Execute rehearses attitude, spin, steering fuel and ignition once on a copy
using real guidance. The lesson offers **Use 60 s**, explains unarmed expiry
and lost alignment separately and uses the requested Moon wording.

## Evidence

Before the fix, the 130°/17 s test armed and Chromium restarted countdown.
Both browsers initially hid the desktop refusal below the editor.

Compared Execute with unguarded flight computer outcomes for 10 m/s burns
at 0–180° by 10°, with leads of 0.1, 10, 12.9, 16, 17, 20, 22, 24, 26, 30 s
and settling ±1 tick (minimum 2 ms). Each tank (18,000 and 25 kg)
gave these counts, 2,280 trials total.

| Spin rad/s | Refused | Armed | Refused but would fly | Armed but missed |
| --- | ---: | ---: | ---: | ---: |
| Still | 118 | 110 | 0 | 0 |
| Pitch −0.375 | 117 | 111 | 0 | 0 |
| Pitch +0.375 | 142 | 86 | 0 | 0 |
| Roll 0.45 | 123 | 105 | 0 | 0 |
| Mixed | 123 | 105 | 0 | 0 |

Mixed rates were (−0.12, 0.35, −0.08). Arm took 0.48 ms median,
1.25 ms p95 on Boat (Node). All 132,056 ticks across 48 Autopilot burns
matched original commands, ship, guidance and navigation.

Type checks, ESLint, Prettier, the bundle and 460 unit tests in 15 files passed.
All 18 browser suite checks passed, including six WebKit checks rerun
after the combined command timed out.
The manual refusal was visible at 1440 × 900, 390 × 844 and 844 × 390
in Chromium and WebKit. WebKit measured 99.945% visibility on desktop,
so the test uses the suite’s 99% threshold.
On a fixed clock O12’s pitch gave 111° after 4.4 s and 130° after 5.3 s.
Both browsers refused 17 s. Retiming, the 30 s turn and aligned 16 s burn
each raised apoapsis 35.4 km.

## Integration

Outside F3, `src/flight/lesson.ts` passes the turn result and `src/ui/orbit.ts`
scrolls refusals into view (one line each). Tests cover actions, tutorial,
M6 burn and M8 HUD.

No native device checks. Assumes uninterrupted guidance, bounded at 30,000 ticks.

Suggested INTERFACES.md text

> Execute checks whether guidance can settle by ignition. Refusal keeps the
> chart paused for retiming. Autopilot hands burns directly to live guidance.
