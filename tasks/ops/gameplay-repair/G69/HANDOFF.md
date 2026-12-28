# G69 · Refresh after leaving a shared location

## Reproduction

On `ee8859c2`, Chromium saved a guest Earth flight, opened a Moon
orbit, the Sun Observatory, an unknown body or a Moon approach with
`utm_source=chat#pilot`, then loaded Earth via **Flights**. After
selecting Mars, IndexedDB held the new Earth target. Reload still opened
the original preview in all four cases. The [tagged case](before.png)
asked the pilot to start Earth orbit again.

Three other checks failed on the same production build.

- New flight at seed 42 over an occupied seed 7 returned to the shared
  Moon instead of checking the requested slot.
- A jump from the Moon saved the arrival at Ran. Free Sandbox service
  saved the full tank there. Refresh reopened the Moon.
- On a confirmed Earth restart with an interrupted edit and a tagged
  address, the next refresh offered the tagged preview instead of the
  Earth recovery choices.

A separate touch journey found a second route out of a preview. From
the tagged Earth fallback, **Earth Return → Prepare return → Transfer →
Abort** can happen without a flight edit. The first correction left
`seed=42&body=moon` on the **Return to menu** link in this case.

## Change

At `/play`, the adopted writer drops location keys on its first edit,
including a jump or service checkpoint. A successful Load or New flight
in Flights supersedes the preview immediately and records its usual
private mode, seed and, for a verified Load, device write ID. Cancel,
merely inspecting Flights and automatic hover leave the preview intact.
Only the current pilot can adopt that menu choice.

Startup consumes the paired Fresh orbit confirmation for both valid
and rejected locations. The pending Earth request stays in this tab
until saved or superseded. Direct Earth Return from a preview also
leaves the location when Transfer ends the source flight. Preparing
the transfer preserves the link. Restart and Return to menu use the
normal save checks. Neither path grants overwrite permission.

The same five location keys apply throughout. Campaign tags and ordinary
fragments survive. The Earth Return controls keep their existing use of
`#fresh-orbit` and `#flights`. There are no changes to the clean-link
allowlist, slot contents, archive, sync or save selection rules.

## Evidence

Boat `bx_jtjs2c7d` started from `9d04003c` with the lead's source
and test delta applied. All nine changed source and test file hashes
matched `1efa31ce`. TypeScript, scoped ESLint and Prettier, 133 Vitest
checks in eight files and the Vite production build passed. Vite warned
about chunks over 500 kB.

The tagged regression now creates a newer Sandbox save as well. Immediate
reload of the selected older Earth keeps Venus targeted. After a real
autosave, the [second reload](after.png) shows Mars. Both refreshes keep
`/play?utm_source=chat#pilot`. Cancelling Load preserves the original
link and Earth save.

The [production browser run](playwright.txt) passed all 22 cases on
`1efa31ce`, 11 each in Chromium and Linux WebKit. This includes
both exits after a real Earth Return transfer and abort at 390 × 844,
the older Earth choice after Fresh orbit and an interrupted edit at
confirmation. The last test sets the restart flag and fragment in the
same task as the edit to force the exit race.

To repeat the focused run on Boat after building the production bundle, use

```sh
pnpm exec playwright test --project=chromium --project=webkit \
  menu-refresh.spec.ts m4-flight.spec.ts mode-start.spec.ts \
  -g 'Load and autosave|New flight from|a jump from|a confirmed Earth restart|tagged preview leaves|Earth Return keeps the Earth choice'
```

Three extra Chromium journeys used a temporary Playwright test on Boat
with the same production build and real controls.

- Confirming Refuel in a full shared Moon orbit reported a full tank.
  The preview URL and empty Sandbox slot stayed intact. Starting a new
  Earth flight at seed 73 wrote revision 1 on adoption. Reload showed
  seed 73 and no Sandbox save.
- In each of two fresh guest contexts, save Earth targeting Venus, then
  Sandbox targeting Mars. From a tagged Moon link, accept the fallback
  and load Sandbox. Choose **Earth Return → Fresh orbit → Start Earth
  Exploration**. The pending request changes from Sandbox to Earth.
  Prepare, transfer, abort and use **Restart** in one context or
  **Return to menu** in the other. Both offered Earth first. Continue
  opened the older Earth flight. The latter path also opened Flights.
  A second refresh retained Venus. Both slots still matched the original
  digests, revisions and dates.

The second run in the log passed all 18 Chromium cases. It included
the three temporary journeys above and 15 existing regressions covering
shared hover, guest and simulated account transfers, an unseen cloud
save, a competing writer, old and new menu choices, mixed mode and
intro links, an expired sign-in, device tests and root entry.

## Integration and limits

For the lead's next INTERFACES.md update, make clear that accepting
Load or New in Flights supersedes a preview, and committing Transfer
ends the preview even when Earth Return needs no Fresh orbit first.
Opening or cancelling the corresponding reviews preserves it.

The history entry is optional. A browser that refuses history updates
can keep the old address. These were software-rendered browsers with
local guest data or a simulated account. No live service, native Apple
device or full descent was tested here. The assigned Boat was deleted
after collecting the evidence. A follow-up lookup returned 404.
