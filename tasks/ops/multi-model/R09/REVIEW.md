# R09 Review (V09) · Slow connections (`30787fca` on `d657ac08`)

Independent review of `30787fca` on top of `d657ac08`, run in Boat sandboxes `bx_nnjf2j6f` and `bx_cg3p8qtm` with fresh synthetic profiles and an independent single-downlink throttling and fault-injection proxy (`proxy-fixed.mjs`) in front of `pnpm run preview`.

## Verdict

**Changes needed.**

M11.1 and M11.2 are **fixed**, and all 40 stall cases, slow-link runs, cancellation races, lifecycle checks, cache-reuse checks, memory/listener checks, and automated suites (46/46 unit tests, 70/70 Chromium & WebKit E2E tests) passed. However, there is **one confirmed must-fix defect** in the new landing-library pre-fetch (`tools/flight/orbital-descent/receiver.mjs:7-12`) that permanently locks Earth Return on a transient HTTP 404/500/503 response.

## Original findings

- **M11.1 (Earth Return on slow links): Fixed.**
  - Chromium (cold cache, downloading all 3 Earth maps + landing library + terrain + forecast + star catalogue, 5,282 KB across 12 requests):
    - 1500 kbit/s: `prepared` in 37.6 s (first try)
    - 700 kbit/s: `prepared` in 68.7 s (first try)
    - 400 kbit/s: `prepared` in 115.1 s (first try)
  - Chromium (warm map cache, 2,299 KB across 9 requests):
    - 1000 kbit/s: `prepared` in 22.2 s; 600 kbit/s: 34.5 s; 400 kbit/s: 50.0 s; 200 kbit/s: 97.1 s (all first try).
  - WebKit (temporary profile without disk cache, 7,072 KB across 13 requests):
    - 400 kbit/s: `prepared` in 148.1 s (first try).
- **M11.2 (Start of flight on slow links): Fixed.**
  - Chromium (fresh profile, 150 ms latency):
    - 1500 kbit/s: `active` in 19.3 s (2,944 KB)
    - 1000 kbit/s: `active` in 18.3 s (2,045 KB)
    - 700 kbit/s: `active` in 28.4 s (2,252 KB)
    - 600 kbit/s: `active` in 28.2 s (2,001 KB)
    - 400 kbit/s: `active` in 44.3 s (2,108 KB)
    - 200 kbit/s: `active` in 80.1 s (1,941 KB)
  - WebKit (fresh profile, 150 ms latency):
    - 400 kbit/s: `active` in 40.2 s (1,909 KB).
  - All succeeded on the first try with no false "download failed".

## Confirmed defects

### 1. Must-fix · Transient HTTP 404 / 500 / 503 on the landing library permanently locks Earth Return for the session

- **Source:** [`tools/flight/orbital-descent/receiver.mjs:7-12`](../../../../tools/flight/orbital-descent/receiver.mjs) (`download()`), [`tools/flight/ready-receiver/entry.ts:20-25,44-60`](../../../../tools/flight/ready-receiver/entry.ts) (`visualEntry()`), and [`tools/flight/orbit-transfer/index.ts:372-377`](../../../../tools/flight/orbit-transfer/index.ts).
- **Steps:**
  1. Open `/play?mode=sol` and wait for the flight to become active.
  2. Open **Flights → Earth Return**.
  3. Have the server return HTTP 503 (or 500 or 404) for `/assets/contact-*.js`.
  4. Click **Prepare return**.
  5. Restore the server to return HTTP 200, click **Back**, reopen **Flights → Earth Return**, and click **Prepare return** again.
- **Expected:** `download()` rejects non-OK HTTP responses before setting `cached = true` or calling `import()`, leaving `state === 'cold'` and showing a retryable `refused` panel (`Descent checks could not finish. Your orbit is paused. Retry or go back.`) with a working **Try again** button that keeps the orbit — matching `/approach.bin`, `/assets/forecast-*.js`, Earth maps, and `/catalogue/hyg-4.4.bin`. Once the server recovers, **Try again** prepares the return.
- **Actual:** `download()` in `receiver.mjs:7-12` does not check `response.ok`. It drains the 404/500/503 body and resolves normally, so `entry.ts:48` sets `cached = true` and invokes `load()` (`import(__CONTACT__.url)`). When `import()` fails, `settled()` permanently sets `state = 'failed'`. The panel enters `data-phase="unavailable"` with `"Descent view unavailable. Check your connection, and your autosave in Flights, before restarting."` and only **Fresh orbit** / **Back** (no **Try again**). Reopening **Flights → Earth Return → Prepare return** after the server recovers immediately fails with `unavailable` again, locking Earth Return until a page reload / fresh orbit. It also wrongly tells the pilot `"Check your connection..."` on a 404/500/503 server error.
- **Frequency:** 3 of 3 across HTTP 404, 500, and 503 (100%), plus 1 of 1 verified recovery attempt after restoring HTTP 200 (still locked).
- **Also on base `d657ac08`?** Partially. On `d657ac08`, there was no `download()` pre-fetch step, so `import()` failed directly into `state = 'failed'` (with `"Descent view unavailable. Check your autosave in Flights before restarting."`, without blaming the connection). R09 added `download()` specifically to fetch the library as an ordinary request before touching the un-retryable `import()`, and added `"Check your connection"` to the `unavailable` copy; omitting `if (!response.ok)` in `download()` throws away retryability for HTTP error statuses.

### 2. Minor · Missing unit test coverage for new `download()` HTTP errors and `return-forecast/check.ts` stalls

- **Source:** [`tests/returnDownloads.test.ts`](../../../../tests/returnDownloads.test.ts), [`tools/flight/orbital-descent/receiver.mjs:7-12`](../../../../tools/flight/orbital-descent/receiver.mjs), [`tools/flight/return-forecast/check.ts:44-56,110-125`](../../../../tools/flight/return-forecast/check.ts).
- **Detail:** `tests/returnDownloads.test.ts` stubs `download` in `visualEntry` rather than exercising `receiver.mjs`'s `download()` on non-OK HTTP responses (which would have caught defect #1), and does not cover slow or stalled downloads in `evaluate()` (`return-forecast/check.ts`).

## Suspicions & preferences

- **Minor API note (no player impact):** `earthDecoder()` in [`src/flight/earthStream.ts:58`](../../../../src/flight/earthStream.ts) implements `MapDecoder` but ignores a caller-supplied 4th `progress` argument (no current caller passes one to `earthDecoder`; `src/render/uploads/earth.ts:51` passes 3 arguments and `src/flight/view.ts:521` reads `decoder.stats().progress`).
- **Pre-existing behavior (not R09):** When a server returns HTTP 200 with a truncated or corrupted body *and* a valid `ETag` or long `Cache-Control` header (as `vite preview` does when a proxy mutates the body without stripping `ETag`), the browser's `If-None-Match` revalidation can reuse the broken cached body on retry. This affects files fetched without `cache: 'no-store'` (Earth maps, `/approach.bin`, `/assets/forecast-*.js`), whereas `/catalogue/hyg-4.4.bin` uses `cache: 'no-store'` and retried cleanly on truncated/corrupt responses.

## Coverage & verified results

1. **Steady slow links (400, 700, 1500 kbit/s, plus 200, 600, 1000 kbit/s):** All passed on first try (both Start of Flight and cold-cache Earth Return).
2. **Fault matrix (all 10 files × 10 fault modes):**
   - **Optional files at startup** (`/catalogue/hyg-4.4.bin`, `/earth-detail.bin`): HTTP 404, 503, and TCP reset all reached `active` cleanly (`errs=0`). Play remains possible.
   - **Stalls (`silent`, `headers-only`, `half`, `all-but-last`) — 40 of 40 passed:**
     - Startup maps (`day-4096.webp`, `lights-4096.bin`, `cloud.webp`): 12 of 12 failed in 20.8–22.9 s with `"Earth imagery could not load. Check your connection and restart flight."`, `retry=ok`, `errs=0`.
     - Earth Return (`/approach.bin`, `/assets/forecast-*.js`, `/assets/contact-*.js`, `/worlds/earth/day-*`, `/worlds/earth/lights-*`, `/worlds/earth/cloud.webp`, `/catalogue/hyg-4.4.bin`): 28 of 28 failed in 20.4–31.7 s with `"The connection stopped responding. Your orbit is paused. Check the connection, then try again."`, `retry=ok`, `errs=0`, orbit kept.
   - **Fast faults (`reset`, `404`, `500`, `503`, `truncated`, `corrupt`):**
     - All files except `/assets/contact-*.js` reported true messages (connection message on TCP reset, non-connection message on 404/500/503/truncated/corrupt) and retried cleanly on reset/404/500/503.
     - `/assets/contact-*.js`: TCP reset → connection message + `retry=ok`; HTTP 404/500/503/truncated → `unavailable` (defect #1).
3. **Trickle forever, cancels & hanging import:**
   - Trickle (1 byte / 5 s) on startup `cloud.webp`: pilot sees `"Flight graphics are taking longer than usual. You can wait or retry."` and **Retry loading** recovers to `active`.
   - Trickle on Earth Return `/assets/contact-*.js`: **Cancel** closes cleanly without locking.
   - Cancel during download then Prepare at once: closed in 50 ms, next attempt `prepared`.
   - Cancel during import then Prepare at once: `prepared` (2 requests).
   - Two attempts in a row: both `prepared`.
   - Hanging import: attempt 1 refused at 28.3 s (connection message); attempt 2 transitioned to `unavailable` at 27.9 s (as documented in `HANDOFF.md`).
4. **Lifecycle, hidden tab, memory & listeners:**
   - Hidden tab during Earth Return (`visibilitychange` with `document.hidden = true`): panel closed cleanly, orbit stayed paused, retry after unhiding succeeded (`prepared`).
   - Switching to Sandbox flight immediately after cancelling a silent Earth Return download: `errs=0`, no late panel reappearance or stale view.
   - Memory & listeners (Chromium CDP across 10 cancelled + 10 failed attempts + 1 success): before 13.29 MB / 697 nodes / 406 listeners → after 10 cancels 14.30 MB / 708 nodes / 406 listeners (0 leaked listeners) → after 10 fails 16.79 MB / 714 nodes / 419 listeners (module loaded once) → after success 16.82 MB / 714 nodes / 419 listeners, `errs=0`.
5. **Cache reuse & headers:**
   - Production `tools/host.ts:34-39` sends `Cache-Control: public, max-age=31536000, immutable` for `/assets/*`; `vite preview` sends `Cache-Control: no-cache` + `ETag`.
   - Persistent profiles on Earth Return: Chromium and WebKit each transferred `contact-*.js` once (1,832,531 B; 1 × 200 with `immutable`, 200 + 304 with `vite preview`).
   - Returning to a cached game (`page.reload()` in Chromium persistent profile): 1 request (`/play`, 3,043 B), zero redundant asset downloads.
6. **Diff & automated tests:**
   - Verified every `MapDecoder.decode` caller (`git grep`), progress message discrimination (`decoder.ts:103`), and compatibility with an older cached worker script (`decoder.ts:87`).
   - Unit tests: 46/46 passed (6 related files).
   - E2E suites (`earth-return-lesson`, `return-flight`, `first-flight`, `flight`, `crash`) in Chromium & WebKit: 70/70 passed.

## Not tested

- Real Safari (only Playwright's Linux WebKit build was available) and real OS sleep / hardware GPU.
- Five-repeat stability run of the two new E2E tests and re-running the new tests against `d657ac08` (skipped to stay within the 20–30 minute budget after the 70/70 suite pass).
- Cached `page.reload()` revisit in WebKit (timed out at `boat exec`'s 30 s default after Chromium finished; single-visit persistent WebKit cache reuse of `contact-*.js` was verified).

## Sandbox

Boat sandbox `bx_cg3p8qtm` stopped at completion.
