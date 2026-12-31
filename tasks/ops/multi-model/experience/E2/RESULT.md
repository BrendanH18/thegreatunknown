# E2 · Counting the worlds

Measured with the game's own modules at `4bb3ca8d`. Output: [numbers.txt](numbers.txt).

**Sample.** 1,083 systems that a pilot can jump to: all 40 Survey targets from Sol, the 200
nearest visitable stars, 13 from Regions, and 830 Survey targets of 23 other Great Unknown
seeds (42 and 22 random). The first Great Unknown launch shares seed 1, so its list, with Sol.
"Weighted" counts rows 1–6 of a list fully, 7–12 half, 13–18 a third.
Quotes cover 515 of these systems: the first 18 of each list and the 112 nearest stars.

## 1. Where a jump arrives today

**Always at airless rock: 1,083 of 1,083.** Median 389 K, 80% between 329 and 532 K.
All 204 runs of five jumps gave five rocky worlds.

| The system also holds | All | Weighted | Safe arrival orbit |
| --- | ---: | ---: | --- |
| Ice planet | 75% | 76% | always |
| Gas giant | 38% | 36% | always |
| Rings | 15% | 15% | always, below the rings |
| Ocean | 7% | 8% | always |
| Lava moon | 11% | 11% | never (too small for 400 km), Autopilot can park there |

86% of systems hold a different kind of planet with a safe orbit. No jump arrives there.

## 2. D07's rule

| Look | Arrivals | Weighted | All rocky planets | Suggested limits, arrivals |
| --- | ---: | ---: | ---: | ---: |
| Weathered | 34% | 34% | 37% | 23% |
| Rust | 28% | 27% | 26% | 23% |
| Basalt | 17% | 18% | 18% | 20% |
| Pale | 17% | 17% | 17% | 18% |
| Scorched | 4% | 4% | 1% | 16% |

Counting moons, 40% of rocky worlds are pale.

No look passes D07's 40% limit, but scorched is almost never seen. **Suggested:** scorched
from 500 K, rust for R 0.7–1.1, light under 72%, basalt from R 1.1. "Star under 5,300 K"
hardly selects: 84% of these stars pass.

| Five jumps down a survey list (164 runs) | D07 | Suggested |
| --- | ---: | ---: |
| All the same | 0% | 0% |
| All different | 1% | 3% |
| Three or four looks | 80% | 87% |
| Same look twice running | 25% | 22% |

Limits can't do much more: five equal looks would still repeat 20% of the time.
**Choice can.** If the pilot picks an unseen look at each of the first five stars (D08), all
five differ in 19 of 24 starts with D07's limits, and in 21 with mine.

## 3. D08's choice

A typical star offers **5.3 safe planets** (at least 2). Kinds on offer: one at 14% of stars, two at
54%, three or more at 32%. With D07's looks, 88% offer three or more looks. The
first six Survey targets include an ice planet from every start, a giant from 92%, rings
from 75% and an ocean from 29%.

**A landable moon in reach** (quote fits after one fare, Autopilot can land and return):

| | Engine 0 | Engine 3 today | Engine 3 new |
| --- | ---: | ---: | ---: |
| Usual arrival (only 20% have a moon) | 12% | 14% | 17% |
| Some planet in D08's list | 75% | 78% | 85% |

So D08's line "You can land on its moon" would appear on about one usual arrival in eight.
Its 1.4 margin also refuses about 13% of the moon trips that Autopilot accepts.

## 4. Engines

Autopilot quotes, full tank, from the arrival orbit:

| Engine | Other planets (2,235) | Own moons (116) | Moons of ice planets (585) | Moons of giants (398) |
| --- | ---: | ---: | ---: | ---: |
| 0 · 450 s | 0.7% | 88% | 100% | 0% |
| 1 · 465 s | 1.1% | 91% | 100% | 0% |
| 2 today · 480 s | 1.3% | 93% | 100% | 0% |
| 3 today · 495 s | 1.4% | 94% | 100% | 0% |
| **2 new · 600 s** | 3.4% | 100% | 100% | 8% |
| **3 new · 900 s** | 14% | 100% | 100% | 60% |

At least one other planet is in reach at 6% of stars with engine 3 today, at 15% with the
new engine 2 and at 48% with the new engine 3. Mostly rock. Ice
stays at 1%. The ship arrives nearly empty: Autopilot could land on none of the 279 airless
planets reached with the new engine 3.

**Yes, worlds become landable that can't be left.** My estimate for a landing by hand on the
arrival world with 17,500 kg, using the game's climb costs (not flown):

| Engine | Can't land | Back to orbit | Only a hop and a jump away | Trapped |
| --- | ---: | ---: | ---: | ---: |
| 3 today | 69% | 1% | 21% | 9% |
| 2 new | 54% | 6% | 27% | 12% |
| 3 new | 14% | 27% | 42% | 17% |

188 of the 1,083 arrival worlds go from "can't land" to "trapped", among them
TGU 10,0,0 0, the first Survey target from Sol. Autopilot itself refuses these descents.

**The mission office opens up too far.** It would offer landing jobs at 82% of arrival
worlds instead of 28%, also to a pilot with engine 0, because it assumes the best engine.
At 40% of worlds that pilot would read "Fit Engine 3 … before landing". `needsReturnPlan`
rules out 1% of airless worlds instead of 27%.

## 5. Pictures

![Nine views](sheet.jpg)

Top: one rocky world at 400 km as today (weathered), scorched, rust. Middle: pale, basalt, and an
ice planet at 400 km. Bottom: a giant at 423 km, then the ice planet and giant from today's
Sandbox links. Low preset, software graphics, daylight. The arrival heights needed a
patched copy of the game. The links open at 9,940 and 73,193 km.

- **The five looks differ plainly** in colour, not in shape. Rust stands out most.
- **Ice differs from today's rock, but is close to pale:** average ground colour 166, 187, 194
  against 199, 196, 189. Only the tint separates them.
- **The giant is unmistakable** by its bands, but at arrival height it is a grey wall, and its
  rings are not in view. The link's view is far better.

## Not tested

Dusk, phones, the ground, real graphics hardware, a flown landing on a "trapped" world, and
jumps from systems other than the start.
