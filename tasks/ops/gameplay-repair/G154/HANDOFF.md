# G154 · Braking through the low fuel warning

The [flight tests](../../../../tests/landingBraking.test.ts) start at 5.5 m
in Sandbox with seed 1, fly at 60 Hz and sample every half second. On
`f1942b79`, a powered Settle showed **Low fuel · Impact risk** during the
braking turn on Europa, Ganymede and Callisto at East 1 m/s. The longest
interruption in the OP97 probe was 2.5 s on Callisto. On the Moon at East
2 m/s it also appeared after Zero rates and again during Settle.

The active Settle cue now allows tilt below 15° with thrust and at least
3 m clearance. A powered hover with enough fuel can keep **Stopping drift**
while levelling through 0.5 m/s. The limits for recommending Settle and
the actual gear limits are unchanged. All four ships landed intact under
power. The fifth test checks that adverse readings still warn.

With the panel advice from `4dbff729` and this cue, the 3 m Io probe at
East 3 m/s showed **Stopping drift** at 5.5 s after Zero rates and Settle
at 6 s with both 47 and 65 kg. After another 3 s the lighter load showed
**Impact risk · Try Settle**. Both landed intact with 0 and 2.55 kg left.

## Late reactions

In the lunar OP97 probe, allowing 3 s per command landed the 8 m, 66.73 kg
starts at East 1.5 and 3 m/s. Ignoring the first 9 s of advice before
responding took both past the point where Zero rates worked. Immediate
Settle at the same delayed response saved both. At East 3 m/s a delayed
direct Settle from a 3 m start with 46.51 kg also worked, but from 2.5 m
with 44.49 kg it crashed with 5.34 kg left. Both showed 1.92 m/s drift
half a second into Settle. Prompt Zero rates saved both. Low fuel alone
cannot tell when it is safe to skip braking, so the pilot still needs
to act promptly at high drift or low clearance.

On Boat `bx_23dpatbd`, all 56 tests in landingBraking, landingReserve,
landingSite, panelDescent and landingRisk passed. The five braking cases
passed again with added guard checks. Scoped ESLint, Prettier and
`pnpm exec tsc -p tsconfig.node.json` passed. Io used a separate
simulation probe. No browser or device runs. Boat returned 404 after deletion.
