# R09 · Slow connections (M11.1 and M11.2)

Built on `d657ac08` in Boat sandbox `bx_5d7rq55h` with fresh synthetic
profiles. Not pushed.

## What changed

Every limit in the two journeys now counts time **without new bytes**. It
resets whenever data arrives.

- `src/core/stall.ts` is a small shared limit. It raises
  `ConnectionError` after a silence. Downloads that share a link share one
  limit, so a file waiting behind another cannot run out of time.
- **Starting a flight** (`src/flight/earthStream.ts`): a map's 20 s limit
  starts with its own turn in the queue. The 25 s wait in
  `src/flight/view.ts` restarts while maps still make progress. That edit is
  eight lines, to stay clear of R08.
- **Earth Return maps** (`tools/flight/flying-return/index.ts`): the three
  maps and the star catalogue share one 20 s limit. The catalogue also had
  its own 12 s total limit, which is gone.
- **Landing library** (`tools/flight/ready-receiver/entry.ts`): a browser
  cannot abort a module import or report its progress. The library is now read
  as an ordinary download first, then imported from the browser's cache. A
  stalled download can be cancelled and started again.
- The terrain file (25 s) and forecast program (20 s) had the same total
  limits earlier in the same preparation. They use the shared limit too.
- **Message:** "The connection stopped responding. Your orbit is paused.
  Check the connection, then try again."

Finished files survive a retry in the browser's HTTP cache. Nothing extra is
held in memory. Map sizes, presets and the initial download are unchanged.

`MapDecoder.decode` gained an optional fourth argument, `progress`. It is
additive and described in `INTERFACES.md`.

## Before and after

Same proxy as M11: one shared downlink, 150–400 ms latency, Chromium.
"Before" is the unmodified build in the same sandbox. The starts were timed
just before a last edit to `entry.ts`, which only Earth Return uses.

| Journey                                   | Link       | Before                | After                        |
| ----------------------------------------- | ---------- | --------------------- | ---------------------------- |
| Start a flight                            | 400 kbit/s | gave up at 36 s       | flying at 46 s, first try    |
| Start a flight                            | 200 kbit/s | gave up 3 times (M11) | flying at 83 s, first try    |
| Earth Return                              | 400 kbit/s | refused 4 of 4        | prepared in 108 s, first try |
| Earth Return                              | 600 kbit/s | refused 4 of 4        | prepared in 74 s, first try  |
| Earth Return, WebKit without a disk cache | 400 kbit/s | not run               | prepared in 153 s, first try |

**Stalls** (proxy stops sending part way through a file, Chromium and WebKit):

| Case                              | Result                                                                                              |
| --------------------------------- | --------------------------------------------------------------------------------------------------- |
| Cloud map at the start            | "Earth imagery could not load. Check your connection and restart flight." at 22–24 s. Restart flew. |
| Landing library, then day map     | The connection message about 20–25 s after the last byte. Try again worked.                         |
| Cancel during the maps            | Closed in 48–58 ms in Chromium, 157 ms in WebKit.                                                   |
| Finished files on retry           | Chromium fetched the lights map and library once.                                                   |
| Ten cancelled attempts (Chromium) | Page heap 17.4 to 17.6 MB, buffers back to 21.5 MB each time. Worker memory was not measured.       |

**Fast link:** flight plus Earth Return transferred 8,121,222 bytes against
8,120,751 before. The 471 bytes are code. WebKit with a normal profile and
Firefox also fetched the library once.

![The message after a stalled download](stalled-return.png)

## Tests

All on Boat, on the final code.

| Check                                                        | Result                                                                     |
| ------------------------------------------------------------ | -------------------------------------------------------------------------- |
| Type checks, eslint and Prettier on changed files, build     | pass                                                                       |
| Full unit suite                                              | 3,455 passed, 3 skipped, 0 failed (311 files)                              |
| `earth-return-lesson`, `m4-flight`, `flight`, `first-flight` | Chromium 40 of 40, WebKit 39 of 40, then the corrected test passed in both |
| `crash`                                                      | Chromium 4 of 4, WebKit 4 of 4                                             |

The one WebKit failure was in the new slow map test. It sent the file from
another origin, which WebKit blocks under the page's security policy. The
test now serves the whole game from one local server.

New tests:

- `src/core/stall.test.ts` and `tests/returnDownloads.test.ts` use fake timers.
  They hold downloads open past the old limits while bytes arrive, send files
  one after another, stop them, cancel and retry.
- `src/flight/earthStream.test.ts` and `src/core/images/decoder.test.ts`
  cover slow, queued and silent maps.
- `flight.spec.ts` drips the cloud map over 28 seconds.
- `earth-return-lesson.spec.ts` leaves the landing library unanswered, then
  checks the message, Cancel and the retry.

**On the old code:** 10 of the 17 tests in `returnDownloads` and
`earthStream` failed.
Some of those failures reflect changed function signatures. Both browser
tests failed on the old build. The dripped map gave up, and the silent library
showed "Descent checks could not finish."

## Remaining risks

- **A WebKit window that keeps no disk cache downloads the landing library
  twice**, 1.8 MB more, even on a fast link. Playwright's temporary WebKit
  profile does this. Safari private windows probably do too, which is
  untested. This departs from "no new download on a fast link" for that case
  only. The page has no way to detect it (WebKit ignores `only-if-cached`).
  The import gets extra time based on the measured download, so it still
  succeeds at 400 kbit/s. Dropping the first read would avoid the second
  copy, but then a dead connection could not be retried without a new page.
- Such a window also fetches finished maps again on a retry. In the WebKit
  stall run the lights map was fetched three times.
- A connection that trickles a few bytes at a time never expires. Cancel and
  Retry loading still work.
- If the import itself hangs after a complete download, one retry waits
  again, then the panel offers a fresh orbit, as before.
- The star catalogue (0.15 MB compressed) is still fetched with `no-store`,
  so a retry downloads it again.
- `src/planet/earthBake.ts` keeps a 12 s total limit on optional detail. A
  slow link starts without that detail. R08 owns that folder.
- The WebKit here is Playwright's Linux build, not Safari.

## Correction after V09

Neon found that an error page (404, 500 or 503) for the landing library was read
as if it were the library. The import then failed and locked Earth Return until
a page reload. `download()` in `tools/flight/orbital-descent/receiver.mjs` now
refuses such a response before anything is imported, cancels its body and
releases the reader on every path. The panel says "Descent checks could not
finish. Your orbit is paused. Retry or go back." with **Try again**. It does not
mention the connection.

Run in Boat sandbox `bx_euqdkyeg`, on the corrected code:

| Check                                                               | Result                             |
| ------------------------------------------------------------------- | ---------------------------------- |
| Type checks, eslint, Prettier on changed files, build               | pass                               |
| Related unit tests                                                  | 207 of 207 (29 files)              |
| `earth-return-lesson`, `return-flight`, `m4-flight`, `first-flight` | Chromium 37 of 37, WebKit 37 of 37 |
| Slow map, silent library and failing server, five times each        | Chromium 15 of 15, WebKit 15 of 15 |

- `tests/landingLibrary.test.ts` runs the real download, entry and import. All
  four tests fail on `30787fca`.
- The new 503 browser test fails on `30787fca` in both engines, with the locked
  panel.
- `tests/returnForecast.test.ts` now covers a slow and a stalled forecast
  download. Both fail on the forecast code from `d657ac08`. They pass on
  `30787fca`, where that code was already right.

**Still open:** the other files of the return view are plain imports. A 503 on
`main-*.js` still ends in "Descent view unavailable. Check your connection, and
your autosave in Flights, before restarting." with **Fresh orbit** only (1 of 1
in Chromium). The lock is older than this work. The words "your connection" came
from R09 and are wrong for a server error.

The full unit suite, `flight` as a whole and `crash` were not run again.
