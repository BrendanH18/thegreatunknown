# Mission briefs and live guidance

The paused board uses `missionOffers` and the shared plan for each job.
It indexes resolved destinations, local names and discoveries by body ID.
Target shows the current alias. Autopilot lists the original local name.
A route carries the exact body and system IDs and leaves flight and jump
confirmation to the pilot. Reports appear newest first.

The report uses saved evidence for scan geometry, sample heights, port
calls, equipment and elapsed simulation time. Second camp keeps the
reference selected at acceptance, even after closer field notes arrive.
Live hints read the active steps, current instruments, at most four local
sites and one indexed camp. Neither function retains flight state, runs
a timer or owns resources.

## Boat checks

Tested on `bx_7b6mg7x4` from `162a7c52` with the shared angular helpers
from `9f060411`, scanner and progression changes from `4c190907` and
tracker from `211347e2`. The brief requires the updated angle signatures
and three-argument `scanRange` at integration.

- `pnpm exec vitest run src/game` passed 291 tests across 24 files,
  including all 12 brief cases. The long-history case took 273 ms in
  this run, including fixture creation and two board builds. With 65,536
  discoveries and 1,023 filed returns it kept 64,512 eligible destinations.
  At 1,024 reports it kept every report and offered no more work.
- A separate Boat-only check exercised the scanner, tracker and board
  together on scripted Earth-orbit telemetry. First light and Two bearings
  filed for 5 merit total. The readings were 45° apart, with the Sun
  10.4° above and 34.6° below the horizon. A later rename updated both
  reports. Repeat scans left data and resources unchanged.
- Type checking, scoped ESLint with zero warnings and Prettier passed.

## Integration limits

The host supplies a verified ledger and current return index. Unresolved
remote routes stay absent until the index arrives. The board warns about
Earth's stock ascent fuel limit when the host offers a ground mission.
Travel hints do not guarantee that a transfer or ascent is affordable.
These checks cover plain text and state, with the panel, HUD layout and
end-to-end browser journey left to the office and integration checks.
