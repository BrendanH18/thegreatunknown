# Transfer browser flights

The signed-in welcome briefing, account page, account settings and in-flight
**Account & saves** panel all offer **Transfer browser flights**. It replaces
the per-mode guest copy button. The transfer leaves the guest archive and
the selected pilot alone. On the account page, **Done** returns to the
choices and **Continue to flight** selects the verified pilot.

## What moves

The game checks the three guest mode slots, the previous flight saved
for each mode and the separate recovery checkpoint. Each source must pass the existing
v3–v7 checks against its own seeded world. The account page loads only the
archive and universe code needed to verify the flights. The flight scene,
renderer and Rapier stay unloaded.

After integration the transfer starts with the newest flight in each
mode, with recovery winning a tie. The newest mode transfers last.
Undated backups follow the dated flights. The earlier-version endpoint
inserts older flights behind the current one without changing the head.
If the cloud already has newer progress, adding an older guest version
leaves that progress intact. A backup beyond the three retained versions
stays in the browser. The confirmation identifies the mode, incoming
flight and affected account progress. It warns if the entire history
would be displaced.

The account slot and cloud receipt retain the incoming date when known.
The server records the upload time separately so a delayed retry does
not change which mode resumes. The previous device copy remains available through
the import undo path. At signup a successful import promotes **Continue
playing** ahead of the optional tutorial.

The transfer rechecks the displayed Clerk session, original selection,
guest source, device revision and cloud parent. An interrupted flight,
pending account upload, missing parent or conflict stops that mode.
The game sends verified uploads to the authenticated API one at a time.
It counts each flight when the receipt arrives. An interrupted transfer
can leave confirmed uploads in history. A retry checks the cloud digests
before finishing the device import or uploading remaining flights.
Transfer requires a connection. Ordinary signed-in play syncs automatically.

The account slot store keeps up to three normalized digests for the last
completed transfer per mode under `['browser-transfer', 1, mode]`. This
avoids another upload after later progress rotates an older guest version
out of history. Clearing site data also clears this record. It contains
no flight contents or credentials.

## Builder verification

Based on `678e2be5` in Boat fork `bx_krc4gahh`. The tested source and test
tree before this handoff was `a966aaada0a944f534d0e03f80bdc4d61bd48071`.
The production build, TypeScript, targeted ESLint and Prettier passed.
All 24 transfer tests passed in Chromium, Chrome and WebKit with synthetic
Clerk sessions, the real save API and isolated test storage. No real
accounts or deployment were used.

```sh
pnpm install --frozen-lockfile
pnpm run build
TGU_CLOUD_EVIDENCE=/tmp/transfer-evidence pnpm exec playwright test tests/e2e/browser-transfer.spec.ts --project=chromium --project=chrome --project=webkit
```

The focused suite checks a five-flight transfer, original v3–v7 bytes,
guest retention, dates, duplicate recovery, earlier imports, rotated
history, unsupported and forged records, stale device and cloud changes,
pilot selection, expired sessions, cancelled review, interrupted upload,
lost acknowledgement and retry. The existing landscape briefing check
also passed in all three browsers at 844 × 390.

Captures and run logs are in the implementing checkout's ignored
`artifacts/ops/autosave/transfer-evidence/` directory. The test writes
each browser's welcome and transfer result at 390 × 844, account and
settings at 1100 × 850, and replacement review and game panel at
1280 × 720. These are Boat desktop browsers with resized viewports.
See the [integration report](../HANDOFF.md) for the final autosave,
signup, settings and PostgreSQL checks. The browser evidence uses
emulated viewports. Native devices remain outside these checks.
