# G07 · Returning to a pilot flight

> **Later changes**
> The slow conflict frames predate the [G28 comparison](../G28/HANDOFF.md),
> which distinguishes flights by seconds and seed.

The [two-device report](../../basic-play/HANDOFF.md#4-a-different-flight-can-open-without-explanation)
found that a remembered pilot could resume an older flight without knowing
that sign-in had expired. The homepage now describes when cloud sync works.
It still makes no account requests.

On **Continue playing**, a missing or mismatched session offers **Sign in**
first. A pilot can also use the saved flight on this device after seeing its
location, survey count and date, with a warning that another device may be
ahead. A network failure offers **Check saves again** and the local choices.
This extra choice also applies to offline reloads with a device save.

After 3.5 seconds a pilot can still wait for the cloud check. With a device
copy, **Use device saves** keeps the existing resume and review rules.
Without one, the button names the new flight, including the requested
distant seed when applicable. A late reply still goes through the normal
sync and conflict checks. No storage, session, transfer or save format changed.

## Verification

On Boat `bx_pjnzev8g` at `28e6e9c2` with the G07 changes, the Vite
bundle, TypeScript checks, changed-file ESLint and Prettier checks passed.
All 33 tests in `tests/flightResume.test.ts` and `src/cloud/player.test.ts`
passed. Across the focused Playwright runs in `first-flight.spec.ts` and
`flight-resume.spec.ts`, 10 Chromium and four Linux WebKit cases passed.
Six existing Chromium-only cases skip WebKit. These included the delayed
cloud-only resume, seed 42 label and late response, interrupted offline
replacement, explicit phone start, shared place conflict and outage recovery.

Use the built app and the local account fixture on Boat. Set
`RESUME_CAPTURE` and `TGU_CLOUD_EVIDENCE` to the screenshot directory.
The new journeys use separate browser contexts, a simulated identity
provider and an isolated copy of the save API. They inspect the pilot's
IndexedDB and the server record separately.

* Save a Moon target. Resume on a second device, target Earth and survey it.
  On the first device, simulate expiry and then a different signed-in user.
  Check the stale copy warning before flight, the offline Moon target and
  zero save requests until signing back in. Resume the Earth survey without
  uploading the older copy.
* Delay the first save check on a clean phone. Start a new Earth flight and
  select Mars. Release the check. Reload and check both choices, the Mars
  target on the phone and the unchanged Moon target on the server.

Both journeys passed in Chromium and Linux WebKit. The survey test needs
to select Earth before scanning. In the slow device test, use the homepage
for a separate ordinary visit. Reloading the cleaned-up URL can keep the
unanswered distant start in the current history entry.

| View | Chromium | WebKit |
| --- | --- | --- |
| Sign-in needed, older save on this device, 360 × 640 | [Device choice](chromium-expired-device.png) | [Device choice](webkit-expired-device.png) |
| Sign-in needed, empty device, 390 × 844 | [Sign in or start](chromium-expired-390.png) | [Sign in or start](webkit-expired-390.png) |
| Slow check, empty device, 390 × 844 | [New Earth flight](chromium-slow-new.png) | [New Earth flight](webkit-slow-new.png) |
| Reload after different target edits, 390 × 844 | [Review both saves](chromium-slow-conflict.png) | [Review both saves](webkit-slow-conflict.png) |

The existing conflict rows distinguish device from cloud. When the orbit,
survey count and minute match, the previews alone do not show the different
targets. The test reads each saved record to establish which target survived.

Real Clerk sessions, production data and native Apple devices were outside
this check. The combined build should repeat offline recovery with G08 and
the requested flight and seed checks with G05.
