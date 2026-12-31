**approve**

Review of `git diff 22abfd9f 2cb99ce1 -- src tests` ("Send a low tank to the station before a landing on its world", branch `t3/multi-model-controls-merge` at `2cb99ce1`, sandbox tree `750b113` in `bx_nhjbju32`).

---

## Findings

No defects found.

### Pre-existing non-blocking note

- **Moon high orbit (`> 300 km`) with 1 sample aboard (`src/game/missionBrief.ts:426`, `477–479`):** With 1 sample already collected (`completed === 1`), `altitude = 400 km`, and `8,000–12,000 kg` fuel, `fieldHint` (and `steps[1].detail`) still returns `"Refuel at Far Lantern before descent"` due to the pre-existing `altitude > 300_000 && fuel < 14_000` check, while the brief omits the lunar round-trip note because `!completed` is false and `returnRoute(scene).refuel` is false. Present in `22abfd9f` as well; not introduced by this change.

---

## Verification summary

1. **Station-world matrix (`earth`, `moon`, `mars`, `jupiter`, `saturn` × engines 0–3 × jump 0–3 × fuels 300–18,000 kg × low/station/high orbit, low approach, pads × Exploration & Sandbox × 0 and 1 sample):**
   - **Offers (`src/game/missionOffers.ts`):** Zero missions vanish compared to `22abfd9f`. On Earth (with Jump ≥ 1), Moon, and Mars in orbit, field missions stay on offer down to `300 kg` because `returnRoute` falls back to a full station tank (`tank > aboard && (sandbox || sol)`) and returns `{ ...full, refuel: true }`, which `worthOffering` keeps.
   - **Refuel thresholds vs Autopilot (`src/game/missionLaunch.ts:613`):**
     - **Moon** (104 km / 200 km, Exploration): `returnRoute` asks to refuel below **7,559 kg** (E0, ~3,598 m/s Δv) and **6,610 kg** (E3, ~3,605 m/s Δv). Autopilot `Descend and hover` (which budgets hover + return) requires **3,778–3,821 m/s** (~8,100–8,200 kg at E0), so no pilot with enough fuel for Autopilot descent gets a needless warning, while low-fuel ships (e.g. 600–2,500 kg) now get `"Refuel at Far Lantern before descent"` instead of being told to land.
     - **Mars** (150 km / 250 km, Exploration): `returnRoute` asks to refuel below **14,099 kg** (E0) and **11,673 kg** (E3).
     - **Earth** (low / station / high orbit, Exploration, J1+): `returnRoute` asks to refuel below **~8,000–10,000 kg** (E0–E3) instead of assuming a full tank at Meridian.
     - **Jupiter & Saturn:** Gas giants (`fieldWorld === false`), no field missions offered.
     - **Low approach and pads (`aboveGround === false`):** Unchanged from `22abfd9f` (since `service` was already `false` when `!clear`).
     - **`891ea1cc` comparison:** `returnRoute` did not exist in `891ea1cc`.
   - **Guide, step, and brief agreement (`src/game/missionBrief.ts:425–432`, `486–492`):**
     - `steps[completed].detail === missionHint` at every tested point on Earth, Moon, and Mars (0 and 1 sample aboard).
     - Whenever `returnRoute.refuel` is true in orbit, the brief warns `"The ship cannot return to orbit on the fuel aboard. Refuel at a station first."` and on the Moon (`completed === 0`) appends the Far Lantern / 104 km orbit guidance while the HUD says `"Refuel at Far Lantern before descent"`.
   - **Sandbox parity:** `const service = clear && sandbox` evaluates identically for `sandbox === true`; Sandbox behavior is unchanged from `22abfd9f`.

2. **`adaptAutopilotPath` (`src/ui/readings.ts:94`):**
   - Audited all `Maps →` strings across `src/` and `tools/`. All other occurrences are `Maps → Orbit` or `Maps → Galaxy` (untouched by `/Maps → Autopilot\b/g`). The only literal `Maps → Autopilot` in `src/` is `src/game/campaignHint.ts:212` (`Maps → Autopilot → Coast to → Apoapsis.`), which should drop `Maps → ` on a wide screen. No text in `src/` should keep `Maps → Autopilot` on a wide screen.

---

## Test counts (`bx_nhjbju32`)

- **Vitest (`npx vitest run src/game src/ui tests/mission-routes`):** 43 test files passed, **730 / 730** tests passed (`src/game/missionBrief.test.ts`: 85 / 85, `src/ui/readings.test.ts`: 6 / 6).
- **Custom probes (removed after running):** Sol station-world matrix + Moon/Mars `returnRoute` cutoff vs Autopilot `Descend and hover` quote comparison.

---

## What was not tested

- Live browser playthrough against `dist` (the sandbox's built bundle predated the fix, so verification used the game's TypeScript functions directly).
- Full trajectory integration of Mars atmospheric `Approach` + `To orbit` (Mars is atmospheric so airless Autopilot `Descend and hover` does not apply; `returnRoute` cutoffs were checked directly).
- Non-Sol procedural systems (unaffected because `sol` is false).

---

## Sandbox status

- Boat sandbox `bx_nhjbju32` was stopped via `boat stop bx_nhjbju32` (`bx_nhjbju32 stopping`).
