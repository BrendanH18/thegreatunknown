# R09 Review (V09) · Slow connections (`30787fca` on `d657ac08`)

> In progress — results recorded incrementally as probes complete in Boat sandbox `bx_cg3p8qtm` (and earlier verified runs from `bx_nnjf2j6f`).

## Verdict (provisional)

**Changes needed** (confirmed must-fix defect in `tools/flight/orbital-descent/receiver.mjs:7-12` where `download()` ignores non-OK HTTP responses, permanently locking Earth Return on transient 404/500/503 responses — full matrix and base comparison in progress).

## Summary of original findings

- **M11.1 (Earth Return on slow links):** **Fixed** (verified in Chromium at 200, 400, 600, 1000 kbit/s and WebKit without disk cache at 400 kbit/s; cold-cache 400/700/1500 kbit/s verification in progress).
- **M11.2 (Start of flight on slow links):** **Fixed** (verified in Chromium at 200, 400, 600, 1000 kbit/s and WebKit at 400 kbit/s; 400/700/1500 kbit/s verification in progress).

## Automated tests (completed)

- Related unit tests (`src/core/stall.test.ts`, `src/core/images/decoder.test.ts`, `src/flight/earthStream.test.ts`, `src/flight/sky.test.ts`, `tests/m4-sky/catalogue.test.ts`, `tests/returnDownloads.test.ts`): **46 passed, 0 failed** (6 files).
- Related E2E specs (`earth-return-lesson.spec.ts`, `return-flight.spec.ts`, `first-flight.spec.ts`, `flight.spec.ts`, `crash.spec.ts`) in Chromium and WebKit: **70 passed, 0 failed**.

## Confirmed defects

### 1. Must-fix · Transient HTTP 404 / 500 / 503 on the landing library permanently locks Earth Return for the session

- **Source:** `tools/flight/orbital-descent/receiver.mjs:7-12` (`download()`) and `tools/flight/ready-receiver/entry.ts:20-25, 44-60` (`visualEntry()`).
- **Steps:**
  1. Start a flight at `/play?mode=sol` and open **Flights → Earth Return**.
  2. Have the server return HTTP 503 (or 500 or 404) for `/assets/contact-*.js`.
  3. Click **Prepare return**.
  4. Restore the server to return HTTP 200, click **Back**, reopen **Flights → Earth Return**, and click **Prepare return** again.
- **Expected:** The download fails with a retryable message (`Descent checks could not finish. Your orbit is paused. Retry or go back.`) and a working **Try again** button that keeps the orbit; once the server recovers, **Try again** prepares the return (matching `/approach.bin` and `/assets/forecast-*.js`).
- **Actual:** `download()` in `receiver.mjs:7-12` does not check `response.ok`. It drains the 404/500/503 body and resolves normally, causing `entry.ts:48` to set `cached = true` and proceed to `import(__CONTACT__.url)`. When the module import fails, `settled()` permanently sets `state = 'failed'`. The panel enters `data-phase="unavailable"` with `"Descent view unavailable. Check your connection, and your autosave in Flights, before restarting."` and only **Fresh orbit** / **Back** (no **Try again**). Reopening Earth Return after the server recovers immediately fails with `unavailable` again, locking the feature until a full page reload / fresh orbit.
- **Frequency:** 3 of 3 across HTTP 404, 500, and 503 (100%).
- **Base comparison (`d657ac08`):** Pending direct check (on `d657ac08`, there was no pre-fetch `download()` step, so `import()` failed directly into `state = 'failed'`; R09 added the pre-fetch specifically so download failures can be retried before touching `import()`, and omitting `if (!response.ok)` breaks that guarantee for HTTP error statuses).
