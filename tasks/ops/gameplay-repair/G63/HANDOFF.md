# G63 · Review a transfer that ends an unsaved flight

## Later changes

The [updated warning](../lead/transfer-small.png) tells the pilot that
unsaved progress will be lost whenever a checked flight displaces the
current one. The [single flight](../lead/transfer-future.png) example
also shows a device clock a day ahead.

## Reproduction

RA46 F1 was reachable on `2bf0cd5a`. In Chromium, a simulated pilot with a
guest Earth save chose **Fly on my own** at signup and opened **Account**
before editing the flight. Both the device and cloud account slots were
empty. One click on [Transfer browser flights](chromium-before-sol.png)
uploaded the guest save without a review. After **Done**, [Review flights](chromium-displaced-sol.png)
had replaced **Return to flight**. The pilot had to load a save to continue.
A shared Moon orbit at seed 42 with guest Earth and Sandbox saves produced
the same result with two uploads.

## Behaviour

The transfer engine gives the dialog every actionable slot before the first
write. The dialog knows the running mode. A transfer that would take over
that mode now needs confirmation even when the destination is empty. Safe
additions at signup or for unrelated modes still go straight through.
No storage, sync, recovery or public interface changed.

* In the [desktop review](chromium-empty-earth.png), **Cancel** returned
  focus to the transfer button. The pilot returned to Earth with no write.
  Confirming on a second attempt uploaded the original guest file. Loading
  it showed the saved discovery **First Light**. The guest copy stayed
  intact and no backup was created in the empty account slot.
* In the [touch review](chromium-open-orbit.png), the pilot had selected
  Earth in Account & saves while flying Sandbox. Only Earth started checked.
  [Select all slots](chromium-end-orbit.png) showed the impact next to
  **Transfer and end flight** and exposed it as the button’s accessible
  description. Skipping Sandbox transferred only Earth and kept the shared
  orbit open. After another device supplied the same Sandbox file, the
  retry still prompted before adopting it locally. Escape kept the slot
  empty without another upload.

## Checks

Boat `bx_y2anrz4r` ran the production bundle with simulated sign-in and
isolated storage. The [regression tests](../../../../tests/e2e/browser-transfer.spec.ts)
use the game controls and inspect both the device archive and the local
save API. Set `TGU_CLOUD_EVIDENCE` to a capture directory for the new
reviews. The Chromium captures above use 1280 × 720 desktop and 390 × 844
emulated touch.

Two additional temporary probes passed in Chromium and Linux WebKit.

* Start The Great Unknown at seed 42 with all three guest slots and a
  different Earth save in the account. Only Sandbox starts selected.
  Checking the active slot kept the warning and both actions visible
  in [portrait](chromium-mixed-320.png) and [landscape](chromium-mixed-844.png).
  The slot list scrolls separately. Transferring only Sandbox preserved
  Earth and the original seed 42 flight on refresh.
* Fail the save API lookup while previewing a shared orbit. The pilot
  could return without an upload or an account save. On reconnect, adding
  only a missing earlier guest backup behind two existing cloud versions
  needed no confirmation and left the open orbit alone.

The production bundle, typecheck, scoped ESLint and Prettier passed.
Vite warned about large chunks. All 62 archive transfer, resume, player
and Clerk unit checks passed. The full browser transfer and transfer
identity suites passed 83 cases across Chromium and Linux WebKit. The
existing Chromium-only offline archive case was skipped on WebKit.
Chrome passed both new tests, the existing replacement review and the
unrelated duplicate transfer.
The two source files, regression test and captures matched the Boat files
by Git object ID. Boat confirmed sandbox deletion. No live accounts,
native Apple hardware, physical phones or screen readers were tested.
