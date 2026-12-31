# D03 · See the lesson's result

Nothing was run. **Calculated** figures use a 400.0 × 435.4 km orbit.

**Today.** Maps → Autopilot → Coast to → Apoapsis flies to the high point without a burn, returns to 1×, hands back the ship and logs "Apoapsis at 435 km". It is tested. For the lesson it has two problems:

- It would run at 1,000× and last about 5 seconds (calculated). At 100× it takes about 30. O3 flew a similar stretch in 36 s, mostly at 100×, and saw 429, 481 and 494 km go by (row 21).
- The ship keeps its attitude, so half an orbit later it is upside down to Earth. The arrival view is empty space (`O3/29-recovered-ap.jpg`).

## 1. What the player sees

Same words on desktop and phone, on the lesson card.

**After the burn**

> 3/3 · Fly **Apoapsis raised by 35.4 km**
> That's the high point of your orbit. You're at 400.0 km now and get there in about 46 min, halfway around Earth.
> **[Coast to high point]** [Open Orbit] [Skip]

**During the coast**, with Altitude and Time warp outlined in gold

> **Climbing to 435.4 km**
> Time runs up to 100× faster. Watch your altitude. « slows time. Steering stops the coast.
> [Hide tips]

The existing Autopilot panel shows the countdown, warp and **Disengage**. On narrow phones the warp arrows already move into it.

**On arrival**, at 1×, camera turned to Earth

> **435.4 km · Your high point**
> Now you fall back towards 400 km, then climb again. To repeat this, use Autopilot → Coast to.
> **[Finish]** [Preview Moon trip]

Phones show "Maps → Autopilot", which `adaptAutopilotPath` handles.

**If the pilot steers or disengages**, the first card returns with the current altitude and a new time. The button works again, even past the high point.

**If the pilot fires early**, replacing "Burn planned · Nothing is armed":

> **You fired early**
> Your high point is now 459.8 km. The planned burn would add to that.
> [Review saved burn] [Skip]

**If Execute was never pressed**, replacing "Missed ignition":

> **This burn wasn't armed**
> Execute next burn arms it. Open Orbit to plan again at T+60 s.

## 2. Smallest version

1. **Coast to high point** after the burn, capped at 100×.
2. The climbing and arrival cards.
3. One Frame of Earth on arrival.
4. The two messages for early and unarmed burns.

**Next, separately:** the same button in the Orbit planner whenever the high point is usable. O3 kept returning there to find it (rows 19 to 24).

**Leave out:** a permanent flight button (85% of the view must stay open, and D12 owns phone warp) and a moving altitude chart.

The "Lesson complete" card in Orbit is already full on a phone (`O3/21-complete.jpg`). Until the pilot has coasted, show **Coast to high point** there instead of **Preview Moon trip**. Buttons from D01 and D02 belong on the arrival card.

## 3. Where it goes

| File | Change |
| --- | --- |
| `src/game/tutorial.ts` | Stages `climb`, `top` and `early`. `next()` reads `s.autopilot` once there is an outcome. `top` means within 1 km of `values.actual`, otherwise back to `check`. Time from `nextApoapsis`, taken once per card |
| same | `early`: remember both apsides when the lesson accepts a burn. Show it if either moves over 1 km before arming. `values.before` is cleared on leaving Orbit |
| same | `expired`: new words unless `late` is set |
| `src/ui/lesson.ts`, `index.ts` | Button, words and actions. From Orbit, return to flight first, since `engage` is refused there |
| `src/core/contracts/runtime.ts`, `src/flight/actions.ts` | Optional `cap` on `engage`, applied through `autopilot.limit`. Needs the integrator |
| `src/ui/hud.css`, `compact.css` | Outlines and a third button |

**Saves:** no change, local or cloud. Completion is still remembered at the burn. A reload during the coast leaves an ordinary flight without the card.

## 4. What could go wrong

- **The station drifts away.** Meridian starts about 150 m from the ship. After the burn and coast it is roughly 90 km away (calculated). O1 docked for "Sea trials" from 7 km, with a 20.9 m/s transfer. **Check Quote transfer from there first. If it fails or costs too much, don't ship the coast.**
- **An existing promise.** DECISIONS: "The Moon button opens a quote. The pilot still chooses whether to engage." This button engages directly. That seems fair for a named coast without a burn, but record the exception. "Never … start a burn from a tutorial action" still holds.
- **The arrival picture.** Frame takes its bearing once and looks down, so use it on arrival only. Nobody has seen this view. It may be partly dark.
- **Earth Return.** INTERFACES: "Any tick flown by the computer makes the flight ineligible for Earth Return." Confirm that this costs a lesson pilot nothing.
- **Screen readers.** The card is a live region. Keep changing numbers out of it.

Autopilot already checks the path for safety.

## 5. How to know that it worked

- **Unit:** burn, coast, arrival within 1 km at 1×. Steer halfway, then coast again. Early thrust both ways. Unarmed and late burns read differently.
- **Flight:** the cap holds, also when engaged while paused. Quote transfer works after the coast.
- **Browser:** every card at 390 × 844, 844 × 390 and 1440 × 900, without overlap. Include pictures.
- **A person:** do they watch the altitude climb? Ask, "Where were you highest, and why not straight after the burn?" Then ask them to return to the low point. Success is finding warp or Coast to without help.

## 6. Whether to do it

**Yes, if the station check passes.** Effort: small to medium. The flying exists.

It is less of a free win than it sounds: without the cap and the camera, it would flash past and end facing empty space. One press shows what warp does, but doesn't teach stopping it by hand. The early and unarmed messages are worth doing regardless.
