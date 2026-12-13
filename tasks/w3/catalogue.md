TASK: Import and stream a verifiable 100 light-year HYG neighbourhood.
BRANCH: feat/w3/catalogue
WORKTREE: ~/tgu-worktrees/w3
RUN ON: tgu-run-w3 (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: src/universe/catalogue*, src/universe/catalogue/, public/catalogue/, tools/catalogue*, tasks/w3/catalogue/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — Star, Vec3 and J2000 positions. No new whole-stream export until the subsequent cell boundary review.
CONTEXT: M5 data production and W3-internal decoding only. Verify the current HYG data license, redistribution and attribution at source. Emit the transformed data plus license, changes and provenance separately from software. The lead integrates the credits and UI link before publication. No web requests to upstream in the game. Public data outside Socket coverage.
DEFINITION OF DONE:
  - Pin a stable HYG release plus SHA-256 of source. Import on Boat only. Use documented parsec, ICRS/equatorial to ecliptic conversion and the documented epoch. Real absolute magnitude, spectral type and position take priority. Keep documented uncertainties, source identifiers, missing spectra and duplicate-component rules. Do not invent precise measurements.
  - Dedicated data files under public/catalogue for lazy loading only. Include the complete filtered catalogue, HYG source credit, license file or permitted link, modification log, reproducible importer and conversion rules. Keep Sol unambiguous. Deterministic lookup by ID, signed 10 ly cell and normalized display name. Isolate adaptation under the upstream share-alike license.
  - Test Proxima, Alpha Centauri, Sirius and representative edge records against independent source positions, distance, cell assignment, spectral type and magnitude. Check byte-identical reproduction and malformed input, size and decoding time. No new packages. Provide lazy decoder for W3 and tests, no changes to the renderer or root.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/w3/catalogue/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
