# M01 · Returning pilot

Claude Opus 5.6 High, 30 December 2026, `891ea1cc` production build on Boat
`bx_h64xync7`. Fresh guest profiles, Low preset, software graphics.
Every confirmed finding was reproduced through the real controls.

## Confirmed

### 1. Switching flights discards unsaved rewards without saying so (broken)

1. Start Exploration · Earth. Open Autopilot, choose **Change altitude**,
   600 km, **Engage**.
2. While it is aligning, **Scan** Earth and **Collect** the dust. The HUD
   says “Unsaved · Earth orbital dust · +2 resources”.
3. **Flights → New & saved flights → New flight → Sandbox → Start flight**.
4. Load Exploration · Earth again.

**Expected:** the confirmation says the survey and dust will be lost, or
the rewards are kept.
**Happened:** the [confirmation](switch-review.png) says only “You’ll leave
Exploration · Earth. These flights save separately.” The Earth slot stays at
the revision from before the scan. On return there are 0 worlds surveyed,
0 data and 0 resources, and the game asks for the scan again.
**How often:** 3 of 3 full runs (Chromium 2, Firefox 1).

The menu behind the dialog does say “Rewards unsaved · Wait for autosave
before reloading” and “Return to flight and wait for Autopilot to finish this
manoeuvre”. It mentions reloading, not switching, and the dialog dims it.
A pilot who cancels and waits should keep the rewards.

The same wording appears for **Load** while climbing away from the Moon with
“Autosave waiting for safe flight” (1 of 1, stopped at the confirmation).

**Source:** [`leaveWarning`](../../../../src/ui/flightMenu.ts#L602) never looks
at the save state. The switch [waits for the writer](../../../../src/flight/journeyPanels.ts#L405),
but the writer [returns without saving](../../../../src/flight/flightProgress.ts#L227)
when no checkpoint is possible, and the switch goes ahead. Autopilot blocks
the checkpoint in [`check`](../../../../src/flight/journeyRecord.ts#L90).

### 2. Reloading under Autopilot turns it off and nothing says so (misleading)

1. Start Exploration · Earth. Autopilot → **Fly to… → Moon → Engage**.
2. While the box says “Coasting”, reload the page.

**Expected:** a message that Autopilot is off and must be engaged again.
**Happened:** the only message is “Flight recovered”. The Autopilot box is
gone, warp is 1× and the objective is [“Target Earth”](autopilot-reload.png),
although the Moon is still the target. The words “Autopilot off” are nowhere
on screen, and Flights says only “Autosaved on this device”. The planned
departure and the capture burn will not happen.
**How often:** 5 of 5. Four reloads were in the wait before departure
(Chromium 2, Firefox 1, WebKit 1). One was in the coast to the Moon with
5,919 kg left (Chromium), where the ship was already on its way.

The orbit, fuel and target were restored correctly. Turning Autopilot off on
load looks intended. The gap is telling the pilot.

**Source:** the warning exists only [in Flights, while Autopilot is still
engaged](../../../../src/flight/flightProgress.ts#L545). The
[resume messages](../../../../src/flight/journeyPanels.ts#L784) do not mention
it, and the save does not record that Autopilot was flying.

### 3. An imported old flight is dated today and takes over Continue playing (misleading)

1. Fly Sandbox and let it autosave.
2. Flights → **Import & restore → Import file**, choose an older Earth export,
   confirm. The review says “Save date unavailable” and “Your active flight
   will continue until you load the save.”
3. Return to Sandbox without loading Earth. Leave for the homepage and choose
   **Continue playing**.

**Expected:** Sandbox, the flight being played. The import keeps an unknown
date or is labelled as imported.
**Happened:** the Earth row says [“Saved today at 00:49”](imported-date.png)
and Continue playing opens Exploration · Earth. Nothing was lost.
**How often:** 4 of 4 (Chromium 3, Firefox 1).

This also affects the game’s own recovery route. A preserved copy listed as
saved at 00:50 was exported and imported as instructed. The review called its
date unavailable and the slot then said 00:51 (1 of 1).

**Source:** [`replace`](../../../../src/game/archive.ts#L1239) stamps a file
import with the current time. The comment shows this is deliberate, but
AGENTS.md asks for “the real save date when known”.
[`recentFlights`](../../../../src/flight/continueFlight.ts#L54) then treats the
stamp as the last time played. Exports carry no date.

### 4. An older tab silently undoes settings changed in a newer one (rough)

1. Open Earth in one tab and Sandbox in a second.
2. In the second, turn on **Colour-safe palette** and reduced motion. Close it.
3. In the first, turn off subtitles.

**Expected:** all three choices are kept.
**Happened:** the stored palette is back to standard. In the second run
reduced motion was also back to off. No message.
**How often:** 2 of 2 (Chromium). Reduced motion was changed in one run.

**Source:** the [settings action](../../../../src/flight/actions.ts#L403) writes
the tab’s whole in-memory copy through
[`writeSettings`](../../../../src/core/settings.ts#L116). Key bindings are in
the same object, so they should be affected too. I did not test them.

## Suspected

- An armed burn is also disarmed by a reload, with the notice only in Flights
  beforehand. I read this in `saveNotice` and did not reproduce it.

## Preferences

- Starting over twice moves an earned campaign to Preserved copies. The second
  confirmation says “The new backup replaces your previous local save” and
  nothing says where it went. It was there and exportable (1 of 1). Naming
  Preserved copies would reassure the pilot.
- Time at a berth is not saved on its own. After more than 20 seconds docked at
  Shepherd the saved clock had not moved. Nothing of value was lost.

## Covered with no problem found

One run each in Chromium unless noted.

- **Resume:** docked at Shepherd (mission, fittings and fuel), on foot on the
  Moon (3 m walked, same position), just after a jump to Lalande 21185 (fuel
  and cooldown), The Great Unknown after a survey, and two planned burns. The
  burns kept their times and warp still stopped before the first.
- **Progress:** a renamed discovery and an accepted mission each survived a
  reload straight after the change.
- **Older saves:** version 3, 4, 5 and 6 files imported, loaded and matched on
  location, fuel, survey, samples, upgrades, berth and seed.
- **Switching:** three loads across Earth, The Great Unknown (seed 4242) and
  Sandbox (seed 77) left all three saves byte-identical. The probe planned six
  and reached its time limit.
- **Storage full:** the game warned, then saved the survey once space returned.
  The failure was simulated by making IndexedDB writes throw.
- **Back button:** returning to an older flight page in Firefox and Chromium
  resumed the current save.

## Not covered

- Accounts and cloud saves (M09), touch layouts, and native Safari.
- Very large journals near the 65,536 limit, and saves aged by days or weeks.
- Upgrades bought and then reloaded, damaged saves and blocked storage.
- What happens to the ship at the Moon after finding 2. I did not fly it out.
