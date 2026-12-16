# M6 · First orbit and the next survey

The private branch `feat/w8/m6-release` starts from `4cc0372a`. First source
`e12f3494` restores I205’s optional guide. Product through `2937b398` is
included in `7524dabf` and `04a73ba5`. Integration `01892de1` also includes
the standalone tests through `6b077b01`. Final source `c6c9e6b5` and tests
`98ccf2a5` match the W8 paths in `e8210e4c`. Use an integrated build. W1
supplies the current session and rechecks W7’s hint. W9 owns the sound
choice.

## What the pilot sees

- Start lesson and Skip remain optional, with Replay lesson after dismissal.
  The lesson explains the fuel cost before arming. Show control points to
  the model note before Execute next burn. The result in Orbit compares
  the measured apoapsis with the preview and explains that practice changed
  this orbit. The pilot can keep flying or save first, then choose New flight
  → Sol Campaign → Select target → Moon → Orbit → Moon course for the stock
  engine and full tank the guided course needs.
- Flights → New & saved flights shows the next step for Sol or The Great
  Unknown. Survey guide opens the reason, unmet requirements and target
  when available. Escape in the open guide folds it. Dismiss survey guide
  hides it for this menu visit. A cancelled scan can show a note alone.
  The component has no dispatch, storage or journal access.
- New flight sets aside current advice and explains seed reuse, Reroll,
  each starting mode, Sandbox service, fuel and unsaved progress. Review
  still starts on Cancel. Only Start flight commits the change.

## Reproduction

Boat `bx_7necnryg` used a detached checkout at `~/w8-m6-release`.
All logs, screenshots and masks are under `~/w8-m6-proof` on that box.
From the integrated root, with this branch’s `tests/m6-onboarding` in place,
run the following. The standalone suite starts the local Vite preview at
`http://127.0.0.1:4189/` and enters the ordinary game.

```sh
sfw pnpm install --frozen-lockfile
sfw pnpm run build
sfw pnpm exec eslint src/ui/surveyGuidance src/ui/flightMenu.ts src/ui/lesson.ts tests/m6-onboarding --max-warnings 0
sfw pnpm exec prettier --check src/ui/surveyGuidance src/ui/flightMenu.ts src/ui/lesson.ts tests/m6-onboarding src/ui/flightMenu.css
sfw pnpm exec playwright test --config tests/m6-onboarding/playwright.config.ts --project=chromium
```

## Evidence

On `95c80583` plus `2937b398` (local build `761ac517`), all five original
I205 Chromium cases passed. The actual +10 m/s teaching burn debited
18,000 → 17,944 kg. Apoapsis rose from 6,771.01 km to 6,806.42 km from
centre, −0.20 m against the ideal preview. Resetting an intervening draft
and reopening Orbit retained the measured result. Touch abort before
ignition kept the plan. Interrupting thrust spent fuel without reporting
success. Dismissal, rebound controls, Sandbox and denied storage passed.

```sh
OUT="$HOME/w8-m6-proof"
git show 9a9172cd:tests/journey/lesson.pw.ts > tests/m6-onboarding/lesson.pw.ts
git show 9a9172cd:tests/journey/lesson.config.ts | sed -e 's|pnpm run preview|node node_modules/vite/bin/vite.js preview|' -e 's/240_000/650_000/' > tests/m6-onboarding/lesson.config.ts
sfw pnpm exec playwright test --config tests/m6-onboarding/lesson.config.ts --project=chromium --grep 'finite burn compares|touch pilot aborts' --output "$OUT/i205"
sfw pnpm exec playwright test --config tests/m6-onboarding/lesson.config.ts --project=chromium --grep 'dismissal persists|unavailable lesson storage|interrupted thrust' --output "$OUT/i205-more"
```

The I205 files are archived separately under `i205-source`. The maintained
suite uses the same scheduled animation timestamps and the production
planner, renderer, flight controls and propellant accounting. Only its
burn cases request Low with scale 0.5 in isolated browser profiles.

### Combined checks

On `7524dabf` with test tip `724a4201`, portrait, landscape and a confirmed
seed 42 flight passed. The new world received local advice without an
Earth lesson. The 480×320 speaker, touch tray and lesson controls remained
reachable. A menu visit covered dismissing the guide, saving revision 1,
cancelling replacement and declining a switch to another mode.

The desktop run passed in 3.2 minutes on `04a73ba5` with `30c38730`.
All four cases in that group passed. The extended lesson reproduced the
same fuel and apoapsis, verified that Show control did not arm the burn
and checked rotation. Chromium at 1024×768 used two emulated touch contacts.
Skip kept a held axis active at 100% with fuel spent, and release cut
thrust to zero.

The frozen install passed. On `01892de1` the production build with type
checks, targeted ESLint and Prettier passed. Vite reported large chunks. All 13
existing flight-menu and preserved-copy Chromium cases passed. The local
`menu.config.cjs` runs only `flight-menu.spec.ts` and
`flight-menu-preserved.spec.ts` with one worker against the installed
Vite dev server on port 5173.

The corrected local build `61153ff1` combines `01892de1` and `c6c9e6b5`.
Build, lint, formatting and the focused held-control rerun passed. Both
Chromium two-finger input and WebKit mouse plus touch kept thrust active
through Skip and cut thrust on release. The final tests at `98ccf2a5`
passed type checks, ESLint and Prettier. They record the configured input
profile because WebKit reported pointer input during the touch test.
All 10 final WebKit cases passed in 5.3 minutes, including the 17,944 kg
result, −0.20 m preview difference, abort, manual powered flight, reload,
Space and Enter after the held-input gesture, three menu sizes and seed 42.
All 15 final WebKit open-view masks were within the 15% limit.

```sh
sfw pnpm exec playwright test --config tests/m6-onboarding/playwright.config.ts --project=chromium flights.pw.ts --output "$OUT/flights-1"
sfw pnpm exec playwright test --config tests/m6-onboarding/playwright.config.ts --project=chromium --grep 'finite burn|touch pilot|held flight|desktop' --output "$OUT/chromium-2"
sfw pnpm exec playwright test --config "$OUT/menu.config.cjs" --output "$OUT/menu-regression"
sfw pnpm exec playwright test --config tests/m6-onboarding/playwright.config.ts --project=webkit --grep 'portrait.*fly freely|held flight' --output "$OUT/webkit-1"
sfw pnpm exec playwright test --config tests/m6-onboarding/playwright.config.ts --project=webkit --project=chromium --grep 'held flight' --output "$OUT/held-2"
sfw pnpm run typecheck
sfw pnpm exec playwright test --config tests/m6-onboarding/playwright.config.ts --project=webkit --output "$OUT/webkit-2"
```

## Native captures on Boat

Use `~/w8-m6-proof/review/` for Chromium and `~/w8-m6-proof/webkit-2/`
for the final WebKit run. The captures use software WebGL2
with DPR 1, keyboard and pointer at 1280×720, emulated touch at 390×844
and 844×390. Fresh profiles use the stock settings and keep the initial
sound choice open. The game requests High on desktop and reserves Low
on compact displays. These captures do not establish physical device
performance.

- `7524dabf/` holds each profile’s `offer`, `controls`, `skipped` and
  `active` shots. See `portrait-advice.png`, `portrait-modes.png`,
  `landscape-folded.png` and `landscape-saved.png` for the menu,
  `compact-sound.png` for a 480×320 speaker tap and `unknown.png` for
  the new seed 42 world.
- `04a73ba5/` preserves the lesson in order from `scan.png` through
  `preview.png`, `armed.png`, `ignition.png` and `measured.png` at
  880×540. `measured-390.png` and `measured-844.png` retain the result
  on rotation, with the brief in view and both Skip and Return to flight
  reachable. `aborted.png` records a separate 390×720 touch cancellation.
  The `desktop-*.png` series shows the guide, modes and successful save.

In `7524dabf/`, each offer and skipped shot at scheduled tick 8 has a matching
transparent `-mask.png` and JSON count. The mask hides only the scene,
preserves the speaker and counts any nonzero alpha. Each row passed
the 15% test independently. The figures below give occupied pixels.

| Viewport | Full area | Offer | After Skip |
| --- | ---: | ---: | ---: |
| 1280×720 | 921,600 | 65,315 (7.087%) | 63,085 (6.845%) |
| 390×844 | 329,160 | 29,334 (8.912%) | 26,682 (8.106%) |
| 844×390 | 329,160 | 29,262 (8.890%) | 26,468 (8.041%) |

The `webkit-2/` manual-flight cases use the real view and thrust keys with
the drawers closed. Each live frame, transparent mask and JSON pair has
the same tick. See `first-cockpit-powered` at tick 24 with the offer,
`return-chase-powered` at tick 16 after reload and
`return-cockpit-coast` at tick 32 after cutting thrust.

| Viewport | First cockpit 100% | Return chase 100% | Return cockpit 0% |
| --- | ---: | ---: | ---: |
| 1280×720 | 65,853 | 63,481 | 63,323 |
| 390×844 | 29,244 | 26,541 | 26,402 |
| 844×390 | 29,261 | 26,428 | 26,289 |

## First failures

The initial build on `95c80583` rejected the DOM’s boolean-or-string
`hidden` at the disclosure toggle. `2937b398` coerces the value to a boolean.
The first capture run on `7524dabf` passed portrait, landscape and seed 42.
Desktop reached the 180 s software-rendering test deadline while entering
Flights, after both masks. The standalone browser test now allows 420 s.
The original logs remain in `build-1.log` and `flights-1.log`.
Prettier flagged the new test's graphics preset expression. `6b077b01`
applies the wrap.

On `01892de1` WebKit passed the normal portrait flow but a touch tap on
Skip while a mouse held Thrust left the invitation visible. The original
lesson depended on a primary tap’s compatibility click, which WebKit can
route to the held mouse capture. See `webkit-1.log`. `c6c9e6b5` uses the
same `flightPress` handling as Scan and Abort. The lesson cancels pending
presses when its step or forecast changes and releases its listeners on
disposal.

## Scope and remaining checks

All captures stayed on Boat at the lead’s request. Geometry, hit testing,
image masks and the player actions are automated evidence. No visual
sign-off, native Apple device check, hardware performance result or
public release is claimed. The lead owns the combined release suites,
independent review and hosting.
