<div align="center">

# The Great Unknown

**A physics-first 3D space exploration game that runs right in your browser.**

[![Play Now](https://img.shields.io/badge/▶_PLAY_NOW-Launch_in_Browser-ffc477?style=for-the-badge&logoColor=101824)](https://thegreatunknown.space/play)
[![License: MIT](https://img.shields.io/badge/License-MIT-3b82f6?style=for-the-badge)](LICENSE)
[![Sponsor](https://img.shields.io/badge/Sponsor-GitHub-ea4aaa?style=for-the-badge&logo=githubsponsors&logoColor=white)](https://github.com/sponsors/BrendanH18)

*Take the controls 400 km above Earth. Time your burns to reach the Moon, land by hand, step onto the surface and bring a sample back to Far Lantern station — or jump to another star and name the first world you find.*

<br />

<a href="https://thegreatunknown.space">
  <img src="docs/evidence/orbital-light/burn.png" alt="Three engines firing over the night side of Earth, with city lights below and the Sun rising to starboard" width="100%" />
</a>

</div>

---

## Highlights

- **Real Orbital Mechanics** — Double-precision SI physics, finite-time burns, an interactive orbit planner with draggable nodes, time warp, and manual or guided transfers across the Solar System.
- **Eight-Program Autopilot** — Fly to a neighbouring moon or planet and brake into orbit, circularise, change altitude, match a plane, coast to an apsis, execute your own burn plan, descend to a hover over airless ground, or climb back to orbit. Every program quotes Δv and travel time first, warps coasts automatically, and hands control back the moment you steer.
- **Manual Landings & Surface Expeditions** — Pick a dry site on any of 27 Solar System worlds, fly the final descent on Rapier WASM contact physics, step outside on foot, collect field samples within 1 km radio range, and follow the beacon back to your ship for liftoff.
- **Orbital Stations & Ship Refits** — Approach and dock at five moving stations in Sol (**Meridian**, **Far Lantern**, **Aster Vale**, **Stormwatch**, and **Shepherd**) by hand or with guidance. Refuel and repair for free, choose a hull finish, and fit a **Spectrometer** or **Jump Relay** that persists with your ship.
- **Missions, Return Surveys & Pilot Ranks** — Accept nine assignment types — from orbital bearings and station-to-station runs to lunar sample deliveries and interstellar returns. File reports to earn six ranks, ship markings, extended scanner reach, and lower jump costs.
- **Atmospheric Reentry & Earth Return** — Fly a guided descent through Earth's atmosphere with live heat-shield temperature and dynamic pressure telemetry, settle onto the surface, watch the sunset, and lift off again.
- **The Milky Way, HYG 4.4 & Binary Stars** — Chart real nearby stars from the **HYG 4.4** catalogue alongside procedural systems across six galactic regions, inspect orbiting binary pairs, and fire your jump drive to visit them. Up to 8,114 additional catalogue stars illuminate the sky in Sol after launch.
- **8-Target Observatory** — Pause flight at any time to study a relativistic **Black Hole** (Doppler-beamed accretion disc and photon ring), **Nebula**, **Pulsar**, **Eyeball World**, **Ringed World**, **Rogue Planet**, **Jupiter**, and the **Sun** — with full-resolution PNG export.
- **Orbital Photography & Shareable Links** — Pause in flight to orbit the ship or hide it, adjust field of view and exposure, and save a clean PNG. Copy a clean `/play` link to share a Sandbox orbit, a safe landing approach, or an Observatory view without exposing your save data.
- **Flexible Controls, Audio & Cross-Device Saves** — Fly with keyboard, gamepad, or touchscreen; remap controls; enable adaptive audio; install as a standalone web app; and play locally as a guest or sync flights across devices with an optional pilot account.

---

## Screenshots

<table>
  <tr>
    <td width="50%">
      <img src="public/home-field.jpg" alt="A suited pilot facing the lander after collecting a sample on the Moon" />
      <br /><sub><b>Surface Expeditions</b> — Step onto the Moon, collect field samples, and follow the beacon back to your lander.</sub>
    </td>
    <td width="50%">
      <img src="docs/evidence/launch/docking.jpg" alt="A guided approach to Meridian station above the night side of Earth" />
      <br /><sub><b>Orbital Docking</b> — Match Meridian's motion above Earth and ease into the docking collar.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="public/home-station.jpg" alt="A docked ship with a cobalt hull finish and a spectrometer mounted above its engine pods" />
      <br /><sub><b>Station Refitting</b> — Service your ship, pick a hull finish, and fit a Spectrometer or Jump Relay.</sub>
    </td>
    <td width="50%">
      <img src="public/home-mission.jpg" alt="The Return signal mission for a discovered world named Blue Lantern" />
      <br /><sub><b>Missions &amp; Return Surveys</b> — Revisit a world you named and file a fresh orbital reading for merit.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="public/home-planner.jpg" alt="An interactive orbit planner stretching a circular orbit into a transfer ellipse towards the Moon" />
      <br /><sub><b>Orbit Planner</b> — Preview finite-time burns and trajectories before spending propellant.</sub>
    </td>
    <td width="50%">
      <img src="docs/evidence/orbital-light/cockpit.png" alt="Cockpit view with live attitude indicator, altitude, fuel, and throttle telemetry" />
      <br /><sub><b>Cockpit Telemetry</b> — Live attitude ball, orbital readout, fuel gauge, and throttle instruments.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="public/home-return.jpg" alt="The ship descending through Earth's atmosphere with speed, altitude, and heat-shield readings" />
      <br /><sub><b>Earth Return</b> — Guided atmospheric reentry, thermal load monitoring, touchdown, and liftoff.</sub>
    </td>
    <td width="50%">
      <img src="public/home-atlas.jpg" alt="The Galaxy Atlas mapping nearby stars including Proxima Centauri and Wolf 359" />
      <br /><sub><b>Galaxy Atlas</b> — Real HYG 4.4 stars, Milky Way regions, binary pairs, and jump fuel planning.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/evidence/m7-flight/desktop-hole.png" alt="Black Hole Observatory showing a relativistic Doppler-beamed accretion disc and photon ring" />
      <br /><sub><b>Observatory · Black Hole</b> — Relativistic lensing, Doppler-beamed accretion disc, and photon ring.</sub>
    </td>
    <td width="50%">
      <img src="docs/evidence/orbital-light/saturn.png" alt="Saturn casting a shadow across the far side of its rings with the ship hidden" />
      <br /><sub><b>Orbital Photography</b> — Frame planets from Sandbox orbits, hide the ship, and export full-resolution PNGs.</sub>
    </td>
  </tr>
</table>

---

## Flight Modes

**Exploration** is the default. Both starts let you discover worlds, take on missions and upgrade your ship. Choose a starting point in the first briefing or under **Flights → New &amp; saved flights → New flight → Exploration**.

- **[Earth](https://thegreatunknown.space/play?intro=1)** is recommended for your first flight. Begin 400 km above Earth, try the optional tutorial and survey Earth and the Moon before returning to Earth orbit.
- **[The Great Unknown](https://thegreatunknown.space/play?intro=1&mode=unknown)** begins above an uncharted world. Enter a seed to revisit a galaxy or choose **Reroll** for a surprise. Scan your home world and collect orbital dust to unlock the jump drive before buying other upgrades.

**[Sandbox](https://thegreatunknown.space/play?intro=1&mode=sandbox)** gives you every upgrade, free refuelling and repairs. Flying still uses fuel. Choose **New flight → Sandbox** for Earth, Moon, Mars, Jupiter or Saturn or use **Landing** to practise on 27 Solar System bodies.

Each Exploration start has its own save slot. Your former Sol Campaign flight is now **Exploration · Earth**. **Exploration · The Great Unknown** and **Sandbox** keep their own flights too. A different seed uses the same slot. If it’s occupied, choose **Continue** to keep flying or **Start over…** to review what the first autosave will replace.

After **Continue**, **Load flight** or **New flight**, refreshing that tab checks the mode and seed you chose. If a save has changed or you refresh before a new flight saves, you may need to choose again. Opening the game in a new tab normally resumes your latest flight.

---

## Controls

| Action | Default Keys |
| :--- | :--- |
| **Pitch / Yaw / Roll** | `W` `S` / `A` `D` / `Q` `E` |
| **RCS Translate** (lateral / vertical / fore-aft) | `J` `L` / `I` `K` / `U` `O` |
| **Main Engine / Cut Throttle** | `Space` / `X` |
| **Manual Attitude / Damp Rotation** | `H` / `Z` |
| **Hold Prograde / Retrograde / Target** | `P` / `R` / `T` |
| **Scan Target / Collect Sample** | `F` / `C` |
| **Chase ↔ Cockpit Camera** | `V` |
| **Orbital Photograph** | `B` |
| **Recentre Camera** (keep current view) | `0` or double-click the flight view |
| **Orbit Planner / System Chart / Galaxy Atlas** | `M` / `N` / `G` |
| **Autopilot** | `Y` |
| **Time Warp** (slower / faster) | `[` / `]` |
| **Pause / Settings / Diagnostics** | `Escape` / `,` / `` ` `` |

- Rebind keys in **Settings** (`,`). Walking and manual docking follow your pitch, yaw and roll bindings. On a touch screen, open **Controls → Stop rotation** or choose a direction in **Holds**. On a standard gamepad, use the left trigger to stop rotation, press the left stick for manual rotation or the right stick to face your target. D-pad left holds retrograde and right holds prograde. Increasing time warp releases attitude holds.
- On a standard gamepad in orbit, use the bottom face button to scan and **Back / Select** to collect dust. Release the button before pressing it again after a pause.
- **Quick Panels from Pause:** While paused, choose **Flights → Landing controls** or **Flights → Space stations** to resume with that deck open.
- **Crash Recovery:** Choose **Load save** to recover your progress. During a dangerous approach you can **Load earlier checkpoint** when one is available on this device, or **Resume approach** to try the descent again. **Try again** restarts the same origin and seed with a fresh ship and journal. In Sandbox it also repeats the launch site or orbit. **New flight** lets you start elsewhere.
- **Browser Requirements:** Use a desktop or mobile browser with **WebGPU** or **WebGL2** (floating-point colour targets). All flight cues are readable with sound off. **Fly silent** remembers your choice in this browser. To hear the game again, use the speaker or **Settings**. **Mute** lasts for this session.

---

## Flight Guides

Share a location from **Flights → New &amp; saved flights → Copy link**. Try [Saturn's rings](https://thegreatunknown.space/play?seed=1&body=saturn), [a lunar approach](https://thegreatunknown.space/play?seed=1&body=moon&lat=15&lon=112), or the [Black Hole Observatory](https://thegreatunknown.space/play?observatory=hole). The link opens a preview without your progress. If a flight already occupies that slot, review it before choosing **Fly here**. Your first change, even selecting a target, can start an autosave. The game removes the tags that social sites and newsletters add. If it doesn’t know one, choose **Open clean link**.

<details>
<summary><b>1. First Flight Tutorial</b></summary>

<br />

Choose **Get started** on the [homepage](https://thegreatunknown.space) to create a pilot account, or **Play as guest** to fly locally. First-time guests opening [the game directly](https://thegreatunknown.space/play) get the same briefing. Choose **Start tutorial** or **Fly on my own**. Flights save automatically. Guests continue in this browser and signed-in pilots can continue on another device.

1. Starting 400 km above Earth, follow the highlighted controls to scan Earth (`F`), gather orbital dust (`C`), and plot a small orbital manoeuvre.
2. Open **Maps → Orbit**. Set **Prograde** to positive 10 m/s by hand or choose **Use 10 m/s**. **Add burn** previews the change without firing. Look for a rise of about 35.4 km at apoapsis, the highest point of the new orbit. **Review burn** is optional. **Execute next burn** starts the countdown.
3. If you abort before ignition, **Review saved burn** checks the remaining plan when there’s still time. **Clear all burns** discards the plan. After a successful burn, open **Orbit** again to compare the predicted and measured apoapsis.
4. Choose **Finish** to return to free flight or **Preview Moon trip** to review a lunar transfer in Autopilot. Only **Engage** starts the trip. For a manual transfer, open **Orbit → Moon course** in a fresh Exploration flight from Earth.

Choose **Skip lesson** to leave early. During guidance, **Hide tips** leaves the burn active. Use **Abort burn** to stop it. Reopening an interrupted first flight picks up from your survey, sample or saved plan. **Inspect plan** lets you check your own manoeuvres without changing them. You can replay the lesson around Earth with **Replay lesson** or from your pilot account.

</details>

<details>
<summary><b>2. Your First Manoeuvre &amp; Transfer to the Moon</b></summary>

<br />

For a **quick practice burn**, open **Orbit** (`M`), leave the burn time at `60 s`, enter `10 m/s` prograde and choose **Add burn**. Inspect the projected orbit and fuel margin, then choose **Execute next burn**. Steering or choosing **Abort burn** cancels the manoeuvre. Fuel already spent stays spent.

If you stop before ignition, choose **Review saved burn**. You can fly the remaining countdown or set T+ to `60 s` again and choose **Update burn**. If the time has passed, plan a new burn. You earn lesson credit when the manoeuvre succeeds, even if you skip the comparison.

When ignition is more than 90 seconds away and the coast is safe, the button offers a faster coast and names the rate. Choosing it arms the burn. Flight returns to `1×` before ignition so the ship can line up. To coast without arming anything, leave the plan in Orbit and return to flight.

**Reach the Moon (stock ship from Earth):**
1. Start a fresh **Exploration → Earth** flight with the stock engine (skip the practice burn).
2. Target **Moon** and open **Orbit** (`M`). Once the forecast is ready, choose **Moon course → Fill draft**, then **Add burn**.
3. Return to flight and accelerate time (`]`). When the alert drops you back to `1×`, reopen Orbit within ~10 seconds and choose **Execute next burn**.
4. Repeat for **Correct approach**, coast until the Moon becomes your primary body, then repeat for **Brake at Moon** and **Lower periapsis** (targeting ~300 km altitude).
5. Scan within `1,000 km` (`F`) and collect orbital dust within `500 km` (`C`).

You can use up to 250 kg of fuel to steer. The first burn aims wide of the Moon on purpose, and the second closes the gap. The course ends in orbit. Before you land, refuel at **Flights → Space stations → Far Lantern**. If the course closes, **Autopilot** can usually still fly you there.

**Manual lunar burns (optional):**
Subtract your current `T₀` (under *Flight model and units*) from the target J2000 TDB epoch to enter `T+ (s)`, planning one burn at a time:

| Burn | Epoch (s since J2000 TDB) | Prograde (m/s) | Normal (m/s) | Radial (m/s) |
| :--- | ---: | ---: | ---: | ---: |
| Depart Earth | `21,079,830` | `3,128` | `0` | `0` |
| Correct approach | `21,133,820` | `−223` | `721` | `85` |
| Brake at Moon | Closest approach (rounded to 60 s) | `−600` | `0` | `0` |

</details>

<details>
<summary><b>3. Fly with the Autopilot</b></summary>

<br />

Press `Y`, or choose **Autopilot** in the HUD or under **Maps**. Flight pauses while you configure a program.

1. Pick one of the eight programs. **Fly to…** offers worlds one hop away (moons of your current planet, its parent planet, or its neighbours) and names the first stop for farther destinations.
2. Check each burn, the arrival orbit and the fuel left after margins. A basic jump costs 500 kg each way. For a lunar refuelling stop, open **Flights → Space stations** at the Moon and check the route to **Far Lantern** before flying home. When the quote warns you could be stranded, you must accept that risk to engage.
3. Choose **Engage**. The guidance readout displays the active step and countdown while time warp changes automatically. Use `[` / `]` or the warp buttons to set the speed limit. On a long transfer, look for **Fast →** at `100000×`. Press `]` once more to fast-forward the long coasts on this trip. The ship slows for encounters and burns. Press `[` to cancel fast-forward.
4. Steer, cut the engine (`X`), change attitude hold, or choose **Disengage** at any time to resume manual flight.

**Notes on autopilot behaviour:**
- **Fly the burn plan** executes the burns you created in the Orbit planner, reserving 25 m/s for attitude and refusing burns after an atmospheric or terrain impact.
- **Descend and hover** brakes from an airless orbit to a low hover without touching down, checking that enough fuel remains to hover and climb back to orbit. Open **Flights → Landing controls** to land by hand. Taking over during a hover cuts the engine, so throttle up promptly. Left unattended, the autopilot automatically climbs back to orbit when only climb fuel remains.
- **Falling back from orbit?** **Circularise** at apoapsis and **Change altitude** burn immediately if the next pass would dip into air or terrain. From a hover or low suborbital arc over airless ground, use **Climb to orbit**.
- Autosaves preserve your ship's trajectory and fuel. Re-engage Autopilot after loading.

</details>

<details>
<summary><b>4. Land by Hand, Walk on the Surface &amp; Return to Orbit</b></summary>

<br />

**Practice or choose a site:**
Open **Flights → New &amp; saved flights → Landing**. Choose the **Moon** and select **Practice landing → Start flight** to begin a Sandbox flight 25 m above a sunlit site, or enter coordinates on any of 27 Solar System bodies (negative angles are south or west; ocean and steep or uneven ground are unsafe). From an existing orbit, open **Flights → Landing controls**, use **Mark** for bearing and distance, or use **Auto → Approach** to brake from an airless orbit to a low hover.

**Touch down:**
- Clearance is measured beneath the landing pads.
- On a world's dark side, choose **Night view** to see the ground's relief and range rings below the ship.
- **Rate** mode holds your velocity relative to the rotating surface. Choose **Settle −0.5** to descend at 0.5 m/s, nudge **East** / **North** to move over clear ground if you see **Uneven ground**, then choose **Zero rates** to kill drift. Aim for under 0.5 m/s drift and less than 5° tilt until **Launch** appears.
- **Manual** mode gives full attitude and throttle control (`↑`/`↓` or the thrust slider). Tap **Set hover throttle** to hold vertical speed when upright (re-trim as fuel burns), toggle **Level** to keep upright, or press `X` / **Cut** to shut down engines immediately.
- Taking over from **Rate** or the low-altitude **Approach** sets hover throttle when the ship is upright, even if the engine was coasting or braking. Steering switches to Manual. **Level** keeps you upright. You can still be climbing or descending. Choose **Rate** to brake, or **Zero rates** if you’re already in Rate. Leave room to stop.
- Steering out of **Level** keeps your throttle setting. Watch your tilt, speed and drift. With manual power set, **Stop rotation** (`Z` or the left trigger) engages Level without cutting thrust. Taking over from Autopilot’s separate **Descend and hover** program cuts power.

**Step outside &amp; collect field samples:**
1. Once resting on the pads, choose **Step outside**.
2. Pick a site under **Choose site** and press **Face target**. Walk with `W`/`S`, turn with `A`/`D`, sidestep with `Q`/`E`, and hold `Shift` to move briskly (or use the touch pad / gamepad sticks).
3. Move within 2.5 m and choose **Collect sample**, press `C` or use D-pad down. Your Collect key still works while you hold `Shift`. Open **Field log** to review your finds. Stay within 1 km of the lander for radio contact. You cannot walk across water, steep slopes or landing gear.
4. Your walk and field samples save automatically. Use **Continue playing** to resume on foot.
5. Choose **Guide to ship → Face target**, walk within 8.5 m, and choose **Board**.

**Climb back to orbit:**
Choose **Launch** for a powered liftoff. Once the pads clear the ground on a suitable world such as the Moon, choose **Auto → To orbit** for a guided ascent. (The stock ship cannot reach Earth orbit from the ground on a single tank; use **Earth Return** below for a guided Earth landing and takeoff.)

</details>

<details>
<summary><b>5. Dock at Orbital Stations &amp; Refit Your Ship</b></summary>

<br />

Five moving stations orbit worlds in Sol: **Meridian** (Earth), **Far Lantern** (Moon), **Aster Vale** (Mars), **Stormwatch** (Jupiter), and **Shepherd** (Saturn).

1. From Earth orbit, open **Flights → Space stations**. Meridian begins 160 m away. Beyond 1 km from a station around your current world, choose **Quote transfer** to check the approach. Confirming a regular transfer spends the quoted fuel and places you 160 m out.
2. Choose **Guided approach**. Guidance handles braking. Use **Pace** up to `16×` to speed up the approach, then choose **Capture** when ready.
3. For manual docking, choose **Manual** and **Align** to point the nose at the port. Use `W`/`S` (in/out), `A`/`D` (left/right), and `Q`/`E` (down/up) in the port's frame, release to coast, **Brake** to match motion, or **Abort** to back away. Aim for under 0.3 m/s closing speed with the alignment diamond centred.
4. Once docked, choose **Service ship** for free refuelling and repairs. Pick a hull finish and fit one payload:
   - **Spectrometer** — +50% scan speed and range.
   - **Jump Relay** — −20% fuel cost and cooldown on your next interstellar jump.
5. Docking and refits save automatically, so you can continue at the same berth. Choose **Depart** (releases at 0.55 m/s), then **Move clear** and wait for **Clear of arrays** before lowering your orbit or closing the station deck.

**Short of fuel?** If a safe transfer costs more than you have, look for **Confirm tow**. The station tug powers both burns for free and tops up your approach fuel to 40 kg if needed. You still fly the last 160 m. If the tank runs dry inside 1 km, choose **Request 40 kg of emergency fuel**.

**Heading from Jupiter to Saturn?** Dock at Stormwatch, choose **Service ship**, then **Quote high orbit**. Check the arrival time and 500 kg charge. **Confirm departure** takes you to a high orbit around Jupiter. From there, open **Autopilot → Fly to… → Saturn** to review the separate transfer. If you see a warning about braking fuel, stay in orbit and check again later. A different departure date can make capture much cheaper.

</details>

<details>
<summary><b>6. Missions, Return Surveys &amp; Pilot Ranks</b></summary>

<br />

Open **Flights → Missions → Board**, pick a job, and choose **Accept mission** before starting the work. The current objective stays visible in flight. Open **Active** to review steps or abandon a job without losing discoveries. Once every step is complete, choose **File report** to earn the reward. You can open **Missions** directly from the station while docked.

| Mission | Requirements | Merit |
| :--- | :--- | ---: |
| **First light** | Scan a new world and collect dust within the displayed range. The limit is 500 km or 100 km above the atmosphere, whichever is higher. At Saturn it’s 820 km. | 2 |
| **Sea trials** | Dock at a station, fit a Spectrometer or Relay, and depart with it. | 2 |
| **Two bearings** | Take two new scans of a known world at least 45° apart around its centre (return to `1×` for each scan). | 3 |
| **Ground truth** | Collect field samples at two different surface sites and return to a bound orbit above air and terrain. | 4 |
| **Return signal** | Open **Returns** while away from a previous discovery, travel back, and take a fresh orbital reading. | 3 |
| **Special delivery** | Collect a new field sample and dock at the station orbiting the same world. | 5 |
| **Second camp** | Collect a sample at least 0.25° from your previous site on that world, then regain orbit. | 5 |
| **Station to station** | Dock at two named stations in order. | 6 |
| **The long way home** | Leave a known world, discover another under a different star, collect its dust, and return for a new scan. | 8 |

**Six Pilot Ranks:** **Cadet** (0 merit, starting rank), **Surveyor** (2 merit, unlocks deliveries, second camps, and station pairs), **Navigator** (5 merit, unlocks *The long way home* once you have a jump drive), **Pathfinder** (10), **Expedition lead** (18), and **Fellow** (30). Higher ranks add hull markings and scale up to +50% scan speed/range and −20% jump fuel/cooldown — stacking multiplicatively with fitted station equipment.

**Sample Delivery Walkthrough (Moon → Far Lantern):**
1. In **Exploration → Earth**, accept **Sea trials**, dock at Meridian, fit a Spectrometer or Relay, depart, and file.
2. Service at Meridian, depart, move clear, and use **Autopilot → Fly to… → Moon**. Once in lunar orbit, open **Space stations → Quote transfer**, dock at **Far Lantern**, and service your ship.
3. Accept **Special delivery**, use **Autopilot → Change altitude** to enter a 104 km lunar orbit, and use **Landing controls → Auto → Approach** to reach a hover. Shift laterally in **Rate** mode if the ground reads uneven, zero rates, and settle onto a clear site.
4. Step outside, collect a sample, board, launch, and run **Auto → To orbit**. Quote a transfer back to Far Lantern, dock, and file the delivery.

</details>

<details>
<summary><b>7. Earth Return: Reentry, Landing &amp; Takeoff</b></summary>

<br />

The **Exploration → Earth** survey completes when you return to a bound Earth orbit after surveying Earth and the Moon. **Earth Return** is a separate guided atmospheric reentry, touchdown, and liftoff sequence from low Earth orbit.

1. Start a fresh **Exploration → Earth** flight (seed `1`), keep Earth targeted with throttle off at `1×` and open **Flights → Earth Return** within the first minute. From a loaded flight, **Fresh orbit → Start Earth Exploration** switches to the Earth slot. Review the backup notice first. **Back** on the confirmation keeps your current flight.
2. Choose **Prepare return** to check the trajectory while paused. **Cancel** returns to the paused flight. **Transfer** hands over to guided descent and switches the speed readout to Earth’s rotating surface.
3. Choose **Begin return** (thrusters clear Meridian, then a 300 m/s deorbit burn), then **Brake** to monitor dynamic pressure and heat-shield temperature, followed by **Approach** for powered descent. Read the time estimate while the flight is held. **Wait** resumes descent in real time. Choose **Descend** or **Climb** before clearance falls to 830 m.
4. Choose **Descend** (54 m), **Lower** (16 m), and **Land** to settle onto the gear with engines off. Use **View** to switch cameras or **Sunset** to preview lighting without advancing the flight clock.
5. Choose **Depart → Ascend → Hover** to finish 20 m above the terrain (or **Coast** after liftoff for a brief engine cut).
6. Choose **Close → Restart** to return to the game or **Return to menu** to open Flights. At `/play`, Restart checks for saved flights and recovery copies. If you just chose **Start Earth Exploration**, the game checks the Earth slot first, even after a refresh. Restart at the original Railway address (`/`) also checks Earth. Select **Continue** to keep an existing Earth flight. With no Earth flight, you start in Earth orbit.

</details>

<details>
<summary><b>8. Discoveries, Upgrades, Unknown Systems &amp; Binary Stars</b></summary>

<br />

- **Scan, name &amp; upgrade:** Target a world, scan (`F`), and collect orbital dust (`C`). Open **Flights → Flight journal** to name your discovery and compare it against Earth, then spend survey data and resources in **Flights → Upgrades**.
- In either Exploration start, if your first engine or heat shield leaves you short of a jump drive, choose **Review trade-in** in Upgrades before your second survey. Check the credit and remaining balance, then confirm to exchange that upgrade for the drive. You keep your scanner. The exchange does not refill your tank.
- **Explore an unknown system:** Start **Exploration → The Great Unknown** (try seed `42`), unlock the **Jump drive**, and open **Galaxy Atlas** (`G`) → **Browse stars → Survey targets**.
- **Visit a binary star:** Start **Sandbox** (seed `0`), press `G`, browse **Explore regions** across the Milky Way, or choose **Browse stars → Binary stars** (`gen/1/0,10,0/1`) to preview the orbiting pair and jump. Return to Sol anytime via **Browse stars → Visits → Sol**.

The Galaxy Atlas opens on **Can visit**. Stars marked **Jump** host playable systems. **All stars** and **View only** let you inspect catalogue stars such as Sirius. Only **Confirm jump** spends fuel. If you cancel after **Review jump**, an active Autopilot trip continues at `1×`. Use the warp arrows to raise the limit again. Keep **500 kg** in reserve for a basic jump. Once your drive is unlocked, the Orbit planner and Autopilot warn whenever a manoeuvre would eat into that reserve.

</details>

<details>
<summary><b>9. Observatory &amp; Orbital Photography</b></summary>

<br />

**Observatory (8 Remote Targets):**
Open **Flights → Observatory** (pauses flight automatically and costs no fuel) to inspect the **Black Hole** (compare Doppler beaming and toggle **Dark sky** for lensed background stars), **Nebula**, **Pulsar** (toggle **Field lines**), **Sun** (toggle **Corona**), **Eyeball World**, **Ringed World**, **Rogue Planet** (switch to **Visible light**), and **Jupiter** (try **Track storm**). Drag or use arrow keys to pan, `+`/`−` to zoom, `0` to recentre, `H` to hide controls, and **Capture PNG → Download PNG** to save a clean frame.

**Orbital Photography (in flight):**
1. Start a Sandbox flight around **Saturn** (or fly anywhere you like) via **Flights → New &amp; saved flights → New flight → Sandbox**.
2. Press `B` or choose **Flights → Photograph** to pause the simulation and frame the shot.
3. Orbit or zoom with pointer, touch, or keyboard (`+`/`−`), toggle **Hide ship**, adjust **Exposure** and field of view, press `H` to fold controls away or `0` to reset, then choose **Capture** and **Download PNG**. Closing the camera restores your exact view and pause state without steering the ship.

<br />

<img src="tasks/ops/exploration/sandbox.png" alt="Sandbox starting orbit choices on a phone" width="32%" />
<img src="docs/evidence/orbital-light/photo.png" alt="Orbital camera controls with Saturn in the viewfinder on a phone" width="32%" />
<img src="docs/evidence/orbital-light/mars.png" alt="Mars in a phone-sized flight view" width="32%" />

</details>

<details>
<summary><b>10. Saves, Recovery, Cloud Sync &amp; Moving Flights</b></summary>

<br />

**Automatic progress**
The game keeps one current flight per slot. Progress saves as you fly, when you pause and after milestones such as surveys, landings, dockings and jumps. Choose **Continue playing** or open [`/play`](https://thegreatunknown.space/play) to resume. **Flights → New &amp; saved flights** shows your other flights with their location, survey count and date when known.

If you’re heading into the ground or atmosphere, the game keeps an earlier checkpoint on this device alongside the latest approach. It also keeps that checkpoint when another body could change your path. On an interplanetary trip this can take you back to the orbit you left. Use **Earlier checkpoint** in New &amp; saved flights to go back. Flying from there replaces your latest flight, including any surveys you’ve made since. For a flight first received during descent, the earliest available position may already be hazardous.

Autosave can keep surveys and samples earned while a manual burn is counting down or lining up. Reloading leaves the plan disarmed. Review it in **Orbit** before you execute it again. Saving waits while the engine fires. If a plan exceeds your remaining Δv, progress still saves, but the unaffordable plan is left out.

The save line tells you when a waiting flight saves next, such as **Saves after this burn**. Reloading sooner takes you back to your last save. You can still scan and collect. If you see **Reload loses rewards**, closing or reloading will take you back to an earlier save. Finish the manoeuvre and wait for **Rewards unsaved** to clear. If a warning stays, check **Flights → New &amp; saved flights** before leaving.

If a tab closed with a different flight in progress, compare the interruption and device save. **Keep current flight** moves the interruption to **Preserved copies** and frees space for the next interruption. After you replace the active save, choose **Load restored flight** or load another flight to continue.

After a crash, **Try again** keeps the original flight on this device. If you earn a survey or upgrade on a retry, the game keeps that attempt too when you try again. In **New &amp; saved flights → Saved flights**, choose **Restore previous local save** or **Restore saved retry** under the relevant slot. Check the location, progress and date, confirm the restore, then choose **Load**.

The previous local save changes when a new flight first saves. If another restart, import or cloud restore would displace an older backup with progress, look in **Preserved copies** on that device. Export the copy, then use **Account &amp; saves → Import file** to open it. A practice flight with no earned progress can be replaced. Export any particular flight you want to keep before starting over.

**Playing across devices**
Guest flights stay in this browser. Sign in with **Google**, **GitHub** or an **email code** to sync automatically. If you’re offline, progress stays on this device until the game is open and connected again. Check **Account &amp; saves** for cloud status and up to three versions per slot. If two devices changed the same flight offline, choose which one to continue.

**Bringing browser flights into an account**
Choose **Transfer browser flights** after signup or in account settings in the browser where you played. The game checks all three slots, backups and interrupted flights and keeps the guest originals. If a batch could replace account progress, review the affected flights and choose which slots to bring over. Replacements require confirmation. Choose **Continue playing** to resume. Look under **Account &amp; saves → Earlier cloud saves** for previous versions. Older backups beyond the three-version limit stay in the browser. Guest files in **Preserved copies** also stay local. To export one, sign out and open **Saved flights → Preserved copies** in the original browser.

Use **Manage account → Security** to manage your profile or delete the account and its cloud flights.

**Moving a flight from the original Railway URL:**
Browser storage is per origin. To migrate a flight from [`thegreatunknown.up.railway.app`](https://thegreatunknown.up.railway.app), open it in the browser where you played and choose **Export** beside each flight. Then open [`thegreatunknown.space`](https://thegreatunknown.space), enter flight, and choose **Flights → Account &amp; saves → Import file** (or **New &amp; saved flights → Import &amp; restore**).

</details>

<details>
<summary><b>11. Built-In Device Self-Test (<code>/?selftest</code>)</b></summary>

<br />

Open [`thegreatunknown.space/?selftest`](https://thegreatunknown.space/?selftest) to test flight controls or run optional local benchmarks (`startup`, `high`, `low`, `terrain`, `heap`) without touching your saved campaigns. Results stay inside your browser tab and are exported as JSON only when you click export.

</details>

---

## Architecture & Tech Stack

The game runs entirely in the browser with no installation required, and can be installed as a standalone web app on supported desktop and mobile browsers (launching directly into [`/play`](https://thegreatunknown.space/play)). Cross-origin isolation (`COOP`/`COEP`) enables `SharedArrayBuffer` so terrain workers stream cube-sphere tiles directly to the renderer.

| Layer | Technology |
| :--- | :--- |
| **Rendering** | Three.js `WebGPURenderer` &amp; TSL (`three@0.187`), automatic WebGL2 fallback |
| **Physics &amp; Contact** | Custom float64 SI orbital mechanics + Rapier WASM (`@dimforge/rapier3d-compat`) for local surface contact |
| **Language &amp; Build** | Strict TypeScript 6, Vite 8, pnpm 10, ESLint 10, Prettier 3 |
| **Saves &amp; Accounts** | Local IndexedDB + optional Clerk sign-in, Node.js API, Railway PostgreSQL, and private S3-compatible object storage |
| **Error Reporting** | Optional Sentry reporting (code locations &amp; build revision only — no accounts, saves, or telemetry). See the [privacy policy](https://thegreatunknown.space/privacy.html) and [server setup](ops/PLAYER-ACCOUNTS.md#optional-crash-reporting). |
| **Astronomical Data** | NASA Earth Observatory (Blue Marble / Black Marble / MODIS), NASA/JPL ephemeris fits, HYG 4.4 stellar catalogue |
| **Testing** | Vitest (`2,550+` unit tests across `258` files) &amp; Playwright (`68` end-to-end suites across Chromium, Chrome, Firefox, WebKit &amp; Edge) |

---

## Local Development

Requires **Node.js 24** (`>=24 <25`) and **pnpm 10**.

```bash
pnpm install --frozen-lockfile
pnpm dev            # Start local Vite dev server
pnpm build          # Typecheck and build production bundle to dist/
pnpm preview        # Preview the production bundle with Vite
pnpm start          # Serve the built app with the optional Node.js cloud save API
pnpm typecheck      # Run TypeScript checks (app, worker, and node configs)
pnpm lint           # Run ESLint with zero warnings allowed
pnpm format:check   # Verify Prettier formatting
pnpm test           # Run Vitest unit tests
pnpm test:e2e       # Run Playwright end-to-end tests
```

With a production bundle and Firefox and Edge installed, run
`TGU_SCREEN_MATRIX=1 pnpm exec playwright test -c playwright.extended.config.ts`
to repeat the browser journeys and screen sizes on both engines.
Use `--project=firefox` or `--project=edge` to select one.

### Project Documentation

- [PLAN.md](PLAN.md) — Milestone plan, stream boundaries, and acceptance criteria
- [PROGRESS.md](PROGRESS.md) — Release history, verification logs, and performance records
- [DECISIONS.md](DECISIONS.md) &amp; [INTERFACES.md](INTERFACES.md) — Architecture decisions and module contracts
- [ops/PLAYER-ACCOUNTS.md](ops/PLAYER-ACCOUNTS.md) — Deployment guide for Clerk accounts, Railway storage, and optional Sentry reporting
- [CREDITS.md](CREDITS.md) — Asset provenance, astronomical data sources, and third-party notices
- [CONTRIBUTING.md](CONTRIBUTING.md) &amp; [SECURITY.md](SECURITY.md) — Contribution guidelines and vulnerability reporting

---

## License

Original project code and generated materials are licensed under the [MIT License](LICENSE). Third-party dependencies, NASA planetary imagery, and stellar catalogue data (including HYG 4.4 under CC BY-SA 4.0) remain under their respective licenses as documented in [CREDITS.md](CREDITS.md).
