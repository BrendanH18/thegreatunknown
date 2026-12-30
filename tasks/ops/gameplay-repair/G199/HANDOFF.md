# G199 · Climbing through the Approach limit

The [second trial](#second-trial) kept guidance visible through the
Approach command in 24 flights. All landed intact. A pilot who ignored
both prompts until above 5 km could still lose the warning on return.

On `55c1c0ec`, following **Low fuel · Try Auto → Approach** after
three seconds led to four crashes. Earth at 2,000 m and Mars accepted
the command and then dropped into Manual with the engines off. Earth
at 2,200 m and Io refused it and kept climbing in Level until the tank
ran dry. All four had enough fuel to land.

## First cue on the baseline

Use the [reserve flight helper](../../../../tests/landingReserve.test.ts)
on Boat, Sandbox seed 1, automatic site, zero rates for three seconds
and then Level with inherited thrust. Measure from selecting Level.
Read `fuelCue()` each 1/60 s for the first cue. In separate flights
sample every 0.1 s and command Approach three seconds after the first
cue. The last column gives the pad gap at that command.

| Start in m and kg | Time (s) | Gap (m) | Up (m/s) | Δv (m/s) | Fuel (kg) | Approach after 3 s |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Earth 2,000 · 3,500 | 104.28 | 4,781.4 | 60.57 | 1,051.9 | 1,451.9 | 4,966.9 m, cancelled 0.6 s later |
| Earth 2,200 · 3,500 | 103.47 | 4,950.4 | 60.68 | 1,062.2 | 1,467.6 | 5,137.3 m, refused |
| Mars 3,500 · 1,350 | 134.83 | 4,870.1 | 29.85 | 444.7 | 575.6 | 4,963.7 m, cancelled 1.3 s later |
| Io 4,450 · 720 | 162.23 | 4,975.4 | 9.58 | 245.3 | 310.9 | 5,005.3 m, refused |

Even an immediate command at the first 0.1 s sample failed on the
higher Earth start and Io. Both crossed 5 km under Approach.
On the lower Earth start and Mars, the three-second runs hit the
ground with 1,394 and 558 kg left respectively.

**Mercury at 4,800 m with 1,100 kg** gave no fuel cue through burnout
at 201.25 s and 8,958 m. At the 5 km crossing, 74.6 s after trim, Up
was 8.13 m/s with 522.6 m/s Δv and 682.1 kg left. For comparison,
**975 kg** at the same start produced a cue at 73.1 s, 4,988.1 m,
Up 7.80 m/s, 442.3 m/s Δv and 572.4 kg. Three seconds later at
5,012.5 m the command returned **Not enough fuel to hover and return**.
Level stayed on. The ship ran dry and crashed.

## Recovery experiments on the baseline

All flights below used the deck commands and 60 Hz simulation. At
8 m wait for a steady hover (within 0.15 m and 0.08 m/s), then allow
three seconds to select Rate and three more to select Settle −0.5.
Numbers are kg left with gear support and full integrity.

| Start | Earlier Approach after 3 s | Earlier Approach after 5 s | Cut then Approach | Rate then Approach |
| --- | ---: | ---: | ---: | ---: |
| Earth 2,000 m | 546.3 | 515.5 | 454.1 | 242.3 |
| Earth 2,200 m | 606.2 | 568.4 | 466.9 | 48.4 |
| Mars | 68.7 | 57.2 | 32.5 | Crashed |
| Io | 30.4 | 24.9 | 13.4 | 6.8 |
| Mercury 1,100 kg | 167.1 | 155.3 | 129.7 | 102.7 |
| Mercury 975 kg | 58.5 | 47.0 | 29.1 | 8.5 |

- **Earlier Approach** used a test-only trigger on the way up when
  `gap + Up² / (2 × gravity) + 7 × Up` reached 5,000 m. This allows
  time to react and estimates the rise after thrust stops. Even with
  the five-second delay, the highest sampled gap was 4,991.4 m.
- **Cut** and **Rate** started three seconds after the original cue
  (after crossing 5 km for Mercury with 1,100 kg). In Rate, set
  vertical to −10 m/s three seconds later. In both cases select
  Approach three seconds after descending below 5 km. Mars in Rate
  exhausted the tank at 1.4 m during Settle. Holding −10 without
  Approach exhausted the tank above 3.6 km on all six starts.
- **Retry after a failed Approach** also worked on the five original
  starts. Wait three seconds for the first attempt, use Cut three
  seconds after a refusal if still in Level, then use Approach three
  seconds after descending below 5 km. None gave a fresh fuel cue at
  the crossing. With five seconds for each of these steps, Mars crashed
  and Io reached support with an empty tank.

For these climbs, give the pilot time to select Approach before the
coasting ship would cross the limit. If already too late, Cut and a
clear instruction to retry below 5 km on the way down saved more fuel
than Rate. The timing experiment covers these low-drift starts only.

## First trial

With [landingRisk.ts](../../../../src/ui/landingRisk.ts) at Git blob
`fa0c0cd1`, all six starts reached support with full integrity after
either three or five seconds to act. The first cue stayed visible at
10 Hz, including **Choose Approach** when I passed the Auto menu flag
halfway through each delay.

I also ignored Approach until the first **Cut · Retry below 5 km**.
After three seconds to press Cut, all six peaked below 5 km. The cue
changed to **Impact risk**, briefly suggested Approach, then cleared
before the peak. On Mercury the suggestion lasted 0.6 s. Waiting five
seconds to press Cut carried Io and both Mercury flights above 5 km.
On the way down the cue cleared as Io and the heavier Mercury flight
passed below 5 km. Selecting Approach by the instruments after another
three or five seconds worked in all twelve delayed flights.

## Second trial

I replaced only `landingRisk.ts` on the baseline with Git blob
`26301904ed550e3a60a82d6b867207b9949903ef`. I followed the first
Approach cue on six starts, then repeated each from the first **Cut ·
Approach on descent**. After Cut, wait until descending below 5 km
before starting the delay for Approach. Use three seconds for each
decision in one run and five in the other. Keep the three-second
delays at the hover. The Auto menu flag changed halfway through the
Approach delay. At 10 Hz the fuel cue never went blank between the
first warning and the Approach command in any of these 24 flights.
All reached gear support with full integrity.

| Start | First cue (s) | Gap (m) | Up (m/s) | Δv (m/s) | Fuel (kg) | Landed kg after 5 s to Approach | Landed kg after 5 s each to Cut and Approach |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Earth 2,000 m | 84.9 | 3,721 | 48.7 | 1,287 | 1,822 | 738.6 | 517.2 |
| Earth 2,200 m | 81.8 | 3,781 | 47.1 | 1,324 | 1,881 | 784.1 | 571.5 |
| Mars | 120.4 | 4,483 | 23.9 | 504 | 657 | 111.6 | 50.8 |
| Io | 117.9 | 4,656 | 5.1 | 329 | 421 | 120.8 | 22.3 |
| Mercury 1,100 kg | 48.7 | 4,855 | 3.4 | 623 | 822 | 253.4 | 151.5 |
| Mercury 975 kg | 26.4 | 4,809 | 1.0 | 621 | 819 | 253.1 | 43.2 |

From 4,800 m with 18,000 kg on each world, no fuel cue appeared
in Level or Rate +3 through 5,050 m, or during 150 s at Rate zero
or −10. These were 16 separate flights.

### Ignoring both prompts until above 5 km

In a separate test I waited for **Cut · Coast to 5 km** on the way
up, delayed three seconds, chose Cut and delayed another three
seconds after returning below 5 km before commanding Approach.
All six landed. The lower Earth start and Mars lost the cue on return.
Both `panelDescentAdvice` and `fuelCue` were empty, `canTryApproach`
was false and the message read **Engines off**.

- Earth returned through 4,998 m at −78.7 m/s with 1,326 kg. It
  landed with 393.5 kg.
- Mars returned through 4,996 m at −43.0 m/s with 535 kg. It landed
  with 7.0 kg.

At five seconds each, both Earth starts, Mars and Io lost the cue.
Mercury at 975 kg showed **Impact risk**. Mars ran dry at 0.11 m
and crashed. The other five landed, Io with only 2.8 kg. A caution
on return could help even when the margin is too small to recommend
Approach.

These simulations used the journey, deck, landing gear and cue
functions. They did not exercise the rendered controls, physical
input or an orbital arrival. All temporary probes stayed on Boat
`bx_75557pcj`, which returned 404 after deletion.
