# F4 · Saves after this burn

The HUD and Saved flights name the next checkpoint in off-white. The station header carries the line when docking hides the footer. Autopilot advice shares the ordinary menu row. Help says reloading **can lose progress** because new flights may lack a save and interruptions can offer a choice.

## Refusals

- Manual firing or Autopilot burn in open space → “Saves after this burn”. Manual alignment and countdown save disarmed. Over-budget drafts are omitted.
- Autopilot steering, local contact, terrain and atmosphere → “Saves after landing” or “Saves in open space”. This covers Rate launches, automatic climbs after descent and gas giants.
- Station controls with a station → “Saves when docked”. Ended flights suppress the ordinary line.
- Broken visit log, missing support, invalid plans (count, times, components or zero burn), unexplained pilot hold, missing station and unknown refusals stay amber. So do snapshot failures until a verified retry. Pilot, storage, conflict and reward warnings retain priority.

Outside the card, one line in `src/flight/journeyPanels.ts` passes the reader. Updated matching M6 and shared-link assertions. No physics, cloud or save format changes.

## Evidence

Two Chromium assertions failed first with “Autosave paused” and “Land to autosave”. Type checks, changed-file lint, formatting, bundle and 373 unit tests passed. Chromium and WebKit passed 124 browser cases including Moon departure. After interruption at 52 Chromium passes, the remaining seven passed separately.

Mid-burn and mid-dock reloads restored orbit. Reloading an untouched Moon link restarted the hover. Interrupted descent returned to Earth and interrupted climb to the landing. IndexedDB confirmed lower fuel and rewards after burnout, landing, subsequent free flight and Earth berth after capture. Both engines passed extra probes for descent reload, closing station controls and snapshot failure through retry.

Inspected 1440×900, 390×844 and 844×390. No native Apple, live cloud or other M6 browser suites.

## Proposed wording

- README — “The save line tells you when autosave can resume. Reloading sooner can lose progress. If you see **Reload loses rewards**, wait for it and **Rewards unsaved** to clear before leaving.”
- INTERFACES — “`Session.saveWhen()` names a known checkpoint delay. With no earned reward at risk, show this in the ordinary colour. Unknown delays stay amber.”
- PROGRESS — “Flight instruments and Saved flights now explain ordinary autosave delays. Unverified rewards still show an amber warning.”
