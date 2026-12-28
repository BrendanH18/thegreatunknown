# G55 · Refresh after a choice in Flights

## Reproduced before editing game code

On `f4ce47a7` in Boat `bx_ks5bhrba`, Chromium used separate clean guest
profiles, the production bundle and normal IndexedDB. The tests lowered
graphics detail and made the saves through real flight controls.

* Save The Great Unknown at seed 42. Save a newer Sandbox targeting the
  Moon. Check the device dates. In **Flights → New & saved flights**,
  load The Great Unknown and confirm **Load flight**. The target changed
  to World 1. An immediate refresh opened the Moon instead.
* Save The Great Unknown at seed 7, then the Sandbox above. In **New
  flight**, start The Great Unknown at seed 42. Refresh before touching
  a control. The Moon opened instead of a choice about the occupied slot.
  The empty-slot control already worked because it saved on adoption.

## What changed

After a successful menu switch, remember the chosen mode and seed on
this history entry. Only a verified Load can add a device write ID.
New flight retires any previous ID, even for the same seed. The existing
startup checks decide whether that exact save can still open. The
existing writer clears the request on a verified save. No overwrite
permission, pilot data, exit action or restart confirmation is recorded.

The lead approved two small scope extensions.

* The history parser and encoder used in `src/main.ts` support custom Earth
  and Sandbox seeds. Public launch and account links still accept a
  galaxy only for The Great Unknown. The extra seeds are local to the
  history entry and do not travel through a sign-in redirect.
* Both browsers still asked again after loading the active Earth slot
  at seed 73. Its healthy menu assessment discarded the observed write
  ID. A focused archive test reproduced this independently. Pass the ID
  through the verified assessment to the selected header only. A second
  assessment without an ID cannot inherit one from the cached proof.
  No new storage reads, schema changes or writes are needed.

## Boundaries

Ordinary entry still selects the latest unambiguous save. A missing or
changed ID, a different pilot, a competing interruption, a future date
or a sync warning can still require a choice. If history is unavailable,
the browser cannot retain this preference. Rewind, retry, practice
landing and active shared URLs keep their existing behaviour. A request
carries no orbit or coordinates. Only a real save restores a ship's pose.

## Verification

Applied the lead's source and test delta from `9d04003c` before bundling.
All seven final source and test Git object IDs matched the isolated
checkout. The Vite bundle completed with the usual large-chunk warning.
TypeScript, scoped ESLint and Prettier passed. All 118 Vitest cases in
eight files passed, covering launch and account links, resume, checkpoints,
archive lifecycle, verification, revisions and station journeys. An
intermediate station test caught a direct window access in a simulation
without a browser. The final guard handles that environment.

Playwright passed 11 Chromium and 10 Linux WebKit cases. The new tests
in `tests/e2e/menu-refresh.spec.ts` passed in both engines. They cover
review of seed 42 over seed 7, two refreshes of an older save followed
by an ordinary new entry, and an active-slot Load at Earth seed 73.
Starting again at seed 73 required another choice. The first target
change saved Mars, kept the old digest in backup and retired the request.

Both engines also passed the stale-tab, interrupted first edit, Earth
restart, exit seed, shared hover, account transfer and expired sign-in
checks, including Switch to guest. The isolated new-phone cloud test
runs only in Chromium and passed there. These were software-rendered
browsers with local account fixtures. No live sign-in or Apple hardware
was tested. Retrieved the logs and failure screenshots, deleted the
sandbox and confirmed a 404 on lookup.
