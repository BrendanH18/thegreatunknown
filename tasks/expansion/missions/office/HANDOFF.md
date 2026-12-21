# Mission office

Built against `162a7c52` with the insignia from `a2b04705` in the Boat copy.
The host supplies a paused board, updates it on commands and destination
lookup, and disposes the panel on exit. The dialog mounts on first update.
All flight, reward, routing and persistence decisions remain with the host.

- **Board** lists local work. Pick a title, then **Accept mission**.
  **Active** opens first while an assignment is underway. It shows the
  current instruction and recorded readings. **Abandon mission** needs
  **Confirm abandonment**. Escape first dismisses this confirmation.
- **Returns** lists the destination, system and ID. Route controls use the
  supplied label and exact target IDs. **Reports** keeps the supplied order.
  Both sections support search and six rows per page. **File report** opens
  Reports on acknowledgement. **Rank** shows the next threshold, equipment
  effects and assignments unlocked by merit.
- On phones, tap a row for the brief and **Back to list** to return.
  **Back to flight** or Escape requests close. Native close on disposal
  restores the original focus if the invoking control is still mounted.

## Evidence

On Boat `bx_qhqybnva`, typecheck, scoped ESLint and Prettier passed.
Run `OFFICE_CAPTURE=1 pnpm exec playwright test -c tests/mission-panel/playwright.config.ts`
from the combined checkout. All 12 cases passed in Chromium, WebKit and
Firefox. They include keyboard focus through a refresh, repeated filing
prevention pending acknowledgement, touch cancellation and confirmation,
same-name targets after reordering, the last of 65,536 return destinations,
1,024 reports, long untrusted text, and 44 px minimum targets.

The 24 local PNGs are in `artifacts/expansion/missions/office/` in the
office worktree. Each engine captures board, report and rank at 1280×720,
phone board, brief, active and report at 390×844, and returns at 360×700.
Additional checks run at 320×568 and 844×390. The tests use a Vite bundle
of the real office and art with fixture boards over the existing Earth
photograph. Phone sizes and touch are emulated. The lead still needs to
exercise the flight menu, live mission data, camera, route transitions,
save and reload in the full game. Native devices remain unverified.
