# D05 · Pace and honest times in Autopilot

**Do it: Pace, a burn that counts down, and real minutes. Leave the 90 s notice alone.**
I ran nothing. This comes from the source and captures.

O1 spent 26.4 minutes held at 1×. By my arithmetic that becomes 7.7 at 4× and 3.0 at 16×.
The first Moon trip falls from 8:30 to about 3:15 or 1:55.

## 1. What the player sees

1. **Plan.** Under “Est. arrival T+ 14 d 12 h”, a new row: **Time to fly · 8–11 min**.
2. **Countdown.** The warp arrows, dimmed today, work. Their label changes from “Time warp” to
   **Pace**, at **1×**. Faster gives 4×, then 16×. `[` and `]` do the same. Flight log:
   “Pace 4× · steer to take over”.
3. **Ignition.** From 5 s before to 5 s after, the ship flies at 1× and the label reads
   **Pace set**. Then the chosen Pace returns.
4. **Burn.** “Duration 223.8 s” becomes **Burn left 187 s**, in game seconds.
5. **Cutoff, planning, takeover or fault.** 1× at once.

Phones hide the arrows during burns (`O3/68-frame.jpg`). Portrait puts them in the guidance
box beside **Disengage**, as coasts do. Landscape keeps them in the header.

## 2. Smallest version

Pace on Autopilot burn legs, using the existing arrows, plus “Burn left” and “Time to fly”,
which can ship first.

Leave out hand-planned burns, the lesson, descents and climbs (Landing controls has Pace),
Skip to ignition, a remembered setting and the 55 s notice.

## 3. Where it goes

| File | Change |
| --- | --- |
| `src/flight/autopilot.ts` | `limit()` steps Pace while `phase` is `burning`, except in `descend` and `ascend`. `pace(time)`, already called after every tick, sets the effective value. `reset()` clears it |
| `src/flight/pace.ts` | Use that value. Apply the 4 ms budget that Fast has |
| `src/core/contracts/autopilot.ts`, `src/flight/actions.ts` | Optional display fields, the message |
| `src/ui/index.ts`, `guidance.ts` | Arrow states, label, refresh check, “Burn left”, `placeCoastWarp` |
| `hud.css`, `guidance.css`, `compact.css` | Show the arrows during burns. A survey receipt uses that row today |
| `src/ui/autopilotPrograms.ts`, `autopilot.ts` | The estimate, its row, and “Burns and the hover run at 1×” |

Local and cloud saves don't change. Pace lives in memory, and Autopilot is off after a load.

**Estimate.** Add for each burn 90 s (55 s for local programs) and its duration from
`scheduleBurn`, reducing the mass each time. Add for each coast its length ÷ 100,000, plus 11 s
for slowing down. If the plan lists corrections, add 3 minutes for the upper figure.
With O1's observed burn lengths:

| Trip | Estimate | Flown |
| --- | --- | --- |
| Moon | 8–11 min | 8:30 |
| Earth | 8–11 min | 11:05 |
| Ochre's moon | 7–10 min | 7:25 |

Three trips are a fit, not proof.

## 4. What could go wrong

**Is it the same physics? Yes.** `DECISIONS.md:389` says: “Burns always run at 1×, as manual
burns do … Warping the wait would need a different attitude model.” That is true of warp, which
lengthens steps. Guidance rejects any over 1/60 s (`src/ship/guidance.ts`). Pace repeats them. The landing panel already flew an Autopilot countdown and burn at 16× (O1 row 49).
`DECISIONS.md:634` says “Faster pacing repeats short steps.” Add a dated decision that
supersedes line 389.

| Event | Result |
| --- | --- |
| Takeover | Input is read before each step. The first step disengages and ends the batch. But half a second of reaction at 16× is 8 s of thrust, about 110 m/s leaving Earth. So 4× comes first |
| “A hand-flown ship never runs faster than the display says” (`DECISIONS.md:1371`) | Kept: disengaging clears Pace |
| Tab hidden | The clock stops, as today. Return at 1×: clear Pace on `visibilitychange` |
| Window unfocused | Flies on, paced |
| Slow frame | The loop catches up at most 8 ticks, or 128 steps at 16×. The budget holds that to about 32 ms. Pace then falls short of its label |
| Missed ignition, lost alignment, no fuel | Checked on every step. Autopilot disengages at 1× |
| Autosave | Still refused during a burn, for less real time. Resumes between legs |
| Planning | Must stay at 1×. Each step may search for 2 ms, so 16 would take 32 ms |
| Scan or dust on arrival | 90 s becomes about 10 s at 16×. A scan took O1 4 s |

**Cost on a phone.** Up to 16 ordinary steps per clock tick. I found no phone timing.
Landing and docking already run 16× without a budget, which proves little.

**55 s instead of 90 s: not now.** Turning needs only 25 s. The rest is thinking time. A burn
needs 60 s of notice, so 90 s leaves 30 s, or 3.6 s of computing at 2 ms per tick. The shorter
programs' 55 and 40 s leave 1.8 s. The full Moon quote takes about 0.45 s on Boat, so a slow phone
could overrun. A late departure may wait for another window. A late arrival gets a “Late
capture” or flies past. O1 would gain 4.1 minutes at 1×, but only 1 at 4×. Revisit it with
phone search times.

## 5. How to know that it worked

- **Same flight:** a Moon trip at 1×, 4× and 16× must match in ship, fuel and clock at each
  leg's end, as the Fast test checks for coasts.
- **Stops:** steer, Cut, Disengage, pause, hide the tab, run out of fuel and change primary
  in a paced burn. At most one more step each.
- **Ignition:** 1× on both sides, including burns under 5 s.
- **Layout:** 390 × 844, 844 × 390 and 320 × 568, with a survey receipt showing.
- **Phone:** the owner opens the hosted self-test and records step time and frame rate at 16×.
- **People:** do they find the arrows, slow down for the Moon, and agree with “8–11 min”?

## 6. Whether to do it

Yes. At 4× it removes about 19 of O1's 36 waiting minutes, without new physics. The
first departure deserves watching, so Pace starts at 1×.

**Effort:** medium. Phone layout and tests are most of the work.
**Biggest risk:** the unmeasured phone load. Hold back 16× on touch devices if it fails.
