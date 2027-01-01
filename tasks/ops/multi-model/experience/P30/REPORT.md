# P30 · Bring your ship home (O10)

"Source" means I read the code.

## 1. Answer

The pilot wanted to land the ship pictured on the homepage. Earth Return gave them the picture (`19-homepage-view.jpg`) but not the flying: six presses from orbit to touchdown, without steering or throttle. They watched it land. They landed the ordinary ship themselves, and only that landing was saved (`59-landed-exploration.jpg`).

It isn't the best first showpiece. Lead with the Moon, keep Saturn as the instant view, and offer Earth Return third, after points 1 and 2 are fixed. The failure is fair, but the retry isn't quick. A real person would most likely stop at the homepage, which has no way in, or at the retry.

## 2. Points

**1. The default speed depends on the computer (fault, source).**
- *Meets:* Fast assist, on by default, flies up to 64 steps of 1/60 s per picture. O10 drew one or two pictures a second, so it looked like normal speed (row 14). At 60 a second it could reach 64×: the 2½-minute braking burn in about 3 s, and entry to touchdown (6:40 of game time) in under 10 s plus decisions. Real time takes over six minutes, mostly watching.
- *Affects:* everyone, most on fast computers.
- *Do:* replace Fast assist with **Pace** 1×, 4× and 16×. Start at 4×, with 1× for the last 54 m. Time it on real hardware first.
- *Effort:* small to medium.

**2. "Close to try again" doesn't let you try again (fault).**
- *Meets:* Close, then **Restart**, resumes the saved orbit, where Earth Return refuses: "Loaded flights have no launch history" (`33-expired.jpg` to `36-no-history.jpg`). Returning to the missed choice took 11 presses and 5:38. Slow graphics explain much of the time.
- *Affects:* everyone who fails or wants another go.
- *Do:* add **Fly again** to both end cards, starting at **Begin return**. Better still, restart from the 850 m choice.
- *Effort:* medium.

**3. The homepage gives no way in (judgement).**
- *Meets:* no link beside "Bring your ship home" (`01-bring-your-ship-home.jpg`). The entry is last in Flights (`05-flights.jpg`) and works only in the first minute of a fresh, hand-flown Earth flight (source), so taking the lesson shuts it.
- *Affects:* everyone that picture draws.
- *Do:* give it its own start that never touches the Earth save, then link it: **Fly the return**.
- *Effort:* medium.

**4. The shield burns away and the pilot has nothing to do (judgement).**
- *Meets:* "Watch the heat shield", says the homepage. It falls from 24.0 to 1.8 kg, but no message mentions it and nothing glows (`22-shield-loss.jpg`, `23-pressure.jpg`). Completion offers only Close (`51-complete.jpg`).
- *Affects:* pilots who came to fly.
- *Do:* say "Shield burning off as planned" (small). Hand over the last 16 m with the Moon's **Settle** control (medium, untested).

**5. The ordinary ship can land on Earth, but nobody says how (judgement).**
- *Meets:* Autopilot says "Airless worlds only" (`54-airless-only.jpg`). The pilot copied Earth Return's −300 m/s burn, touched the station (`56-station-contact.jpg`), then lost a ship on water. The next flight landed in 7 minutes, hull 100%. It earned nothing.
- *Affects:* curious pilots.
- *Do:* warn about Meridian in the planner. After Earth Return, offer "Land on Earth yourself": −300 m/s, brake at 110 km, Approach below 5 km.
- *Effort:* small to medium.

## 3. Keep

- The coast, the ship on grass and the sunset.
- Holding the flight at decisions. Only **Wait**, then ignoring a 17 s limit, fails. O10's 222 s there was the capture.
- The original save, unchanged.

## 4. Can't tell

- **Missing fact:** how long Fast assist takes on a real computer. An 8 ms limit per picture may slow it.
- Whether people mind watching.
- Sound (off). The blocky ship is probably slow graphics.

## First round

- **Supports:** draft 1 and D01 (Moon first), D04 (water message), D05 (Pace), D06, D09, P01 (no launch links).
- **Weakens:** D05 leaves out descents, and no plan covers Earth Return.
- **Contradicts:** the draft's "Quick recovery". D03 asks whether losing Earth Return costs a lesson pilot nothing: it costs them this flight.
