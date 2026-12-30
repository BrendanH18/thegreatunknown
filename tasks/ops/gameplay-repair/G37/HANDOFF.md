# G37 · Identifying a flight before restoring it

Earlier cloud saves now show their positions when there are two choices.
The confirmation repeats the selected position and names the device save
it would replace. Both the list and the confirmation use the original
save time, with seconds when another choice shares the minute. A synced
cloud head and its device copy count as one choice. When previews still
match, the pilot sees the same caution as on the launch screen.

Previous local saves and saved retries use the same comparison. The
retry shortcut in Saved flights also describes both times to assistive
technology. A retry's small index has no seed. Its confirmation uses the
seed from the selected file, just as for a previous local save. Only
valid seeds for The Great Unknown appear. Unknown dates stay unknown.
No extra file reads, cloud downloads, storage changes or changes to
selection and restore rules were needed.

## Browser evidence

* At 390 × 844 the pilot scanned a world and collected a sample in seed
  42, then started again in seed 7. The [history](chromium-distant-history.png)
  shows the same place and survey count at seconds 03, 23 and 43.
  The [cloud confirmation](webkit-distant-cloud.png) identifies the
  second earlier save. The [local backup](chromium-distant-backup.png)
  is the one at second 23. Cancelling both reviews kept the device slot,
  backup and cloud head unchanged without downloading a cloud archive.
* One more sample moved the current save into the next minute. This
  check caught a confirmation counting the synced head twice. The
  [revised comparison](chromium-distant-next-minute.png) keeps seconds
  for the two earlier versions and shows the current flight to the minute,
  matching the device card.
* At 844 × 390 the [retry review](chromium-landscape-compare-retry.png)
  compares a Moon walk with an Earth orbit saved 20 seconds later.
  The same retry had minute precision while the device slot was empty.
* At 1280 × 720 the [Earth saves](webkit-matching-cloud.png) have the
  same second and different targets. The pilot cancelled, encountered
  a failed download, then restored the Moon target. Mars remained in the
  backup. Escape kept the active ship paused during the delayed download.

## Verification

Boat `bx_sr7h8ckc` ran the source and tests from `563700e0` plus G37.
The production build, TypeScript, changed-file ESLint and Prettier passed.
Vite warned about large chunks. All 38 unit tests in `flightResume.test.ts`
and `player.test.ts` passed. All 82 browser cases passed on the final
build across Chromium and Linux WebKit. These cover `flight-cloud`,
`flight-menu-backup`, `flight-sync`, `save-safety` and the slow check
and distant conflict journeys in `flight-resume`. The three changed
code and test files matched Boat's Git object hashes. The sandbox was
deleted after verification.

The captures used software WebGL2. Account tests used simulated sign-in
and local API storage. No live account, public deployment or native
Apple device was used.

To repeat the captured journeys after building, run

```sh
FLIGHT_MENU_CAPTURE=/tmp/g37 pnpm exec playwright test tests/e2e/flight-menu-backup.spec.ts \
  --project=chromium --project=webkit --workers=2 \
  --grep 'an empty slot|Account keeps|cloud history and'
```
