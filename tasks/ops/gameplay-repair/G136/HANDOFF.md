# G136 · Cut during an Approach check

On Boat `bx_vucwph2a` at `a2e8bab1`, the OP84 probes reproduced a burn
after Cut. With 12,000 kg of fuel at 107 km over the Moon, Damp held
the ship at zero trim while Approach checked fuel. After 15 ticks, X
left the check running. Within another 400 ticks the computer had
started lowering periapsis. In a separate quoted descent to 250 m,
tapping Approach once a second below 5 km produced 135 instructions to
start the program already flying.

## Flight behaviour

Abort and Disengage now withdraw the pending request even when no
assist has taken control. A throttle release alone leaves it running.
On Damp, X keeps the hold and reports “Approach check cancelled” on
the deck and through the HUD reminder for up to five real seconds.
A new request clears the notice. X while paused keeps existing trim
and the deck adds “throttle set”. An armed countdown still aborts and
keeps the unspent node. Deck Cut still reports “Engines off”.

The local pilot and the deck share the reason for requiring an orbital
descent. If the quoted descent is already flying, the refusal names the
selected height and suggests trying Approach at hover. Other refusals
and the local pilot's acceptance criteria are unchanged. The deck and
simulation show 1× during the check. A requested 4× resumes on refusal.

## Evidence and limits

Six of seven [focused cases](../../../../tests/orbitalApproach.test.ts)
failed on the base. The direct deck Cut case already passed. All seven
passed after the repair, including the flight through 4,800 m to the
quoted 250 m hover and a deliberate local Approach to an 8 m pad gap.
The repeated-tap probe produced zero incorrect instructions and handed
over on the same tick as before. The Damp probe stayed idle and spent
no fuel.

All 298 tests across 16 files passed with three workers, including 43
orbital Approach cases. Project typecheck and scoped ESLint and Prettier
passed. The four source and test files matched their local Git blobs.
Four additional temporary probes used the real input handler with
synthetic events for X, paused X, Space then X and gamepad B. Each
dispatched Abort followed by zero throttle and left all 12,000 kg
aboard after 400 ticks. Boat returned 404 after deletion.

These checks were headless. The lead owns browser verification,
including notice visibility on compact decks, and the Opus recheck.
