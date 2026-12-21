# Flight sound, missions and refits

The flight UI task covers the in-game sound controls, Settings, Return
missions and the station fitting bay. It started at `e5f96ded`. The game
changes and tests are in `9ca82703`.

* Choose **Fly silent**. On desktop, open the speaker beside Pause with
  Enter. Escape closes the choices and returns focus to flight. Mute and
  zero volume also leave the speaker accessible.
* In [Settings](preferences.png), move Volume above zero and select
  **Enable sound**. Music and instruments resume with the flight.
  The M7 pilot test uses the speech subtitle switch. Its hint explains
  when it applies. Presets and subtitle preferences keep their saved values.
* After a [Meridian refit](../../../public/home-station.jpg), choose
  **Save in Flights**, then **Save flight**. Closing the menu without
  saving leaves the ship berthed.
* Search Returns for Earth after naming it Blue Lantern. The
  [mission](../../../public/home-mission.jpg) shows both names. Search by
  ID and travel to the selected body still work.

## Evidence

On Boat `bx_kxnhy99x`, formatting, lint, type checks, the build and the
third-party notices check passed. All 2,562 tests passed together with
PostgreSQL 16, the packaged Earth detail file and both flight sweeps.

Chromium restored a Moon walk and a refitted ship on a second device.
The pilot also jumped away from Sol, returned to Blue Lantern, filed a
reading and reloaded the report. Chromium, Chrome and WebKit preserved
graphics and subtitle choices on a compact display.

On `bx_dtj8c3s3`, Chromium and WebKit checked the 44 px speaker target,
keyboard disclosure, held thrust, sound after an interruption and silent
volume changes. A real Web Audio analyser measured nonzero output after
enabling sound in Settings and returning to flight. Three browser-specific
input and sound cases run only in Chromium.

All 28 mission and station panel checks passed. Four audio checks
covered flight replacement and isolation from device tests.
Claude Opus 5.5 High approved the game changes in
[FL-UI-R1](../../../reviews/LOG.md#2026-12-21--flight-sound-missions-and-refits).
After clarifying the zero-volume hint, both browsers repeated the
Settings consent and interruption journey successfully.

The [approach](../../../docs/evidence/launch/docking.jpg),
[Moon walk](../../../public/home-field.jpg), station and mission images
were captured in the built game at 1280 × 800 on High. The gallery checks
used Boat `bx_kxnhy99x` and `bx_yngecuny`. The three public images decoded
at both desktop and phone widths. Six Chromium and WebKit launch and
notice checks passed.

Phone and tablet views use browser emulation and software WebGL2.
Native Apple devices and live player accounts were outside this pass.
