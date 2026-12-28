# G27 · File a mission report at the berth

At Shepherd on `ba13675b`, Chromium showed two **Flights** buttons.
The header opened the picker with **Missions**. The station button
opened the saved flights and autosave dialog. The station hides the usual
mission guidance, so the pilot had no filing cue on the deck itself.
Departure was never required.

The header keeps **Flights**. The berth now offers **Saves** for the same
autosave dialog, **Missions** for the existing mission board and **Depart**
for the normal release. A completed active assignment changes the visible
and accessible description of **Missions** from **Review** to **File report**.
Opening the board alone pays nothing. The high orbit confirmation still
shows only Cancel and Confirm departure.

## Verification

On Boat `bx_rv75up3j`, the guest journey used the lead's
`tests/e2e/resumeGuest.ts` from `3087607f` and the
[earned G16 berth](../G16/evidence/shepherd.json). The test depends on
both files at integration.

- The production bundle, typecheck, scoped ESLint and Prettier passed.
  All 48 mission brief, tracker and proof tests passed. All 48 station
  panel cases passed across Chromium, WebKit and Firefox. The guest
  flight below passed in Chromium.
- [At Shepherd, 320 × 568](evidence/chromium-shepherd-ready.png), opened
  **Missions** directly and filed Station to station for six merit.
  **Saves** confirmed an autosave with 18,000 kg at Saturn.
- [After reload, 1280 × 800](evidence/chromium-shepherd-resumed.png),
  reopened **Missions** with Enter. [One filed circuit](evidence/chromium-shepherd-reported.png)
  remained, with Navigator and eight total merit. **Target Jupiter** still
  said to depart first. Back to flight returned to the same berth.
- The isolated panel checks cover keyboard and touch commands, 44 px
  controls, clipping and high orbit confirmation. See [WebKit at 390 × 844](evidence/webkit-bay-390.png)
  and [Firefox at 568 × 320](evidence/firefox-bay-568.png). On the shortest
  landscape layout the autosave description wraps, with all three actions
  still reachable.

These are Linux browser and simulated input checks. Native devices,
production accounts and the preceding interplanetary transfer are outside
this pass.
