# G77 · Keep a chosen flight through jump and service

## Reproduction

On the production bundle from `75ef28dd`, Chromium failed three guest
journeys. A second tab selected the Moon and received a simulated
`pagehide` before it could finish its first save. The test kept that
interruption in IndexedDB, then delayed archive verification in the
first tab only after the new flight canvas replaced the old one.

* Continue the older Earth flight from the released v3 fixture. Jump
  with its level-one drive. After the tank dropped to 17,500 kg, reload
  opened the newer Sandbox interruption targeting the Moon.
* Spend fuel in Sandbox, then leave a newer Earth interruption. From
  a shared Moon preview, use **Flights → Load Sandbox** and confirm
  **Service → Refuel**. The tank reached 18,000 kg. Reload opened Earth
  targeting the Moon instead of the saved Sandbox targeting Earth.
* Start over in an occupied Sandbox slot with a newer Earth interruption.
  Jump with the level-three drive. At 17,833 kg, reload opened a flight
  without asking about the occupied Sandbox slot.

## Change

Jump and Sandbox service exchange views of the same flight. Keep the
existing history choice through both. Service here means the Sandbox
menu operation. Exploration station service does not use this exchange.
New, Load and recovery retain their existing selection rules. A verified
device Load can retain its exact write ID. Starting over carries no
replacement permission through reload.

The active writer still retires the choice after a verified save. A
reserved interruption prevents a second recovery copy. In that case
refresh can return to the selected flight's last verified state or
ask again. The unsaved jump or refuel can be lost. No save format,
archive ownership, URL or cloud behaviour changed.

## Verification

Boat `bx_hpdrhahw` used the source, test, tool and public file delta
from `9d04003c` to the assignment base. Both changed TypeScript files
matched the isolated checkout by Git object ID. TypeScript, scoped ESLint
and Prettier passed. Vite bundled with the existing large-chunk warning.
All 135 Vitest cases passed in flight resume, flight checkpoints, flight
starts, archive lifecycle, journey service and Sandbox.

On `f2f22a12`, the three regressions passed in Chromium at 1120 × 750
and Linux WebKit with touch at 390 × 844. Continue Earth reopened First
Light. Targeting Mars then saved Earth and cleared both history fields
without retiring the Sandbox interruption. Load Sandbox returned to
its earlier fuel balance and Earth target. Start over focused **Continue
Sandbox** without a write ID. Each check compared the active slot and
interruption with their pre-action IndexedDB summaries.

The combined Playwright pass finished with 15 passes and one browser
startup failure. WebKit exited with code 139 in `browser.newContext`
before the existing shared Sandbox jump and service test could run.
That case passed alone on the same bundle. The runs used software
graphics and local guest storage. They did not exercise native Apple
devices, account sync or physical tab termination. Deleted the Boat
and confirmed that a subsequent lookup returned 404.

To repeat the focused browser pass against a production bundle, run

```sh
pnpm exec playwright test --project=chromium --project=webkit \
  mode-start.spec.ts jump-readiness.spec.ts menu-refresh.spec.ts \
  -g 'survives refresh during|refresh during a jump after|a competing interruption|refresh during recovery|a paid jump survives|a jump from a shared'
```
