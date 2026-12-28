# G57 · Warn before ending the open flight

The in-flight transfer review names the affected slot above the confirmation
button and explains that the pilot must load a save to continue. The button
also exposes the warning as its accessible description. The warning follows
the checked slots, including **Select all slots**. It requires a plan that
adopts the running slot and a flight that has not already been displaced.
Signup, unrelated transfers and additions to earlier versions have no such
warning. The running scene supplies the mode independently of the save
selector in Account & saves.

The transfer engine, consent rules, history warnings, blocked states and
backup handling are unchanged. This change covers existing reviews only.
A batch with no device or cloud replacement still bypasses review.

## Evidence

The [390 × 844 batch](chromium-active-batch.png) shows both slots checked.
With Earth running and the account selector on Sandbox, unchecking Earth
removed the warning. Transferring only Sandbox kept Earth open. The
[1280 × 720 review](chromium-active-single.png) then warned before replacing
Earth. The pilot had to review and load the replacement. The outgoing
Mars-targeted save remained the backup.

On Boat `bx_gpje5dx5`, six focused browser-transfer cases passed in both
Chromium and Linux WebKit (12 passes). They covered the journey above,
signup selection, earlier backups, interrupted and queued account saves,
and duplicate guest recovery. The production bundle, typecheck, scoped
ESLint and Prettier passed. Vite warned about large chunks. Git object IDs
matched for all four source and test files. Both screenshots were inspected.

These checks used a local simulated account and isolated storage. The
narrow viewport used mouse input. No live accounts, physical phones,
native Apple hardware or screen readers were tested.
