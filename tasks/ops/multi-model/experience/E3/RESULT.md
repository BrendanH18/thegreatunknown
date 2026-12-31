# E3 · The cost of Pace in Autopilot, and how long the save words stay up

**Pace doesn't change the flight, and 4× is safe to build. On a slow phone, 16× will often be about 5 to 9×.
"Rewards unsaved" is a flash of about 0.1 s. "Autosave paused" covers 86% of a Moon trip.**

Measured on Boat (4 vCPU, `src` identical to this checkout). *Headless* is the real flight code under Node.
*Browser* is the patched production build in Chromium with software graphics on Low. "CPU ÷6" is Chromium's
throttling: a stand-in for a slow phone, not a phone.

## 1. Same flight, time and cost

I hashed clock, position, velocity, attitude, spin, fuel and warp after every step. With the planning clock held
still, all hashes match at 1×, 4× and 16× on three trips.

| Trip | Steps | 1× | 4× | 16× | Final fuel, every pace |
| --- | --- | --- | --- | --- | --- |
| Earth → Moon | 30,435 | 8:27 | 3:13 | 1:55 | 3,908.825 kg |
| Distant planet → its moon | 29,700 | 8:15 | 2:35 | 1:10 | 2,045.066 kg |
| Ganymede → Callisto, 4 burns | 37,572 | 10:26 | 3:59 | 2:23 | 9,290.395 kg |

With the real clock, planning takes a few ticks more or fewer, so steps can differ between two 1× runs too. On the
Moon and distant trips, ignition, burn length, orbit and fuel still matched in every digit I recorded. In the
browser the Moon took 8:14, 3:11 and 1:55, and 2:21 at 16× with CPU ÷6.

The distant trips start from jump arrivals near seed 0. In nine Great Unknown starts, Autopilot refused every
planet for lack of fuel.

| Mean ms per step | Planning | Coasting | Turning | Firing, 1× | Firing, 16× |
| --- | --- | --- | --- | --- | --- |
| Headless | 2.4 | 0.04–0.08 | 0.06 | 0.05 | – |
| Browser | 3.3 | 0.24 | 0.38 | 0.26 | 0.07 |
| Browser, CPU ÷6 | 4.7 | 0.8 | 2.3 | 1.3 | 0.7 |

While firing, with the 4 ms budget per tick. I lengthened frames with a busy loop, samples last 1 to 3 s, and both CPU settings ran side by side.

| Frame | Real speed at 1× / 4× / 16× | Steps per frame at 16× |
| --- | --- | --- |
| 17 ms | 1.0 / 4.0 / 15.9 | 16 |
| 33 ms | 1.0 / 3.8 / 16.0 | 32 |
| 100 ms | 1.0 / 3.7 / 14.5 | 96 |
| 300 ms | 0.5 / 1.8 / 6.9 | 128 |
| CPU ÷6, 17 ms, some 67 | 1.0 / 3.7 / 7.4 | 10 |
| CPU ÷6, 50–83 ms | 1.1 / 4.0 / 8.7 | 35 |
| CPU ÷6, 150–200 ms | 0.9 / 2.9 / 4.8 | 61 |
| CPU ÷6, 320–350 ms | 0.4 / 1.6 / 5.5 | 107 |

At 300 ms the game already runs at half speed, because a frame catches up at most 8 ticks. Pace multiplies what is
left. The 10 s at 1× around ignition then lasts over 20 s.

## 2. Interruptions

| Event | Result |
| --- | --- |
| Steer, thrust, Cut (X), Disengage | The next step is the pilot's, at 1×, and the batch ends |
| Slower | Takes effect on the next step |
| Tab hidden (simulated) | Clock stops. Back at 1×, still engaged |
| Out of fuel, cutoff | Batch ends on that step, at 1× |
| Ignition | 1× from 4.99 s before to 5.02 s after |
| Pause or a menu | Stops at once, but **returns at the chosen Pace**. D05 doesn't mention this |
| Next burn | My prototype keeps the chosen Pace, so the capture also runs at 16×. D05 doesn't decide this |
| Late planning | Never batched. At one search step per tick, the slowest of six trips needed 298 ticks (5 s) of the 30 s available |

In five valid key presses while firing at 16×, no step ran between the press and the pilot's first step. The wait was
4 to 118 ms. A press during a batch waits for the rest of it: at most 128 steps, 2.1 s of flight or about 30 m/s
leaving Earth. The pilot's own reaction costs more: half a second at 16× is about 110 m/s, as D05 says.

Not tested: a change of primary during a paced burn, an unfocused window, phone layout.

## 3. "Time to fly"

| Trip at 1×, minutes | D05 | Flown | Corrections |
| --- | --- | --- | --- |
| Earth → Moon | 7.9–10.9 | 8.5 | 0 |
| Moon → Earth | 7.8–10.8 | 11.0 | 1 |
| Ganymede → Callisto | 6.2–9.2 | **10.4** | 2 |
| Titan → Saturn | 8.7–11.7 | 11.7 | 1 |
| Distant planet → moon, A | 8.3–11.3 | 8.3 | 0 |
| Distant planet → moon, B | 5.4–8.4 | 7.4 | 1 |
| Earth → Venus | 12.2–15.2 | 14.9 | 1 |
| Earth → Mars | 14.6–17.6 | **19.3** | 2 |
| Raise orbit to 2,000 km | 3.2 | 3.1 | 0 |

Rounded outward to whole minutes, seven of nine fit. The misses had two corrections. Corrections added 2 to 4.7
minutes in all, so an upper figure of +5 covers these nine. That is fitted to the same trips, not proven.

## 4. Save words at normal speed

Real clock, 60 frames a second, guest save.

| Words | Computer | CPU ÷4 | CPU ÷6 |
| --- | --- | --- | --- |
| "Rewards unsaved", after a scan | 0.10–0.11 s | 0.31 s | 0.19, 0.47 s |
| "Rewards unsaved", after dust | 0.10–0.12 s | 0.36 s | 0.40, 0.62 s |

"Unsaved · …" in the flight log flashes for the same time.

"Autosave paused" had one cause in the Moon trip: an Autopilot burn leg, including the turn and the wait. It never
showed while coasting.

| Pace | Leave Earth | Capture | Share of the trip |
| --- | --- | --- | --- |
| 1× | 299 s | 127 s | 86% |
| 4× | 82 s | 39 s | 64% |
| 16× | 29 s | 18 s | 40% |

Not tested: signed-in saves, a full or slow disk, hand-flown burns.

## What to change

**D05**

1. Build 4× first. Offer 16× on touch only after a real phone has been timed.
2. Keep the 4 ms budget, and show the speed reached when it falls well short of the label.
3. Return at 1× after a pause or menu. Decide whether each burn starts at 1×. I would, so the pilot sees the capture.
4. Use +5 minutes for corrections, round outward, and give local programs one figure.
5. Drop slow phone searches as the reason to keep 90 s. Every tick completes at least one search step, and 298 ticks
   also fit the 15 s that a 55 s notice leaves. Test late departures before shortening it.

**D04**

1. Skip "Saving…" for the first second, then show it. Keep amber at 5 s and "Saved on this device" for 2 s.
2. Remove "Unsaved ·" from the log for normal saves (row 14).
3. Put row 4, "Saves after this burn", first. It replaces the words a pilot sees for most of the trip.

Reference only: [prototype.patch.txt](prototype.patch.txt), [scripts.txt](scripts.txt).
