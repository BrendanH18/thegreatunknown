# P16 · Is the readiness verdict right?

## 1. Answer

The audience is right, but the list isn't, and the verdict claims too much. Several items serve beginners, whom the verdict doesn't invite. Faults in the manual Moon course, which orbital players will probably try early, are left for later.

## 2. Both sides

**Promote today**
- 17 journeys, and the reviews I read report no lost save and no slowdown.
- The burn matched its forecast to 0.2 m (P14).

**Don't promote, even after the list**
- **Nobody saw the live entrance.** The test build had no accounts, so its button says **Play now** (`O2/01-play-now.jpg`). With accounts on, as in production, new visitors get **Get started** (sign-up) first and **Play as guest** second (source: `home-session.js`).
- **Nobody saw the main graphics path.** Every readout I found says software WebGL2. WebGPU, Safari and real phones are untested (handoff).
- **WebKit broke on rotation:** half the screen went white (`O3/44-wk-rotate.jpg`). Perhaps only the emulator. The draft omits it.
- **The reviewed build isn't live** (handoff).

**Decision:** neither. Fix a shorter list, publish, then watch six people before posting widely.

## 3. The list

**Before promotion** (all small)

1. **Try a Moon landing** on the homepage, with D01's gold **Try again** (fault C) and **Fly from Earth**.
2. **Make the manual Moon course hold up.**
   - One tick of steering closes it. Allow 250 kg in every fuel check (E1; tests passed at 100, 250 wasn't flown).
   - Say that the first burn misses by 124,000 km and the next closes the gap (P22).
   - After capture, say "Refuel at Far Lantern first".
   - In the lesson, replace "needs a fresh flight" with "You can still go to the Moon afterwards."
3. **"Saves after this burn"** for "Autosave paused", which covers 86% of a Moon trip (E3).
4. **Fault B:** a plain tow refusal and an **Earlier checkpoint** button (`O6/10-no-tow.jpg`).

**Can wait**

| Item | Why |
| --- | --- |
| Turn, stop, course from the lesson's orbit (2) | Larger |
| Coast to high point (3) | Orbital players know why altitude hasn't changed |
| "Rewards unsaved" (4) | Shows for 0.1 s at normal speed (E3) |
| Saturn link (1) | For sightseers, whom the verdict holds back |
| Fault A | Escape takes about 224 s of full thrust (my sum). Do it next |
| Fault D | Only hand landings on a sideways phone |

## 4. What the verdict can't know

"Strong for about 40 minutes" and "worth telling a friend about" are predictions: operators were told how long to stay. "One check each" can find a crash, but not whether people understand or enjoy the game.

## 5. One evening with six people

**Who:** three who play orbital games and three who don't. None has seen it.
**Devices, their own:** a Windows laptop with ordinary graphics, a Mac with Safari, another computer, two iPhones and an Android phone. One orbital player uses a phone.
**How:** the hosted candidate with accounts on, 25 minutes each, one at a time. About three hours.

1. Give the homepage address. Say "Play as you like. I won't help." Wait 15 minutes.
2. Give newcomers the Moon link if they haven't found it. Phone players turn the phone once in flight.
3. Ask: "What did your burn change?" "What would you do next?" "Who would you send this to?"

**Watch for:** first button pressed, minutes to first burn or landing, long silences, where they stop, stutter. Two days later, ask whether they played again.

**Three results that change the verdict**

| Result | Then |
| --- | --- |
| Anyone can't start a flight unaided, or a device goes blank or is too choppy to steer | Hold that entrance or device until fixed |
| Two of three orbital players give up during a wait or on the Moon course | Hold everything. Pace (5) joins the list |
| Two of three newcomers land on the Moon and want to go on | Widen the pitch to casual and phone players |

Six people find blockers, not retention rates.
