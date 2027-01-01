# S2: combined sign-off for saves, menus, missions, slow connections and the phone

**Approve.**

I found no crash, no lost ship or save, no broken play and no regression from
`891ea1cc`. There is one finding worth fixing and four minor points. None
blocks.

Reviewer: Claude Opus 5.6. Build: `e26ce923`, production preview in Boat
`bx_5uvwq2w8`. Chromium unless a line says WebKit.

## Finding

### 1. The HUD says to land on the Moon or Mars without the fuel to return

Not a blocker. `891ea1cc` shows the same HUD line and has fewer warnings.

Steps, played at 390×844:

1. In Exploration, orbit the Moon at 120 km with 600 kg of fuel. I set this up
   by editing the position, target and fuel in an exported save and importing it.
2. The HUD correctly says "Low fuel · Flights → Space stations".
3. Open Missions and accept Ground truth. Return to flight.

**Expected:** the caution R03 added for other worlds, "No return to orbit on
this fuel · See Missions", or the station advice again.

**Actual:** the HUD changes to "Land via Flights → Landing controls". It does
the same with 2,500 kg. The low-fuel advice is gone.

**Cause:** `returnRoute` treats a ship above any world with a station as if its
tank were already full (`src/game/missionLaunch.ts:613-615`). The route then
looks easy, so `refuel` is never set and `fieldHint` falls through to the plain
landing line (`src/game/missionBrief.ts:481-491`).

| Exploration, Engine 0, active Ground truth | HUD | Brief |
| --- | --- | --- |
| Moon, 110 and 200 km, 600 to 9,000 kg | Land | "For a lunar round trip, refuel at Far Lantern" |
| Mars, 110 km, 600 to 9,000 kg | Land | "Refuel at a station first" |
| Mars, 200 km, 600 to 9,000 kg | Land | **No fuel warning** |
| Io, 110 and 200 km, 600 to 7,000 kg | No return to orbit on this fuel | "Refuel at a station first" |

**Why it does not block:** Auto → Approach refused at 600, 2,500 and 3,700 kg
with "Not enough fuel to hover and return", and the ship stayed in orbit. The
Moon brief names the refuelling stop before and after accepting. A pilot has to
ignore both and land by hand to be stranded. The table comes from the real
mission code at both commits. I played only the Moon rows, and did not fly a
hand landing to the end.

**Suggested fix:** when the fuel aboard is not enough but a full tank is, keep
`refuel: true` above station worlds. The Mars brief needs it most.

![Brief, refused Approach, and leaving Meridian](shots/fuel.jpg)

## Minor points

1. **Pads without the fuel to leave.** The brief says "Choose Abandon mission to
   take another" while the HUD and step still say "Landing controls → Step
   outside" (49 of 3,276 mission situations compared). Sampling still works, so
   this is only mixed advice.
2. **Blocked first script.** If the page's entry script itself fails to load,
   "Loading The Great Unknown…" stays with no button. A reload fixes it.
   `index.html` and `src/main.ts` are unchanged since `891ea1cc`. When any later
   script fails, the message and **Restart flight** appear and work.
3. **No More ↓ in Autopilot or System results.** Both scroll on phones without
   the tag that neighbouring panels now have. All their text can be reached.
4. **Resize wording.** When the toolbar widens, `adaptAutopilotPath` turns
   "Maps → Autopilot →" back but leaves "in Maps → Autopilot" and "Maps →
   Autopilot · Review" (`src/ui/readings.ts:94`). The longer path still works.
   Found by reading, not played.

## What I played

| Area | Result |
| --- | --- |
| Guest returns, 1366 and 390, WebKit 390 | A survey and dust came back after closing the tab in orbit. Closing during a lunar approach lost only the unsaved rewards the game had warned about. The Earth flight was intact. |
| Leaving with unsaved rewards, 1366, 390, 844, WebKit 320 | Load and New flight name the loss and focus Cancel. Cancel kept the flight and rewards. Accepting lost exactly what the text said. |
| Earth Return from a lunar hover, 320×480, also WebKit | The warning fits. Cancel kept the rewards. |
| Reload during Autopilot, phone, also WebKit | The HUD and menu both say how to re-engage. |
| Storage full | Autosave paused with a reason. It saved the survey once space was free. |
| Two tabs on one flight | The older tab says it cannot save. Loading gave the newer flight. |
| Two devices, offline then online, newer cloud save | The game asked which save to keep and named both. Choosing the cloud save loaded it, and the replaced one stayed restorable. |
| Sea trials, 1366 and 390 | Accepted, docked, closed and reopened while docked, fitted the Relay, departed, filed, +2 merit. |
| Sea trials with 700 kg | Docked and refuelled to 18,000 kg. Leaving without an instrument correctly asked for another docking. |
| First light | Scan and dust filed for +2 merit. |
| Slow start and first landing, 800 and 1500 kbit/s | Both finished. |
| Offline panels | Landing controls, Missions and Space stations say "unavailable" and work after reconnecting. |
| Earth Return at 700 kbit/s | Showed its progress and was ready after 65 s. |
| Phone panels, 390, 844, 320, WebKit 844 | All text can be reached. More ↓ shows when there is more and hides at the end. |
| Turning the phone inside a panel | Fine for flights, Missions and Landing controls. |
| 19 longest objective lines, 320 to 1280 wide | None cut or overlapped. Autopilot directions name the Maps button on phones. |

Contact sheets: [390×844](shots/m390.jpg), [844×390](shots/m844.jpg),
[320×480](shots/m320.jpg).

I also read the combined save, menu, mission, cloud and layout code where the
repairs meet, and found no conflict there beyond the points above.

## Not tested

- Real phones, Safari or real touch hardware. WebKit ran only where noted.
- `891ea1cc` in a browser. I compared it by source, and by running the mission
  text code for finding 1.
- Switching between two signed-in pilots with unsaved rewards. I read that code
  and played one pilot on two devices.
- A mission becoming impossible in play, a mission that needs an engine or jump
  drive upgrade, and a complete Ground truth. Their text was compared in the
  3,276 situations.
- A finished touchdown followed by closing the tab.
- Larger text beyond a 200% root font size. The briefing and saved flights grew
  and still scrolled to every button. Most other panels
  set their type in pixels, as on `891ea1cc`, so they kept their size.
- Flying and controls, which the other reviewer covers, and the complete test
  suites.

## Sandbox and files

`bx_5uvwq2w8` is stopped. No source was changed and nothing was committed. The
probe scripts were removed after the review. [Commit `fd5cdf36`](https://github.com/BrendanH18/thegreatunknown/tree/fd5cdf36efda7d699c03a3e37301de03a9f612a1/tasks/ops/multi-model/S2/probes)
keeps them, with `bx.sh`, `run.sh` and `push.sh` to run them.
