# P21 · On to Mars (O1-mars)

Pictures are `O1-mars/NN`. Fuel sums are mine, from the game's constants, not a flight.

## 1. Answer

No, arriving doesn't reward 19 minutes. It pays less than the Moon (4 data, not 6), the first message is "Low fuel", and the pilot gets no nearer the ground than 209 km. Don't make Mars the next goal until the landing advice is corrected, the trip is shorter and there is one job on arrival that this ship can finish. The ship can land on Mars, but by my sums it can't get back to orbit, and the mission board doesn't say so.

A real person would stop in the second countdown, or at "Approach needs a pad gap of 5 km or less" from 8,711 km up (`28`).

## 2. Points

**1. The board offers a landing the ship can't return from (fault, from source and sums; one flight should confirm it).**
- *Meets:* after refuelling, Ground truth loses its fuel warning and says to land (rows 30–31, `27`). It needs both samples back in orbit.
- *Why:* `routeWith` in `src/game/missionLaunch.ts` prices the braking at terminal speed, 965 m/s. In my model an unpowered ship still hits at about 1,700 m/s or more. From a full tank at Aster Vale, near-perfect braking leaves 2,600–3,350 m/s. To orbit asks for about 4,300. Engine 3 doesn't close the gap.
- *Affects:* anyone who works out the descent. The offer doesn't require a jump drive, which may be the only way off.
- *Recommend:* fix the estimate, then withdraw Ground truth and Special delivery at Mars or call them one-way. **Small to medium.**

**2. Nothing says how to get down (judgement).**
- *Meets:* "✓ Clear site" at 8.7 Mm, and "Airless worlds only" beside Descend (`25`, `27`).
- *Possible today:* Change altitude to 150 km, brake by hand on Retrograde, then Rate, then Approach below 5 km and 80 m/s. Tests fly the braking. The Moon's mission hint names its first step; Mars has none.
- *Recommend:* hide "Clear site" far from the ground and link the existing Sandbox landing practice at Mars. **Small.** A guided descent is **large** and still one-way.

**3. Phobos and Deimos look closed, but can probably be scanned (judgement).**
- *Meets:* "No stable orbit: Phobos, Deimos" and "Too far" (`25`, `26`).
- *Possible today:* Match plane to Phobos, then Change altitude to about 5,000 km. Phobos should pass about 1,000 km away every 42 hours, inside this pilot's 1,950 km range. For Deimos, use about 19,000 km. Autopilot flies to neither. Landing practice includes Deimos, not Phobos.
- *Recommend:* fly it once, then make **Scan Phobos** the arrival job and name those two steps. It pays 4 data today. **Medium.**

**4. Twelve of the 19 minutes are held at 1× (judgement).**
- *Meets:* four countdowns took 6:30 and burns 5:19. One two-minute countdown was for a burn shown as 0.0 s (`14`).
- *Recommend:* Pace in Autopilot. At 4× the trip takes about 10 minutes. Show real minutes by Engage; `04` shows only days. **Medium.**

**5. Arrival is flat (judgement).**
- *Meets:* brown ground filling the screen with no horizon, then "Low fuel" (`17`, `19`). Station to station and The long way home each mean another long trip.
- *Recommend:* frame the planet's edge, say "First arrival at Mars", then "Aster Vale can refuel you for free". **Small to medium.**

**Before the game sends people to Mars:** fix point 1, fly and offer point 3, and add Pace. Until then, suggest an airless moon of another star.

## 3. Keep

- One click, no steering, and an arrival close to the plan.
- Mars growing from a dot to craters (`14`, `15`).
- The free tow and refuel, about two minutes in all, and Aster Vale itself (`23`).

## 4. Can't tell

- Whether people enjoy the voyage, especially with sound.
- Whether a skilled pilot beats my sums. **Fly Sandbox (engine 3) from Aster Vale to the ground and back without refuelling. If that fails, engine 1 fails too.**
- How Mars looks on real hardware.
- Whether a stock engine makes the trip out. O1 had engine 1.
