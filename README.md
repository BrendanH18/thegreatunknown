<div align="center">

# The Great Unknown

**A physics-first 3D space exploration game that runs right in your browser.**

[![Play Now](https://img.shields.io/badge/▶_PLAY_NOW-Launch_in_Browser-ffc477?style=for-the-badge&logoColor=101824)](https://thegreatunknown.space/play)
[![License: MIT](https://img.shields.io/badge/License-MIT-3b82f6?style=for-the-badge)](LICENSE)
[![Sponsor](https://img.shields.io/badge/Sponsor-GitHub-ea4aaa?style=for-the-badge&logo=githubsponsors&logoColor=white)](https://github.com/sponsors/BrendanH18)

*Start 400 km above Earth. Fly to the Moon, land by hand and carry a rock sample back to Far Lantern station. Or pick a star, jump there and name the first world you find.*

<br />

<a href="https://thegreatunknown.space">
  <img src="docs/evidence/orbital-light/burn.png" alt="Three engines firing over the night side of Earth, with city lights below and the Sun rising to starboard" width="100%" />
</a>

</div>

---

## Highlights

- **Real Orbital Mechanics** — Double-precision SI physics, finite-time burns, interactive orbit planner, time warp, and manual or guided transfers from low Earth orbit to the Moon.
- **Autopilot** — Eight programs: fly to a moon, planet or neighbouring world and brake into orbit, circularize, change altitude, match a plane, coast to an apsis, fly your own burn plan, descend to a hover over airless ground, and climb back to orbit. It quotes Δv and time first, warps the coasts for you and hands control back the moment you steer.
- **Atmospheric Reentry, Landing & Liftoff** — Fly a guided descent through Earth's atmosphere with heat-shield temperature and pressure telemetry, touch down on Rapier WASM contact physics, watch the sunset, and lift off again.
- **Surface expeditions** — Choose a dry site, fly the last metres yourself, step outside and explore. Collect field samples and follow the bearing back to the ship. Save on the surface and resume your walk on another device with a pilot account.
- **Orbital stations** — Dock at five moving stations in Sol. Match speed by hand or use guidance, service your ship and fit a spectrometer or jump relay. The hull finish, equipment and berth stay with a saved flight.
- **Missions and ranks** — Compare readings from two positions in orbit, carry a sample from the Moon to Far Lantern or go back to a world you named. File reports to earn rank markings, extend your scanner's reach and reduce jump costs.
- **The Milky Way & Binary Stars** — Chart real nearby stars from the **HYG 4.4** catalogue alongside procedural systems across six galactic regions, inspect orbiting binary pairs, and fire your jump drive to visit them.
- **Orbital photography** — Frame a sunrise from the cockpit, orbit the ship or hide it for a landscape. Adjust the field of view and exposure, then download a full-resolution PNG. Up to 8,114 additional catalogue stars light up the sky in Sol after launch.
- **Sandbox starting orbits** — Fly over the Moon, Mars, Jupiter or Saturn right away. Earth remains the default. Each start puts a fully fuelled ship into a circular orbit with the normal flight controls.
- **8-Target Observatory** — Pause flight anytime to study a relativistic **Black Hole** (Doppler-beamed accretion disc & photon ring), **Nebula**, **Pulsar**, **Eyeball World**, **Ringed World**, **Rogue Planet**, **Jupiter**, and the **Sun** — complete with clean PNG photo capture.
- **Campaigns, Discovery Journal & Upgrades** — Play **Sol Campaign**, **The Great Unknown** (seeded procedural start), or **Sandbox**; scan and sample worlds, name your discoveries, upgrade your engine and jump drive, and export local save backups.
- **Flight controls and sound** — Fly with a keyboard, gamepad or touchscreen. Enable adaptive audio in flight and try the [device benchmark](https://thegreatunknown.space/?selftest) in your browser.

---

## Screenshots

<table>
  <tr>
    <td width="50%">
      <img src="public/home-field.jpg" alt="A suited pilot facing the lander after collecting a sample on the Moon" />
      <br /><sub><b>On foot</b> · Follow the beacon back to the ship after a lunar walk.</sub>
    </td>
    <td width="50%">
      <img src="docs/evidence/launch/docking.jpg" alt="A guided approach to Meridian above the night side of Earth" />
      <br /><sub><b>Docking</b> · Match Meridian’s motion and bring the probe within reach.</sub>
    </td>
  </tr>
  <tr>
    <td>
      <img src="public/home-station.jpg" alt="A docked ship with a cobalt finish and a spectrometer mounted on its engine pods" />
      <br /><sub><b>Refitting</b> · Choose a hull finish and fit a spectrometer or jump relay.</sub>
    </td>
    <td>
      <img src="public/home-mission.jpg" alt="The Return signal mission for a world the pilot named Blue Lantern" />
      <br /><sub><b>Return survey</b> · Revisit a discovery and file a second reading from orbit.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/evidence/m7-flight/desktop-hole.png" alt="Black Hole Observatory — Relativistic Doppler-beamed accretion disc and photon ring" />
      <br /><sub><b>Observatory · Black Hole</b> — Doppler-beamed accretion disc &amp; photon ring</sub>
    </td>
    <td width="50%">
      <img src="docs/evidence/orbital-light/cockpit.png" alt="Cockpit view with live attitude indicator, altitude, fuel, and throttle HUD" />
      <br /><sub><b>Cockpit View</b> — Live attitude ball, orbital telemetry &amp; throttle</sub>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/evidence/m5-live/desktop-galaxy.png" alt="Galaxy Atlas showing Milky Way spiral arms and star catalogue" />
      <br /><sub><b>Galaxy Atlas</b> — Milky Way spiral arms, HYG 4.4 real stars &amp; jump planner</sub>
    </td>
    <td width="50%">
      <img src="docs/evidence/m8-flight/hosted-rings.png" alt="Ringed World in the Observatory with planetary shadow across the rings" />
      <br /><sub><b>Observatory · Ringed World</b> — Procedural worlds &amp; planetary ring shadows</sub>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/evidence/orbital-light/jupiter.png" alt="The ship over Jupiter's bands and red storm" />
      <br /><sub><b>Jupiter</b> · A new Sandbox flight above the cloud belts</sub>
    </td>
    <td width="50%">
      <img src="docs/evidence/orbital-light/saturn.png" alt="Saturn casting a shadow across the far side of its rings" />
      <br /><sub><b>Saturn</b> · A photograph with the ship hidden</sub>
    </td>
  </tr>
</table>

---

## How it's built & cloud saves

The game runs in the browser without installation. Three.js WebGPURenderer draws the scene with TSL shaders and falls back to WebGL2.
On supported browsers, install **The Great Unknown** to open straight into [flight](https://thegreatunknown.space/play) in its own window. It still needs a connection.
The simulation uses double-precision SI units for orbital flight and Rapier WASM for local surface contact.
Cross-origin isolation lets the terrain workers share tile buffers with the renderer.

Guests can fly immediately and save to IndexedDB in the current browser.
For cross-device play, sign in through Clerk with Google, GitHub or an email code.
To bring an existing guest flight along, choose **Flights → Account & saves → Copy guest save** and confirm the import. The original stays in the guest archive.
The Railway service keeps save metadata in PostgreSQL and private flight archives in object storage, with up to three versions per mode.
On another device, choose **Restore from cloud**, confirm the import and load the flight.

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
| **Photograph** | `B` |
| **Recenter Camera** (keep the current view) | `0` or double-click the flight view |
| **Orbit Planner / System Chart / Galaxy Atlas** | `M` / `N` / `G` |
| **Autopilot** | `Y` |
| **Time Warp** (slower / faster) | `[` / `]` |
| **Pause / Preferences / Diagnostics** | `Escape` / `,` / `` ` `` |

Change keys in **Settings**. Walking and docking follow the same pitch, yaw and roll keys. Increasing time warp releases prograde, retrograde or target hold and returns you to manual control.

While paused, choose **Flights → Landing controls** or **Flights → Space stations** to resume with that panel open.

If an impact or overheating destroys your ship, **Try again** repeats the launch with a fresh ship. After loading a save, it restarts the same mode and seed. In Sandbox it uses the saved landing site or a safe orbit around the saved body when available. Choose **Load save** to recover saved progress or **New flight** to start elsewhere.

> **Requirements:** A modern desktop or mobile browser with **WebGPU** or **WebGL2** (floating-point colour targets). Sound stays silent until you click **Enable sound**, and flight cues remain readable without audio.

---

## Flight Guides

Open **Flights → New & saved flights → Copy link** to share your current
world. Try [Saturn’s rings](https://thegreatunknown.space/play?seed=1&body=saturn)
or [a lunar approach](https://thegreatunknown.space/play?seed=1&body=moon&lat=15&lon=112).
A friend starts a fresh Sandbox flight. Over safe ground near the surface,
they begin 25 metres above the site. Your progress stays private. In the
[Observatory](https://thegreatunknown.space/play?observatory=hole), **Copy link**
shares the selected instrument. If clipboard access is blocked, select
the link in the dialog and copy it manually.

<details>
<summary><b>Photograph Saturn's rings</b></summary>

1. Save your current flight if you want to come back to it. Open **Flights → New &amp; saved flights → New flight**.
2. Under **Sandbox starting orbit**, choose **Saturn**. Select **Sandbox · Saturn** and confirm **Start flight**. Starting a new flight discards unsaved progress.
3. Open **Flights → Photograph**. The simulation pauses. Drag or use the arrow keys to compose the shot. Pinch, scroll or use `+` and `−` to zoom. On a narrow phone, widen the field of view to fit both ends of the rings.
4. Select **Hide ship** and adjust **Exposure**. Press `H` to fold the controls away or `0` to reset. **Capture** previews the image. Use **Retake** to adjust it or **Download PNG** to save it locally.
5. Close the camera to return to the original view and pause state. The camera never steers the ship.

<img src="docs/evidence/orbital-light/start.png" alt="Sandbox orbit choices on a phone" width="32%" />
<img src="docs/evidence/orbital-light/photo.png" alt="Phone camera controls with Saturn in the viewfinder" width="32%" />
<img src="docs/evidence/orbital-light/mars.png" alt="Mars in a phone-sized flight view" width="32%" />

</details>

<details>
<summary><b>Your First Manoeuvre &amp; Transfer to the Moon</b></summary>

<br />

**Quick first burn:**
Open **Orbit** (`M`), leave the burn time at `60 s`, enter `10 m/s` prograde, and click **Add burn**. Check the projected orbit and fuel, then choose **Execute next burn**. Steering or **Abort** cancels an armed burn (propellant already spent still counts).

**Reach the Moon (stock Sol Campaign):**
1. Start a fresh **Sol Campaign** with the stock engine (skip the practice burn).
2. Select **Moon** as your target and open **Orbit** (`M`). Once the forecast is ready, choose **Moon course → Fill draft**, then **Add burn**.
3. Return to flight and accelerate time (`]`). When the alert drops you back to `1×`, reopen Orbit within ~10 seconds and choose **Execute next burn**.
4. Repeat for **Correct approach**, coast until the Moon becomes primary, then repeat for **Brake at Moon** and **Lower periapsis** (targets ~300 km altitude).
5. Scan within `1,000 km` and collect a sample within `500 km`.

**Manual lunar burns (optional):**
Subtract the current `T₀` (under *Flight model and units*) from the target J2000 TDB epoch to enter `T+ (s)`, planning one burn at a time:

| Burn | Epoch (s since J2000 TDB) | Prograde (m/s) | Normal (m/s) | Radial (m/s) |
| :--- | ---: | ---: | ---: | ---: |
| Depart Earth | `21,079,830` | `3,128` | `0` | `0` |
| Correct approach | `21,133,820` | `−223` | `721` | `85` |
| Brake at Moon | Closest approach (rounded to 60 s) | `−600` | `0` | `0` |

</details>

<details>
<summary><b>Fly with the Autopilot</b></summary>

<br />

Press `Y`, or choose **Autopilot** in the HUD or under **Maps**. Flight pauses while you choose.

1. Pick a program. **Fly to…** offers only worlds one hop away: the moons of the body you orbit, its parent planet and its neighbours. For anything further it names the first stop.
2. Wait for the quote. It lists each burn with its Δv and time, the total against the Δv you have, and the orbit you will end in. A program that can't work says why, for example `Needs 7,200 m/s · 6,062 available after margins`. Margins keep a small reserve and an allowance for corrections.
3. Choose **Engage**. The guidance box shows the program, the current step and a countdown. Time warp rises and falls on its own. `[` and `]`, or the warp buttons, set the fastest rate it may use. On a narrow portrait phone the guidance box takes the warp row, so the computer picks the rate until you take over.
4. Steer, cut the engine (`X`), change the attitude hold, or press **Disengage** at any time to take over.

**Fly the burn plan** flies the burns you set in the orbit planner. Its quote keeps 25 m/s for steering and refuses a burn that comes after the path drops into the air or may meet high ground. Where another body may bend the path first it cannot tell, and the quote says so. A burn cut short by a change of sphere of influence stops the plan and reports what is left.

**From the opening orbit:** Fly to the Moon (about 3.9 km/s, 9–10 days to the window, then 5 days), Mars or Venus (all the stock fuel, ending in an elliptical orbit), or change altitude in a few minutes of play.

**How it flies:** The autopilot plans with patched conics and finite burns, then corrects on the way from the state it actually reached. Burns always run at `1×`, after about a minute to turn and settle. **Descend and hover** never touches the ground. It checks the fuel again before it brakes, and stays in orbit if too little is left to hover and return. Choose **Flights → Landing controls** to take the same ship the rest of the way down. Taking over in a hover cuts the engine, and the ship falls until you throttle up. Whenever the autopilot hands back on a path that comes down by itself, its message says so. Left alone, a hover lasts until only the fuel for the climb back is left (about 25 minutes at the Moon with a full tank), and the autopilot then climbs to orbit by itself. The quote shows how long that is, and what each minute costs. A save keeps the flight but not its autopilot, so engage it again after loading.

**Falling back from orbit?** **Circularize** at apoapsis and **Change altitude** burn at once when the next pass would dip into air or ground, as long as you are still high enough. From a hover or a low arc over airless ground, use **Climb to orbit**.

</details>

<details>
<summary><b>Open the Observatory (8 Remote Targets)</b></summary>

<br />

Choose **Flights → Observatory** (flight pauses automatically; using the telescope costs no fuel).

- **Black hole** — Follow the far side of the accretion disc over the shadow, compare Doppler beaming, and toggle **Dark sky** to see lensed background stars. On High/Ultra, the moving disc targets `60 Hz`.
- **Nebula, Pulsar &amp; Sun** — Toggle **Field lines** on the Pulsar and **Corona** on the Sun.
- **Eyeball world, Ringed world, Rogue planet &amp; Jupiter** — Compare day/night hemispheres, switch Rogue planet to **Visible light**, or try **Jupiter → Track storm**.

Drag or use arrow keys to pan, `+`/`−` to zoom, `0` to recenter, `H` to hide UI, and **Capture PNG → Download PNG** for a clean full-resolution frame. Press `Escape` to return to flight.

</details>

<details>
<summary><b>Land by hand and fly back to orbit</b></summary>

<br />

**First landing** — Save any flight you want to keep. Open **Flights → New & saved flights → Landing**, choose the Moon, then **Practice landing → Start flight**. This starts a new Sandbox flight 25 m above a sunlit site. You can also enter coordinates on any of the 27 available Solar System bodies. Negative angles mean south or west. Steep ground, uneven footing and ocean are unsafe.

**Touch down** — The gap is measured under the pads. **Rate** holds your speed relative to the rotating ground. Choose **Settle −0.5** to descend at half a metre per second. Use **East** and **North** to move over a better spot, then **Zero rates** to stop drifting. Aim for a clear site, under 0.5 m/s of drift and less than 5° of tilt. **Pace** runs extra short steps during the approach. Let the feet settle until **Launch** appears.

**Fly by hand** — In **Manual**, steer with the ordinary flight controls and adjust thrust with the slider, `↑` or `↓`. Reduce thrust just below the hover mark to start down. Tap **Set hover throttle** to hold the current rate when upright. Trim it again as fuel burns. Increase thrust to slow a fall. **Level** keeps the ship upright while you control power. **Cut** or `X` stops thrust immediately. Closing the panel leaves your selected control running.

**Keep your flight** — Use **Save flight** once supported, or choose **Launch** for a powered climb. After the feet clear the ground, choose **Auto → To orbit** for a guided ascent on a suitable world. The Moon is a good first round trip. The stock ship cannot reach orbit from Earth's surface on one tank. The separate **Earth Return** sequence below still offers a guided landing and liftoff.

**Coming from orbit** — Open **Flights → Landing controls** in your current flight. **Mark** gives distance and bearing to the coordinates you choose. Fly toward them yourself. **Auto → Approach** can brake from a suitable airless orbit to a low hover at the site the ship reaches. Switch to Rate or Manual to land. The ship spends fuel throughout each burn and hover.

</details>

<details>
<summary><b>Take a walk and collect your first field sample</b></summary>

1. Land in ordinary flight or try a **Practice landing** on the Moon. Once the ship rests on its feet, choose **Step outside**.
2. Pick a destination under **Choose site** and press **Face target**. Follow the bearing until you are within 2.5 m. The first site is a short walk from the lander.
3. Walk with `W` and `S`, turn with `A` and `D` and step sideways with `Q` and `E`. Hold `Shift` for a brisk pace. On a touchscreen, hold a direction on the movement pad. On a gamepad, use the left stick to move and the right stick to turn.
4. Choose **Collect sample**. Open **Field log** to see what you brought back. Sites vary by world and landing location. Boots cannot cross water, steep slopes or the ship's landing gear. Stay within 1 km of the ship for radio contact.
5. To take a break, use **Flights → New & saved flights → Save flight**. Loading that flight puts you back on foot at the same place. A guest save stays in that browser.
6. Choose **Guide to ship**, then **Face target**. Walk back until **Board** becomes available within 8.5 m. Once aboard, choose **Launch**. Your samples go with you.

</details>

<details>
<summary><b>Dock at Meridian and refit the ship</b></summary>

1. Start in Earth orbit and open **Flights → Space stations**. Meridian starts 160 m away. Its orbit keeps moving while you fly.
2. Try **Guided approach**. **Pace** runs the same flight steps at up to 16×. Guidance uses the ship’s jets, spends fuel and stops short of the collar. Choose **Capture** when the light turns green.
3. For a hands-on approach, choose **Manual** and use **Align** to aim the nose. Hold W/S to move in or out, A/D to slide left or right and Q/E to drop or rise in the port’s frame. You can also hold the corresponding buttons. Release to coast. **Brake** matches motion and **Abort** backs away and brakes.
4. Aim for less than 0.3 m/s closing speed and centre the diamond. The instruments show the remaining limits on gap, offset, drift, tilt and spin. A fast arrival can push you back out. Try again from clear space.
5. Once aboard, use **Service ship** for a free refill and repairs. Pick a finish and one payload. The **Spectrometer** improves scan speed and range by 50%. The **Relay** cuts the next jump’s fuel and cooldown by 20% once you have a drive.
6. Save from **Flights → New & saved flights** to come back to that berth. **Depart** releases the ship at 0.55 m/s. Before lowering your orbit, choose **Move clear** and wait for **Clear of arrays**. The jets spend fuel to move the ship out of the docking lane and match speed. **Close station** gives you the usual flight controls.

Try Far Lantern over the Moon, Aster Vale over Mars, Stormwatch over Jupiter and Shepherd over Saturn from the other Sandbox starts. Beyond one kilometre, **Quote transfer** looks for a safe two-burn route to the nearby station around your current world. Review the fuel and time first. Confirming spends the quoted fuel and skips the coast. You fly the last 160 m.

</details>

<details>
<summary><b>Take a mission and earn your first rank</b></summary>

Choose **Flights → Missions → Board**. Pick one job and choose **Accept mission** before you start the work. The next step appears in flight. Use **Active** to review the requirements or abandon a job and keep your discoveries. Once every step is done, choose **File report**. The report, merit and active mission stay with this flight when you save.

| Mission | What earns the report | Merit |
| --- | --- | ---: |
| First light | Make the first scan of this world and collect its dust within 500 km. | 2 |
| Sea trials | Dock, fit a Spectrometer or Relay and depart with it. | 2 |
| Two bearings | Take two new scans of a known world at least 45° apart around its centre. Use warp to coast and return to 1× for each scan. | 3 |
| Ground truth | Collect samples at two different sites and return to a bound orbit above the air and terrain. | 4 |
| Return signal | Open **Returns** while away from a previous discovery. Travel back and take a fresh reading. | 3 |
| Special delivery | Take a new field sample and dock at the station above the same world. | 5 |
| Second camp | Collect a sample at least 0.25° from your last site here, then regain orbit. | 5 |
| Station to station | Dock at the two named stations in order. Earlier dockings stay in the log. | 6 |
| The long way home | Leave a known world, discover another under a different star, collect its dust and come home for a new scan. | 8 |

**First flight** — Try **First light** over Earth. If you've already scanned it, start with **Two bearings** or **Sea trials**. A repeat reading earns mission progress while leaving the ordinary discovery and dust rewards unchanged. Each mission pays once per world. Return reports use your current name for the world. For a return under another star, choose **Find** to review the destination in Galaxy. You still choose whether to spend the fuel.

**Rank** shows all six ranks. Surveyor at 2 merit opens deliveries, second camps and station pairs wherever their starting conditions are met. Navigator at 5 opens **The long way home** for pilots with a drive. Pathfinder, Expedition lead and Fellow follow at 10, 18 and 30. The highest rank improves scan speed and range by 50% and cuts jump fuel and cooldown by 20%. Rank bonuses multiply the fitted equipment's effects.

</details>

<details>
<summary><b>Fly a sample from the Moon to Far Lantern</b></summary>

1. In **Sol Campaign**, accept **Sea trials** and dock at Meridian. Fit a Spectrometer or Relay, depart and file. For **Station to station**, accept the mission and make a fresh capture at Meridian.
2. Choose **Service ship**, **Depart**, **Move clear** and then **Close station** when clear. Use **Autopilot → Fly to… → Moon**. After capture into lunar orbit, use **Space stations → Quote transfer**. Check the fuel, confirm the trip, fly the approach and dock at Far Lantern. File the report.
3. Service the ship again. Depart, move clear, close the controls and accept **Special delivery**. Use **Autopilot → Change altitude** for a 104 km lunar orbit. **Landing controls → Auto → Approach** can take you to a hover. If you see **Uneven ground**, use **Rate** to move sideways at about 1 m/s. Choose **Zero rates**, let drift settle and check for **Clear site**. Then use **Settle −0.5** or land by hand.
4. Step outside, collect a sample, board and launch. Once the feet clear the ground, choose **Auto → To orbit**. Get another transfer quote, dock at Far Lantern and file the delivery. The three reports bring you to Pathfinder with 13 merit.
5. To revisit the Moon, try **Second camp**. Check the reference coordinates and use **Mark** to plan another landing. A closer site still adds a field note. A qualifying return adds a comparison between the heights at the two sites.

Keep a fuel reserve and save before descent. Transfer costs depend on the orbit. The Moon is a good first choice. Worlds such as Earth need more than one tank for the climb back to orbit. In campaigns those offers wait for a jump drive.

**Ground truth on Earth** — Use **Flights → New & saved flights → Landing** and choose Earth, seed `1` and **Sunlit site**. This starts a fresh Sandbox flight. Settle promptly to conserve fuel, accept the mission, then collect two samples. Board, choose **Launch**, select **Level** once the pads clear and slide the throttle all the way up. Above **120 km**, choose **Cut** and coast at 1×. You can refuel here in Sandbox. Use **Galaxy** to jump to another star, then let the drive cool. Choose **Flights → Missions → Find Sol in Galaxy** and review the return jump. Budget fuel for both jumps. The report becomes available back in Earth orbit. Simply crossing 120 km still leaves you on a path back to the ground.

</details>

<details>
<summary><b>Return to Earth, Land &amp; Take Off Again</b></summary>

<br />

**Returning from the Moon?** The Sol Campaign survey ends when you get back
into a bound orbit around Earth after scanning and sampling both worlds.
You can keep exploring from there. **Earth Return** is a separate guided
flight from the starting orbit to the ground and back into the air.

1. **Save any flight you want to keep.** Start a fresh **Sol Campaign** with seed `1`. Leave Earth targeted, the throttle off and manual control at `1×`. Open **Flights → Earth Return** within the first minute, before planning a burn or starting a scan. From a loaded or older flight, choose **Fresh orbit → Start fresh** to reset the unsaved flight.
2. **Prepare return** checks the route from your paused orbit. You can still cancel here. **Transfer** ends ordinary flight. From here you choose when to proceed and guidance steers and throttles the ship.
3. **Begin return** slows the ship by 300 m/s. That lowers the opposite side of the orbit into the atmosphere. Choose **Brake**, watch the pressure and heat shield, then choose **Approach** for powered descent. Switch between fast assist and real time as you like.
4. **Descend** holds the ship about 54 m above the terrain. **Lower** brings it to about 16 m. Choose **Land** and let the gear support the ship with the engines off. Use **View** to change cameras or **Sunset** to preview the light without advancing the flight clock.
5. Choose **Depart → Ascend → Hover** to finish with the landing pads 20 m above the ground. For a shorter ending, choose **Coast** after liftoff to cut thrust for one second.

The route ends in the air. **Close → Restart** starts a new orbit.
**Return to menu** opens Flights, where you can load your earlier save.

</details>

<details>
<summary><b>Discoveries, Upgrades, Unknown Systems &amp; Binary Stars</b></summary>

<br />

- **Scan, name &amp; upgrade:** Select Earth, scan (`F`), and collect a sample (`C`). Open **Flights → Flight journal** to name your discovery and compare it to Earth, then spend survey data and resources in **Flights → Upgrades**. Save or export local backups under **Flights → New &amp; saved flights**.
- **Explore an unknown system:** Start a new flight with **The Great Unknown** mode (try seed `42`), buy the **Jump drive**, and open **Galaxy Atlas** (`G`) → **Browse stars → Survey targets**.
- **Visit a binary star:** Start **Sandbox** (seed `0`, all upgrades unlocked), press `G`, explore **Explore regions** across the Milky Way, or choose **Browse stars → Binary stars** (`gen/1/0,10,0/1`), preview the orbital pair, and jump. Return to Sol anytime via **Browse stars → Visits → Sol**.

The Galaxy Atlas opens on **Can visit**. **Jump** marks a star with a playable system. Choose **All stars** or **View only** to inspect stars such as Sirius. If pause or time warp is all that stands in the way, **Review jump** sets flight to resume at 1×. Only **Confirm jump** spends fuel.

Keep **500 kg** for a basic jump. Once you unlock the drive, the Orbit planner and Autopilot warn when a plan could use that reserve. Dock at a Sol station and choose **Service ship** for free refuelling.

</details>

<details>
<summary><b>Take your first guided flight</b></summary>

Choose **Get started** to create a pilot account or **Play as guest** to
fly locally. In the briefing, choose **Start tutorial** or **Fly on my own**.
Both choices enable cloud saves for a signed-in pilot. The browser remembers
guest tutorial choices separately.

You start 400 km above Earth. Follow the highlighted controls to scan Earth,
gather dust and plot a small change to your orbit. Compare the preview
before you decide whether to fire the engines.

Use **Skip** to leave the lesson or **Finish** after checking the result.
Choose **Fly to the Moon** to review the transfer in Autopilot. The Moon
is already selected. Check the fuel estimate and choose **Engage** to fly.
For a manual transfer, save first, start a fresh Sol Campaign, select
the Moon and open **Orbit → Moon course**.

**Replay lesson** is available in Sol Campaign around Earth. If you want
to repeat the whole sequence, save your flight and start a new Sol Campaign.
You can also open **First flight tutorial** on the pilot account page.
Players who launch directly at `/play` can choose **Start lesson** in flight.

</details>

<details>
<summary><b>Save a flight or move it to another device</b></summary>

Use **Continue playing** or open [the game](https://thegreatunknown.space/play)
to return to your latest save. If the game offers several flights, check
the location, survey count and save time before choosing one. Older flights
may have no recorded date. **New flight** starts at Earth and keeps your
manual saves. The next autosave replaces the previous recovery copy.

Use **Flights → New &amp; saved flights → Save flight** to keep a flight in
the manual slot for its mode. The game also keeps one local recovery copy
per pilot, including a separate one for guests. It tries to save after
scans, landings, docking and jumps, and when you leave the tab. If you see
**Recover**, choose it to resume that copy, then save the flight to keep it.
If a mode, briefing or shared location link skips this choice, the game
protects an existing autosave. Save the new flight manually to turn
autosaving back on.
An interrupted burn or unsafe approach may take you back to the last safe
checkpoint. Export a copy before clearing site data.

Browser storage belongs to one website. To move a flight from the
[original Railway address](https://thegreatunknown.up.railway.app), open it
there in the browser you used to play. Choose **Export** beside the mode.
On [thegreatunknown.space](https://thegreatunknown.space), enter the game
and open **Flights → Account &amp; saves** or **New &amp; saved flights →
Import &amp; restore**. Select **Import file**. Check the
mode and location before confirming. Choose **Load** to start the saved flight.

With [accounts enabled](ops/PLAYER-ACCOUNTS.md), returning pilots can choose
**Sign in** at the top of the homepage and then **Continue to flight** to
enable cloud saves. In flight, open **Account** or **Flights → Account
&amp; saves**. Guest saves stay separate. **Copy
guest save** brings a selected flight into your account. Manual saves sync
when connected. Autosaves stay on the device. On another device, choose the
cloud flight at launch or use **Restore from cloud** and then **Load**.
If both devices saved offline, review the two flights before
choosing a copy. You can restore either of the two earlier cloud versions.

**Manage account** opens your profile in another tab. Under **Security**
you can delete the account and its cloud saves. Browser copies stay on
the device. **Switch to guest** keeps your session active. Use **Sign out**
when you're finished on a shared device.

</details>

<details>
<summary><b>Built-In Device Self-Test (<code>/?selftest</code>)</b></summary>

<br />

Open the [device self-test](https://thegreatunknown.space/?selftest) to test flight controls or run optional performance scenarios (`startup`, `high`, `low`, `terrain`, `heap`) without touching your saved campaigns. All results stay local in your browser tab and can be exported as JSON on request.

</details>

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Rendering** | Three.js `WebGPURenderer` &amp; TSL (`three@0.187`), automatic WebGL2 fallback |
| **Physics** | Custom SI double-precision orbital mechanics + Rapier WASM (`@dimforge/rapier3d-compat`) for local contact |
| **Language &amp; Build** | Strict TypeScript 6, Vite 8, pnpm 10, ESLint 10, Prettier 3 |
| **Saves** | IndexedDB with optional Clerk sign-in, a Node.js API, PostgreSQL and private Railway object storage |
| **Error reports** | Optional Sentry reporting for browser and server errors. See the [privacy policy](https://thegreatunknown.space/privacy.html) and [server setup](ops/PLAYER-ACCOUNTS.md#optional-crash-reporting). |
| **Astronomical Data** | NASA Earth Observatory (Blue Marble / Black Marble / MODIS), NASA/JPL ephemeris fits, HYG 4.4 stellar catalogue |
| **Testing** | Vitest (`1,700+` unit tests) &amp; Playwright (`340+` end-to-end browser tests across Chromium, Firefox, WebKit &amp; Edge) |

---

## Local Development

Requires **Node.js 24** and **pnpm 10**.

```bash
pnpm install --frozen-lockfile
pnpm dev          # Start local dev server
pnpm build        # Typecheck and build production bundle to dist/
pnpm preview      # Preview the production build locally
pnpm start        # Serve the verified build, with optional accounts
pnpm test         # Run unit tests
pnpm lint         # Run ESLint (zero warnings)
```

For architecture notes, milestone history, and asset provenance, see [PLAN.md](PLAN.md), [PROGRESS.md](PROGRESS.md), [CREDITS.md](CREDITS.md), and [CONTRIBUTING.md](CONTRIBUTING.md).

---

## License

Original project code is licensed under the [MIT License](LICENSE). Third-party dependencies, NASA planetary imagery, and stellar catalogue data (including HYG 4.4 under CC BY-SA 4.0) remain under their respective licenses as documented in [CREDITS.md](CREDITS.md).
