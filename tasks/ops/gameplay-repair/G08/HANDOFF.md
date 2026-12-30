# G08 · Keep the current device flight

When a device flight and an interruption compete for the same mode,
**Continue** now opens a [confirmation](evidence/chromium-keep-current.png).
**Keep current flight** archives the interruption. **Continue without
archiving** leaves the choice open and warns that the interruption slot
remains occupied. Cancel and Escape return to the list. Choosing a
different mode leaves the interruption alone.

The game verifies the selected flight and opens its view before archiving.
One IndexedDB transaction checks the pilot, device bytes and revision
counter, recovery ID, date and mode, and existing preservation keys. It
stores the interrupted flight and any distinct launch pose as exportable
files before removing the interruption. It leaves the previous save and
cloud queue alone. The next exit competes for an empty key so it cannot
replace another tab's copy. A failed write rolls back the transaction.

## Evidence

Boat `bx_y8g9sp8z` ran the changes over `28e6e9c2`. The local parent
`3721129a` adds the task brief and agent instructions.

* The five archive, history and flight resume suites passed 84 unit tests.
  These include changes to the selected device bytes or counter, a
  conflicting preservation key, signed zero, a separate launch pose and a
  second tab resolving a conflict before the chooser reopens.
* The focused Chromium and Linux WebKit pass covered 28 browser cases.
  Two account cases run in Chromium only. The guest check used a Moon
  target and a Mars interruption, verified the downloaded Mars file, then
  interrupted a Sun target in that same session. Two reloads returned to
  Sun. The previous save survived. See the [390 × 844 confirmation](evidence/webkit-keep-current-phone.png)
  and [export screen](evidence/webkit-archived-interruption.png).
* A second tab wrote during export preparation. The game offered the new
  interruption. An injected transaction abort and an unplayable device
  orbit both left recovery available. The simulated offline account kept
  its pending upload, guest data, previous save and separate Sandbox slot.
* After the final reservation recheck, `pnpm run build`, changed-file
  ESLint and Prettier passed. Vite warned about large chunks. All seven
  applicable new browser cases passed again on this build. The ten
  changed source and test files matched Boat's Git object hashes.

To replay the four new journeys on a built checkout, run

```sh
pnpm exec playwright test tests/e2e/browser-transfer.spec.ts \
  --project=chromium --project=webkit --workers=2 \
  --grep 'keeping the current|unplayable device|later interruption|offline pilot can archive'
```

## Integration and limits

Keep G07's sign-in and slow-check changes alongside the recovery choice
in `continueFlight.ts` and `chooseFlight.ts`. The journey hook runs only
for a confirmed device choice. No archive version, cloud API or stored key
changed. Preserved files stay on this device. They use the existing
structure checks without fetching terrain or catalogue data. Import still
verifies the world and physical start. No live Clerk session, native
Apple device or hosted deployment was used.
