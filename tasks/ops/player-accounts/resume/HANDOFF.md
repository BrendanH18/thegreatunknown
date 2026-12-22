# Continue a flight and recover an interruption

## What a pilot sees

**Continue playing** and ordinary `/play` return to the most recent device
save. A single undated save can resume too. The pilot chooses between
flights when the order is unclear, a different cloud head is available or
there is an autosave. A cloud transfer that would replace a device save
needs a second confirmation. An unreadable flight stays available for
export from Flights.

- [Desktop recovery choices](recovery.png)
- [Phone recovery choices](phone-recovery.png)
- [Phone notice when an earlier autosave is protected](phone-paused.png)
- [Phone manual saves](phone-saves.png)
- [Phone replacement confirmation](phone-replace.png)
- [Phone cloud transfer](phone-cloud.png)
- [Saved flight after an impact on desktop](after-impact-desktop.png)
- [Saved flight after an impact on a phone](after-impact-phone.png)

## Storage and interruption

The flight archive and cloud payload still use the v3–v7 formats. The
device stores a date alongside each mode, tied to the digest in the
same transaction. An older cloud entry can show its server date alone.
New entries can also show a location and survey count. These are display
hints. Loading still validates the complete flight.

Each pilot, including the guest, has one recovery slot shared across
modes on that device. A safe checkpoint can replace a previous checkpoint.
It never enters the upload queue or replaces a manual save. A successful
manual save clears only a matching recovery ID for that mode. A different
tab's newer checkpoint survives that save. Shared locations, briefings
and device tests bypass ordinary resume. If a mode, briefing or shared link
skips the recovery choice, an existing checkpoint pauses autosaving until
the pilot makes a manual save. The next safe checkpoint can then replace it.

## Boat checks

- The full unit run passed 2,560 tests with three skipped on `7858c045`
  after updating the station test fixture and rebasing onto `706e0605`.
  Release archives cover a survey, a landing, a walk, a berth and mission
  history.
- A 50-case Chromium pass included the real landing, walking, docking,
  mission and two-device conflict paths. Browser checks inspected the
  recovery and manual records, exercised a lost graphics context and
  tested both deliberate and accidental navigation.
- The desktop binary-system round trip checked fuel and the destination
  in both jump checkpoints, resumed the manual flight and returned to Sol.
- On `75913c40`, all 24 Chromium and 22 applicable Chrome checks passed.
  The separate shared-link and options run passed all seven cases.
  WebKit passed 21 cases, including guest recovery and account conflicts.
  Chrome and WebKit each skipped two Chromium-only account fixtures.
- A disposable Chromium profile recovered a Sandbox flight after graphics
  loss. With a damaged checkpoint the manual flight still loaded. With a
  damaged manual save Flights still offered an export.
- Explicit launch protection and the Sol retry passed on Chromium,
  WebKit and Chrome. The launch, account and recovery runs passed 24,
  17 and 9 cases respectively, with different selections per browser.
- On `7858c045` after integrating the station controls, a fresh Chrome
  profile started Sandbox at 390 × 844, selected the Moon and opened a
  second tab. Chrome delivered trusted hide and freeze events. The other
  tab read a Moon checkpoint before the first tab closed, with no manual
  save or unload event. **Recover Sandbox** restored the Moon target on
  a new page. This check used Chrome's lifecycle controls on Boat.
- The 28-case Chromium run on the same revision passed, including a
  save from the station refit, a phone restore and departure, a surface
  walk and a second-device restore while outside the ship.
- On `5d0a2c66` the full unit suite again passed 2,560 tests with three
  skipped. All 19 Chromium, 17 applicable Chrome and 17 applicable
  WebKit checks for launch, recovery and sync passed. One WebKit process
  crashed while creating its context. The isolated case and the whole
  WebKit selection passed on fresh runs.
- The production build, lint, format check, eight HTTP tests, local HTTPS
  check and delivery checks in Chromium, Chrome, WebKit, Firefox and Edge
  passed. Account tests use isolated identities and storage. Captures
  come from Chromium on Boat.
- Before the fixes, Chromium reproduced a guest date changing on import,
  a skipped undated save, no warning in a shared flight, an orphaned
  recovery copy after an aborted write and a delayed write replacing a
  newer copy from another tab. All 32 Chromium checks passed after the
  fixes. The updated flight controls then landed on main.
- On `060f9dec` the combined controls and recovery checks passed 50 unit
  tests, 14 Chromium cases and seven Chrome cases. **Try again** started
  over at Jupiter after both a manual load and a recovery. **Load save**
  showed the chosen Earth orbit after an impact on Mars.
- On `549f4915` all 267 unit test files passed with 2,581 tests passing
  and three skipped. Type checks, production build, lint and formatting
  passed. All six targeted Chromium and eight WebKit checks passed.
  An untouched shared Moon approach kept its original address while
  the landing assistant held position. Leaving the hover or changing
  the flight arms the warning.

## Limits

Recovery needs writable browser storage. A mode, briefing or shared link also
pauses autosaving if the storage check takes more than three seconds.
The storage notice can therefore appear on a slow device even when
storage is enabled. A successful manual save re-enables autosaves.
A browser can kill a tab before
the last write completes, suppress a navigation prompt or clear site data.
Some states, including an active burn, impact or unstable touchdown, cannot
be saved. The previous safe checkpoint remains available in those cases.
Use **Save flight** to keep a specific flight and export a backup before
clearing browser data. Native mobile operating system tab reclamation
remains unverified.
