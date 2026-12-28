# G34 · Transferring a flight after a clock correction

On `6bbb2171` in Chromium, I saved a guest Sandbox flight targeting the
Moon with the clock two days ahead. After correcting the clock, I resumed,
selected Mars and dispatched pagehide as the writer checked its parent.
IndexedDB held the Moon slot and a Mars interruption. Transferring at
signup put Moon first in cloud history. With the fix the order is Mars,
then Moon. **Continue playing** opens Mars and the guest saves are intact.

The transfer now uses the parent revision or the exact pending write
recognised by resume. It checks the guest slot's original digest, date
and revision against the interruption again when reopening a file.
A different writer at the same next revision leaves that mode for
recovery in the game. Other modes can still transfer. Guest originals,
legacy date ordering, backup priority and cloud history limits are unchanged.

The upload order across modes already uses the incoming flight's date.
Fixing the choice within a mode also fixes which date it compares. The
test with a pending write shows Meridian in the replacement preview,
keeps the Moon walk and landing behind it and uploads Earth last.

## Verification

Boat `bx_bhv8apcf` ran the production bundle with a simulated pilot, the
save API and isolated storage. No live account or native device was used.
The new tests in `tests/e2e/browser-transfer.spec.ts` cover the target
change through **Continue playing**, the pending write, a competing
writer, changes to either guest copy during review and an older legacy
interruption. They also check a new interruption arriving after review
opened, before any upload.

All 37 Chromium browser transfer tests passed before the final change
to reread the interruption after verification. An early Linux WebKit
run crashed in MiniBrowser creating the next page. The isolated rerun
passed. All 109 tests passed across archive transfer, archive lifecycle,
flight resume, flight checkpoints and cloud player. TypeScript, scoped
ESLint and Prettier passed. Vite warned about large chunks.

The final bundle passed 11 focused cases in each of Chromium and Linux
WebKit with one worker. These included all five new cases, duplicate
recovery, all modes, cloud edits, lost receipts, dated backups and
retries after newer play. The three tested source and test files matched
the checkout by Git object ID. I deleted the Boat and confirmed a 404.

## Limits

A legacy interruption without a parent still depends on its recorded
date. A previous transfer already in cloud history is never reordered
automatically. Guest reads, account storage and the cloud remain separate.
A change after an upload starts can require a retry. The API still checks
the expected cloud head and the reviewed history for earlier versions.
