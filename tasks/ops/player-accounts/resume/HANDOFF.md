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
- [Phone manual saves](phone-saves.png)
- [Phone replacement confirmation](phone-replace.png)
- [Phone cloud transfer](phone-cloud.png)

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
tab's newer checkpoint survives. Shared locations, briefings and device
tests bypass ordinary resume.

## Boat checks

- The full unit run passed 2,558 tests with three skipped. Release
  archives cover a survey, a landing, a walk, a berth and mission history.
- A 50-case Chromium pass included the real landing, walking, docking,
  mission and two-device conflict paths. Browser checks inspected the
  recovery and manual records, exercised a lost graphics context and
  tested both deliberate and accidental navigation.
- WebKit passed the guest recovery and account conflict journeys. The
  desktop binary-system round trip checked fuel and the destination in both
  jump checkpoints, resumed the manual flight and returned to Sol.
- The 8 HTTP checks passed. Account tests use isolated test identities
  and storage. Captures come from Chromium on Boat.

## Limits

Recovery needs writable browser storage. A browser can kill a tab before
the last write completes, suppress a navigation prompt or clear site data.
Some states, including an active burn, impact or unstable touchdown, cannot
be saved. The previous safe checkpoint remains available in those cases.
Use **Save flight** to keep a specific flight and export a backup before
clearing browser data. Native mobile tab reclamation was not simulated
by the operating system.
