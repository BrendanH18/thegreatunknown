# F3 review · Claude Opus 5.6 High

**Approve with small corrections.** The check is right. Its words fail for a fast spin.

## Corrections

1. **"Increase T+" is false when spin is the cause, and loops.**
   `src/flight/planning.ts:67`. Beyond 90 s Execute coasts and leaves 40 s to
   turn, however late the burn. In game: hold W for 30 s (7.5 rad/s), then
   Execute at T+30, 120, 600 and 3,600 s. All refused, same words, at
   four screen sizes. The old code missed but stopped the spin. In the lesson,
   from 15 rad/s, **Use 60 s** loops (unit test). The Stop rotation message
   needs about 125 rad/s; saves allow under 100. Smallest change:
   `return phase === 'fuel' ? 'fuel' : guide.stats().ignition - now >= alignment ? 'spin' : 'late'`
   and, on line 31, "Spinning too fast · return to flight and use Stop rotation".
2. **A valid lesson burn can be called late.** `src/game/tutorial.ts:343`.
   After "Too late to line up", add T+60 before the forecast finishes: "Too late
   for this burn · Set T+ to 60 s". New in F3, seen in a unit test
   only. Use `(committed || !late || node !== accepted)`.
3. **No test covers spin through a warped coast.** Deleting line 57, or passing
   `now` for `brakeAt` on line 330, leaves all 126 action and tutorial tests
   passing.

With 1 and 2 applied, the false words go and those tests pass.

## Measured

- Old against new code, 1,400 random flights, 1,579 decisions: no wrong
  refusals or missed turns. 0.3–2,500 m/s, all directions, engines 0–3,
  12–18,000 kg, spin to 7 rad/s, coasts, second burns.
- One wrong refusal in an earlier batch: 6.9 rad/s, 100× coast dropped to 1×.
  Left at 100×, it misses.
- Low frame rates can't feed uneven steps: the loop always steps 1/60 s.
- Longest press, 30,000 steps: 30 ms, or 161 ms with Chromium slowed 6×.
- `fly()`, Autopilot, ticks and ship code are unchanged. Refusal keeps the path.
- Three messages fit at 390 × 844, 844 × 390 and 320 × 568, in a
  `role="status"` region. No screen reader ran.
- After **Return to flight** and Stop rotation, Execute arms.
- "Burn wasn't armed" and "Too late to line up" were true where tried.
- Undoing the fix fails six tests. 458 related unit tests pass. `burn.pw.ts`
  passes 12 of 12 in Chromium and WebKit.
