# M07 · Progression and economy

Commit `891ea1cc`, sandbox `bx_v5uevgye`, Chromium with software rendering.
Nothing under `src`, `public`, `tests` or `tools` was changed.

The data, resource, merit and upgrade ledgers held up. The problems are in
which field missions the game offers, and what it says once a pilot is down.

## Confirmed

### 1. Ground truth on Titan strands the ship, with no warning (class 1, Broken)

**Steps**

1. Exploration · Earth. Leave Shepherd with 18,000 kg and use Autopilot →
   Fly to… → Titan. It arrives in a 372 × 11,236 km orbit with 535 kg.
2. Flights → Missions → Ground truth → Accept mission.
3. Lower the orbit into the air (15 m/s at the high point), then land with
   Landing controls → Rate. Collect two samples and board.

**Expected:** no offer, or the existing warning that the ship cannot return
to orbit on one tank.

**Actual:** the brief has no warning ([brief](titan-brief.jpg)). The flown trip
landed intact with 242 kg. After the samples, the mission says "Low fuel ·
Check saved flights" ([landed](titan-done.jpg)) and tells the pilot to look for
an earlier checkpoint. The menu has none: only the landed autosave, no Earlier
checkpoint and no preserved copies ([saves](titan-saves.jpg)). That was also
true with an orbit autosave made first in the same browser.

**No climb works**

- To orbit refuses: "Air too dense for assisted ascent".
- A real full-throttle Level climb from the ground with 18,000 kg ran dry at
  27 km. The air reaches 300 km.
- I swept throttle schedules using the game's drag and engine figures. The best
  stock climb from 18,000 kg leaves the air with 1,133 m/s, and a circular orbit
  needs 1,767. From 14,000 kg it never leaves the air.
- With 18,000 kg aboard, the advice is still "Check saved flights" for a pilot
  with money for a drive, a pilot who owns every upgrade, and in Sandbox.

**How often:** the offer, the advice and the missing checkpoint appeared every
time. The full trip was flown once. In Sol only Titan is affected this way. In
390 Unknown starting systems, every field world with air was already warned.

**Source:** `src/game/missionOffers.ts:23` (`needsReturnPlan`) compares orbital
speed with a full tank and ignores drag. The gate is at line 66.
`src/game/missionLaunch.ts:29` rejects air denser than 0.02, and line 497 is the
fallback advice.

**Tried to disprove:** the trip ran on the real flight modules and its save
passed `verifyFlight`. It started 2 km from Shepherd with a full tank, in place
of undocking. The screenshots after sampling use a second save: a landing from
25 m, with the tank set to the 242 kg left by the flown trip.

### 2. Ground truth is offered unwarned on airless worlds too heavy for a round trip (class 2, Misleading)

**Steps:** The Great Unknown, seed 42, in a 60 km orbit of World 2 with
18,000 kg. Open Missions → Ground truth, then Autopilot → Descend and hover.

**Expected:** the "cannot return to orbit on one tank" warning.

**Actual:** no warning ([brief](heavy-brief.jpg)). After accepting, the
objective is "Land via Flights → Landing controls". The game's own Descend
program refuses the same full ship: "Too heavy to hover here"
([refusal](heavy-refused.jpg)).

**Cause:** the check prices only the launch, from a full tank on the ground. The
landing burns the same tank, and there is no fuel service outside Sol.

**How often**

| Sample | Offered without a warning | Round trip exceeds a full tank |
| --- | --- | --- |
| Starting systems, 300 seeds | 1,450 worlds | 472 with the stock engine, 434 with Engine 3, across 252 seeds |
| First Survey targets list, 40 seeds | 103 of 240 arrivals | 93 with Engine 3 |

The round-trip figure is a lower bound: twice the ideal orbital speed, with no
gravity losses. The starting world itself is always warned.

A pilot with a drive may still finish by jumping away and back if enough fuel is
left. The brief does not say so. A pilot without one, and without the funds to
buy one, sees "Check saved flights" on 101 of 615 offered worlds (72 of 120
seeds), even with a full tank on the ground.

**Source:** `src/game/missionOffers.ts:23`, and the warning at
`src/game/missionBrief.ts:393`.

**Limits:** the orbit was placed, not flown to. I did not fly a landing here.
The 101 of 615 count uses constructed landed states.

### 3. On small moons, Ground truth points to a control that refuses (class 2, Misleading)

**Steps:** Exploration without a drive or the funds for one. Land on Enceladus
and collect both samples with 18,000 kg aboard. Launch, then Auto → To orbit.

**Expected:** advice to climb and plan an orbit by hand.

**Actual**

- On the ground, with a full tank: "Check saved flights".
- After Launch: "Auto → To orbit · Clear the terrain".
- That control answers "No room for a safe orbit", and the same advice stays
  beside the refusal ([both messages](enceladus-refused.jpg)).

The mission can be finished. On Enceladus and Miranda I launched, climbed in
Level, cut, and flew two planned burns from Maps → Orbit. Both reports filed for
+4 merit with more than 16,400 kg left.

**How often:** 1 of 1 in the browser on Enceladus. On the real modules,
Enceladus, Miranda and Mimas gave the ground advice and the refusal. Deimos gave
the ground advice in a constructed state. With funds for a drive, the ground
advice is to buy Jump drive 1, which this mission does not need.

**Source:** `src/game/missionLaunch.ts:497` and `src/game/missionBrief.ts:602`.
The Two bearings mission already handles these moons in `bearingClimb`.

**Limits:** the landing covered the last 25 m and the tank was then set to full.
Autopilot will not fly to these moons, so a pilot has to arrive by hand.

### 4. The Great Unknown's last objective leads to an empty list (class 3, Rough)

**Steps:** The Great Unknown, seed 42. Keep jumping to the first entry in Survey
targets, surveying one world each time.

**Expected:** more targets, or a new objective once they run out.

**Actual:** after 29 jumps the list says "No matches · No new targets in this
sample" ([list](targets-empty.jpg)). The objective still reads "Maps → Galaxy →
Browse stars → Survey targets" ([objective](targets-hud.jpg)), and nothing I
found changes it. The ship is fully upgraded with 12,333 kg left. Other stars
can still be visited through the other Browse stars lists.

**How often:** 120 of 120 simulated runs (80 Unknown, 40 Earth) emptied the list
in 25–32 jumps. Seed 42 was confirmed in the browser. Earth starts get "Review a
return to Sol" instead, so only The Great Unknown is stuck on it.

**Source:** `src/flight/atlasRouteStars.ts:45` always samples the same 32 stars.
`src/game/guide.ts:30` returns the objective for any pilot with a drive.

## Suspected

- **Spending into a dead end.** Buying Scanner 1 and 2 plus Shield 1 (seed 2), or
  Shield 1, Scanner 1 and Engine 1 and 2 (seed 39), after surveying every local
  world leaves no money for a drive and nothing left to survey. The objective
  still says "Scan another world for data". I could not show a pilot gets there.
  Autopilot refuses World 2 from the start on a full tank in both seeds, and the
  purchase dialog warns about the shortfall.
- **Survey guide after a first trip abroad.** With the Moon unsurveyed, the guide
  logic returns "Review the journal" while the HUD correctly says "Target the
  Moon". `src/game/campaignHint.ts:540`. An existing test expects that title, and
  I did not find it on screen.

## Preferences

- Nothing suggests Engine or Shield upgrades, and surplus data and resources have
  no use once the ship is complete.
- Scanning a world before accepting First light gives up its 2 merit. There is
  plenty of merit elsewhere.

## Checked with no fault found

- About 2,540 random and goal-directed campaigns across the three modes, on the
  real ledger modules with the ship moved between orbits by script. No rejected
  save, no upgrade or jump charge that differed from its quote, no affordable
  purchase refused, no report paid twice and no merit mismatch. All nine mission
  types were filed.
- A fully upgraded ship was reached in 120 of 120 runs that followed Survey
  targets, with 11,800 kg or more left.
- By reading: upgrade descriptions match their effects, the 500 kg high-orbit fee
  is quoted and charged, and tow fuel is capped at a full tank.

## Not covered

- Station service, refits, tows and the upgrade dialog in the browser.
- A whole campaign played by hand. Browser checks started from verified saves.
- Phone layouts, WebKit, Firefox, signed-in accounts and cloud saves.

## Reproducing

`repro/` has the saves and scripts. Load a save with `resume(page, record)` from
`tests/e2e/resumeGuest.ts`. The scripts are Vitest files with `.txt` added. They
ran from a folder beside `src` and take their settings from environment
variables.
