
---

## Recheck of a1f425f0 and the lead's wording

Independent recheck of the combined branch `t3/multi-model-gameplay-review-pass` (`a3c4b18` / `aa25c1b1`) in Boat sandbox `bx_5wstbmmh`.

### Verdicts

- **Part 1 (Slow connection correction — `a1f425f0`, `8cde8dc6`, `aa25c1b1`): Approve.**
- **Part 2 (Lead's wording edits — `20667f6b`, `2ece7fec`): Approve.**

### Part 1 · Slow connection correction

1. **Browser replay (`proxy-fixed.mjs` in front of `pnpm run preview`):**
   - `/assets/contact-*.js` HTTP **404**, **500**, and **503** in **Chromium** (3/3) and **WebKit** (3/3):
     - All 6 ended in `data-phase="refused"` with **Try again** visible, orbit kept `Paused`, `errs=0`, and exact message `"Descent checks could not finish. Your orbit is paused. Retry or go back."` (does not mention the connection).
     - After clearing the fault, clicking **Try again** reached `data-phase="prepared"` in all 6 of 6 runs.
   - `/assets/contact-*.js` **TCP reset partway through** in **Chromium** (1/1) and **WebKit** (1/1):
     - Both ended in `data-phase="refused"` with **Try again** visible, orbit kept `Paused`, `errs=0`, and exact message `"The connection stopped responding. Your orbit is paused. Check the connection, then try again."`.
     - After clearing the fault, clicking **Try again** reached `data-phase="prepared"` in both runs.
   - `8cde8dc6` restores `"Descent view unavailable. Check your autosave in Flights before restarting."` in `tools/flight/orbit-transfer/index.ts:424`, so a server error on plain dynamic imports (such as `main-*.js`) no longer falsely blames the connection.
2. **Are the new tests real tests of `download()`?**
   - **Yes.** `tests/landingLibrary.test.ts` imports the real `tools/flight/orbital-descent/receiver.mjs` (mocking only `earth-display/main.mjs`), running the real `download()`, `visualEntry()`, and dynamic `import(url)`. It verifies HTTP 404, 500, and 503 with both drained and held streams (`cancel()` called once, `response.body.locked === false`, `displayFailed() === false`, non-`ConnectionError` error, and working retry), plus a mid-stream `TypeError` (`ConnectionError`, unlocked body, working retry).
   - `tests/returnForecast.test.ts` exercises the real `evaluate()` in `tools/flight/return-forecast/check.ts` for both a slow 80 s download + 19 s solve and a stalled download expiring with `ConnectionError`.
   - Ran `tests/landingLibrary.test.ts`, `tests/returnForecast.test.ts`, and `tests/returnDownloads.test.ts` in `bx_5wstbmmh`: **16 passed, 0 failed** (3 files, 442 ms).
3. **180 s → 170 s change (`aa25c1b1`) in `"does not expire files that a server sends one after another"`:**
   - **Fair and still catches the original fault.** The day map finishes at 40 s and the other three files wait 41 s before sending 24 parts at 5 s intervals, so the last byte arrives at ~160 s. SHA-256 verification resolves outside Vitest's fake clock, so advancing fake time to 180 s raced the 20 s stall timer. Stopping at 170 s avoids that race while still spanning 160+ simulated seconds (8× the old 20 s deadline and >2× the 41 s stagger).

### Part 2 · Lead's wording edits (`20667f6b` and `2ece7fec`)

No defects found. Checked all changed player-facing sentences in source and live in Chromium at `1280 × 800` and `390 × 844`:

- **`src/core/missions.ts:35,38` and `src/game/missionBearing.ts:91`** (`Landing controls → Cut and coast`, `Cut · Keep orbit`, `In Landing controls, choose Cut to stop Rate. Close the panel and coast to the next reading.`):
  - Matches real UI control names and order: **Flights → Landing controls**, visible button label **Cut** (`aria-label="Cut thrust"`). Landing controls bar has `overflowX: false` and zero clipped buttons on both desktop (`1280 × 800`) and phone (`390 × 844`).
- **`src/physics/lunarPlan.ts:31,116,121,134,246`** (5 edited strings):
  - Matches the actual `400.0 km` starting orbit, stock engine, and full tank. Orbit planner renders cleanly with `overflowX: false` on both `1280 × 800` and `390 × 844`; Canadian spelling (`centre`) consistent and clear to a new pilot.
- **`src/flight/journeyPanels.ts:682-686`** (`Restart above the same ${site ? site + ' ' : ''}landing site with a fresh ship and journal.`):
  - Matches what **Try again** really does (`retryFlight` calls `passage.exchange({ ...(passage.retry ?? ...), retry: true })` and `practiceApproach` deterministically selects the same site).
  - Verified live by crashing and clicking **Try again** on **Moon** (`1280 × 800` and `390 × 844`) and **Mars** (`1280 × 800`):
    - Moon desktop & phone: crash card displayed `"Restart above the same Moon landing site with a fresh ship and journal."` (`overflowX: false`, `fitsVP: true`); **Try again** restarted at the exact same Moon site (`Slope 0.7°`, `PAD GAP 25.0 m`, `Hull 100%`, `Shield 24.0 kg`).
    - Mars desktop: crash card displayed `"Restart above the same Mars landing site with a fresh ship and journal."` (`overflowX: false`, `fitsVP: true`); **Try again** restarted at the exact same Mars site (`Slope 0.9°`, `PAD GAP 25.0 m`, `Hull 100%`, `Shield 24.0 kg`).
- **`README.md:352`** (`Export the copy, then use **Account & saves → Import file** to open it.`):
  - Matches the configured hosted build (`src/ui/flightCloud.ts:83,132,729` labels the entry **Account & saves** when `player.configured === true`, with **Import file** inside).

### Preferences / minor notes (non-blocking)

- In an unconfigured local preview without Clerk (`player.configured === false`), the entry button in **New & saved flights → Saved flights** is labelled **Import & restore** (opening the panel with **Import file** inside) rather than **Account & saves**. This is fine for `README.md`, which describes the hosted site, though self-hosters see **Import & restore**.

### Not tested in this recheck

- Live crash on a *different* world than the practice landing world (covered by unit test `tests/flightResume.test.ts:694-700` in `2ece7fec` and source inspection of `journeyPanels.ts:683`).
- Real Safari or physical mobile devices.

### Sandbox

Boat sandbox `bx_5wstbmmh` stopped at completion.
