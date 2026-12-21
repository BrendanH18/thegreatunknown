# Player accounts and cloud saves

## Live game

[thegreatunknown.space](https://thegreatunknown.space) now serves the
existing Railway deployment. The [original address](https://thegreatunknown.up.railway.app)
is still available. Railway verified the Cloudflare records and issued a
certificate. Both names returned HTTP 200 with identical HTML and a working
JavaScript entry point.

The owner approved the account launch and private storage. Railway now
has production PostgreSQL with no public endpoint and a private
`FlightSaves` bucket. The existing game still saves locally in IndexedDB.
The separate `Dev` environment has its own database, volume, bucket and
temporary `pilot-preview` service. Do not copy production data into it.

## Moving a flight

1. On the original address in the original browser, choose **Flights →
   New & saved flights** and export a JSON file for each mode you need.
   Keep it until the flight loads on the destination.
2. After releasing this build, choose **Play as guest** on the new domain.
   If prompted, choose **Fly on my own** to go straight to the controls.
   Open **Account** or **Flights → Account & saves**. Where accounts are
   disabled, open **Flights → New & saved flights → Import & restore**.
   Choose **Import file**.
   Confirm the seed and destination and choose **Load** to play.
3. Signing in is optional. Enable **Use cloud saves** and choose **Copy
   guest save** to bring a local guest flight into the account. A new
   manual save queues only that account's active mode. Existing guest
   files remain on this browser.
4. On a second browser, choose **Sign in and play**, use the same account
   and choose **Use cloud saves**. Under **Account** or **Flights →
   Account & saves**, choose **Restore from cloud** and confirm the import.
   Use **Saved flights → Load** to fly it. A restore changes a
   saved slot. It never replaces a running flight. Two independent edits
   require the pilot to select a copy. When a transfer replaces a local
   slot, its predecessor remains available until the next transfer. The
   cloud retains the latest three versions per mode.

Offline play needs an already loaded game and working site storage. The
upload queue survives reloads and retries on reconnection or the next visit.
Switching to guest leaves the Clerk session active. Use **Sign out** on a
shared device. Browser copies can outlive sign-out or account deletion.

## Evidence

- The [desktop](../../../docs/evidence/player-accounts/sign-in-desktop.png)
  and [phone](../../../docs/evidence/player-accounts/sign-in-mobile.png)
  sign-in screens use Clerk's development instance. Email codes, Google
  and GitHub were enabled. Clerk also reported password sign-in enabled.
  No live key or user credentials are included.
- [Guest transfer](../../../docs/evidence/player-accounts/guest.png),
  [desktop conflict](../../../docs/evidence/player-accounts/conflict.png),
  [phone conflict](../../../docs/evidence/player-accounts/conflict-mobile.png),
  and [restored save](../../../docs/evidence/player-accounts/restored-mobile.png)
  use the production game build with synthetic user sessions.
- Boat `bx_3e8rp788` ran the checks on the edits against `229ea1f6`.
  The frozen install, formatting, lint, strict TypeScript, production
  build and third-party notices passed. All 2,277 unit tests in 233 files
  passed with a disposable `TGU_TEST_DATABASE_URL`, `CORRECTION_SWEEP=1`
  and `EARTH_DETAIL=public/earth-detail.bin`.
- The cloud tests used a disposable PostgreSQL database and synthetic
  flights to exercise concurrent writes, lost receipts, account deletion
  and cleanup. A service restart with fresh database
  and S3 clients returned the exact saved bytes. Signed deletion blocked
  a stale session and reclaimed an upload racing with the event. The S3
  endpoint was a local HTTP fixture.
- All 402 Playwright checks passed in the default HTTP, Chromium,
  Chrome and WebKit suite. The transfer test started on a separate guest
  origin and confirmed that the original save remained there after a
  round trip through two browser profiles, offline edits, both conflict
  choices, a version restore, sign-out and file import. The same
  end-to-end journey also passed in Firefox and Edge.
- A synthetic 128 MiB envelope passed the upload, compressed storage,
  download and digest checks. A request one byte larger returned HTTP 413.
  The game validates the complete flight against its world on import.
- Guest-only and configured runtime checks verified both hostnames, the
  Railway healthcheck and account route restrictions. The private API
  rejected requests without a session. A second pass started the service
  from a clean release directory with the frozen production dependencies,
  no development toolchain and no credentials for live services.
- The loopback HTTPS tests passed, including checks for private paths,
  and the five-browser delivery test passed. Chrome reported two Earth
  image requests as aborted after the decoder received them. The existing
  release check verified complete responses and sizes in both cases.
- The final rebuild reproduced the tested file hashes. The temporary
  PostgreSQL server stopped and Boat confirmed deletion of the test
  sandbox on 20 December at 09:26 UTC.
- Boat `bx_6jex46cb` tested the integration with `b8172eb3`. All 2,286
  unit tests passed with PostgreSQL, detailed Earth data and correction
  sweeps. Local HTTPS and 24 targeted HTTP, sync, transfer and worker
  isolation tests passed. The release verifies private worker validators
  on both 200 and 304 and retains a guest-only device test.
- Railway rejected the first bootstrap at npm package lookup. The approved
  wrapper `sfw@2.0.6` worked and the frozen install completed. Railway
  `Dev` served `921067ad` on 20 December. Its private pre-deploy exercise
  wrote, fetched and deleted a unique flight. The bucket was empty afterward.
  Chrome confirmed shared memory and worker isolation on both the game and
  device test, including conditional 304 responses.
- An empty browser profile created a Sol Campaign guest save on the original
  public host (`b8172eb3`). Its 1,271-byte export imported and loaded in
  `Dev`. Re-exporting at the destination and again on the source produced
  the exact original bytes. Neither host made an account request.
- The integrated browser suite on `1a5a7df0` passed 401 tests on the
  first run. The Chromium orbit test could not read the commit from the
  archived build directory. Restoring the matching Git metadata and
  running the failed test again brought the total to 402 passing checks.
- Dev `1d39ff17` extends the device-test exemption to every URL the game
  recognizes as a self-test. The storage exercise, hosted worker tests
  and guest-only routes passed. On Boat, all 2,286 unit checks, the
  Chromium orbit test, lint, formatting, build, notices and loopback HTTPS
  passed on that revision. A warm Observatory visit verified nine HTTP
  304 responses without browser errors. Boat confirmed deletion of
  `bx_6jex46cb` after its test PostgreSQL server stopped.
- On Boat `bx_znw29bch`, the streaming upload path passed tests for an
  incomplete request declaring 128 MiB, one-byte fragments, malformed
  final bytes, a length mismatch and an oversized request. A loopback
  HTTP transfer with a signed test session, PostgreSQL and an in-memory
  bucket returned all 134,217,728 bytes with the original digest. The
  repetitive test archive compressed to 130,558 bytes. Incompressible
  uploads can still require substantial memory for the compressed body.
- On Dev `9d4c4979`, the owner saved a flight with a real Clerk session.
  All three upload requests returned HTTP 200. Dev had one occupied
  account slot and three private objects. This check used response codes
  and aggregate counts. It did not read any player's save contents.
- On 20 December at 17:32:54 UTC, Dev accepted the owner's signed deletion
  with HTTP 204. The one occupied slot disappeared. The three queued
  objects were gone and the cleanup queue was empty by 17:33:40 UTC.
  A one-hour tombstone prevents late uploads from restoring the account.
  Local copies are separate. These observations cover Dev only.
- On Boat `bx_w2vv95ja`, the [game description](../../../docs/evidence/player-accounts/about-1200.png)
  and [mobile privacy policy](../../../docs/evidence/player-accounts/privacy-360.png)
  loaded with JavaScript disabled. The [save confirmation](../../../docs/evidence/player-accounts/synced.png)
  uses a synthetic session. The menu keeps guest saves local and follows
  the account upload after the local write succeeds. With temporary
  PostgreSQL, 2,280 unit tests passed in the default run. The two suites
  with optional inputs passed all 14 tests with the Earth map and full
  correction sweep enabled. Formatting, lint, strict TypeScript, build,
  third-party notices and loopback HTTPS passed. All 45 targeted browser
  checks passed, including transfers, simultaneous saves, status updates,
  public information, account links, mobile pause controls and isolation.

## Homepage and dashboard

The [homepage handoff](homepage/HANDOFF.md) covers the in-game captures
and the desktop and phone checks. The introduction at `/` works without
running the game or contacting Clerk. `/play` starts a flight directly.
The original Railway URL still starts the guest game.

The [dashboard](../../../docs/evidence/player-accounts/dashboard.png)
opens [Account & saves](../../../docs/evidence/player-accounts/pilot.png).
The same panel is available from **Flights** on
[compact screens](../../../docs/evidence/player-accounts/pilot-mobile.png).
**Manage account** opens the profile in a separate tab. **Security →
Delete account** removes the account and triggers cloud deletion.
**Sign out** and **Switch to guest** warn about unsaved flight progress.
The profile captures use a synthetic account.

Boat `bx_w2vv95ja` passed all 2,289 unit checks with disposable PostgreSQL,
the Earth map and the full correction sweep. The live-key webhook guard and
the original host were rechecked in 38 focused tests. Lint, formatting,
strict TypeScript, the production build, notices and local HTTPS passed.
Eight touch viewport checks covered 320 × 480 through 1440 × 900. At
compact sizes the Flights menu kept the controls within reach.
All 48 focused HTTP and browser cases passed across Chromium, Chrome and
WebKit, including two reruns after correcting a Playwright test that
tried to create an extra tab in a single-page context. The test now opens
the profile through the actual menu link. It also checks that ending a
session in the profile tab clears the open flight's cloud list and email.
The updated flow then passed on Chromium, Chrome, WebKit, Firefox and Edge.
Cold starts on all five browsers passed at `935b24ab`, and a warm revisit
produced nine HTTP 304 responses. Hosted Dev matched the expected revision
for flight and self-test. The real Clerk sign-in form showed all three
methods in desktop Chrome and phone-sized WebKit. Neither browser used
an owner's credentials. The private API and unsigned webhook returned 401.

## Release rehearsal and follow-up

Railway Dev served `f56c5799` first with the guest override, then with
accounts enabled. Both pre-deploy storage checks passed. A new guest
export of 1,272 bytes from the original Railway host loaded on Dev and
round-tripped byte for byte. The original slot was unchanged. Blocking
Clerk still allowed guest play on a phone-sized browser. In a separate
check, Google and GitHub both produced HTTPS authorization requests with
the expected Clerk development callback. The test intercepted the
requests before provider login.

Boat `bx_h2hd282a` exercised the [four review corrections](../../../reviews/LOG.md).
The server test held four responses at the write boundary and advanced
the test clock. A fifth transfer was refused while all slots were busy.
At two minutes all four responses closed and a new transfer succeeded.
The issuer tests separate invalid credentials and retired accounts from
temporary network and key service failures. The browser checks exercised
automatic retries, refreshed restore choices, a changed digest, a missing
version, a failed sign-out and switching accounts. The full unit run
passed 2,291 tests with isolated PostgreSQL.
The 40 focused server tests, the 18 browser tests for cloud saves and
sync in Chromium, Chrome and WebKit, and all three local HTTPS checks
passed. So did the repository formatting, lint, type, production build
and notice checks.

## First flight

The [homepage](homepage/HANDOFF.md) gives new pilots and guests access
to the same optional Earth-orbit lesson. New accounts reach [Welcome
aboard](onboarding/welcome-390.jpg) after registration. Choosing to use
cloud saves opens [Your first orbit](onboarding/briefing-390.jpg)
([desktop view](onboarding/briefing-1440.jpg)). Launch confirms that
the verified session and original device selection still match. Ordinary
sign-in goes to the account screen and has an optional tutorial link.

New guests go straight to [the lesson choice](onboarding/guest-390.jpg).
The tutorial starts in memory. A reload before completion offers the
lesson again. Flying independently, skipping or finishing the lesson
persists the guest's choice separately from any account. Direct play,
including the old Railway root, keeps its in-flight invitation. A guest
archive predating the briefing also bypasses it on browsers with
database enumeration.
On the [smallest test screen](onboarding/guest-320.jpg), the save reminder
follows the two actions so both fit above the fold.

The [desktop](onboarding/survey-chromium.jpg) and
[phone](onboarding/survey-webkit.jpg) views guide the player through
surveying Earth, gathering dust and previewing a burn before approving
it. The controls stay live and the player can skip or replay the lesson.
The exercise does not create a save or copy a guest flight into an account.

The Chromium burn run used the normal flight controls with a controlled
presentation clock. The pilot compared the draft, approved the burn,
spent 56 kg of fuel and raised apoapsis by 35.41 km. The measured radius
was 0.20 m below the preview. The completion screen kept **Finish** and
**Return to flight** reachable in [portrait](onboarding/measured-390.png)
and [landscape](onboarding/measured-844.png). The touch abort before
ignition kept the original plan and did not report completion.

The full suite passed 2,295 tests in 234 files, including PostgreSQL
storage on the disposable Boat server. The first registration tests
simulate Clerk to exercise both its redirect options and the browser's
behaviour when the selected account changes.
With both web storage APIs and IndexedDB blocked, Chromium and WebKit
still reached the lesson, highlighted Scan and allowed skipping. No
external requests or save API calls occurred during guest entry.
If another tab selects a pilot while the guest is choosing, launching
returns to the homepage without changing that selection.

The 36 browser checks for entry, the public pages, transfer and sync
passed on Chromium, Chrome and WebKit. The six additional checks covered
the cross-tab handoff and guest fallback with Clerk and local storage
blocked on all three. Before the fix, the sign-in page tried to clear a
selection even if browser storage was inaccessible. A separate rerun with
all three storage APIs disabled started and skipped the lesson through
that fallback in Chromium and WebKit.

Railway Dev served `dd3933a8` with both homepage launch groups. The
release probe started, skipped and replayed the guest lesson without
account traffic. Direct play and the device test retained worker
isolation. A fresh 1,272-byte guest export from the original host
round-tripped unchanged on Dev. Firefox and Edge passed the two-device
conflict and restore test on Boat.

Chrome and WebKit loaded the Dev sign-in form with email, Google and
GitHub. Both social buttons reached their expected HTTPS authorization
requests, intercepted before provider login. Clerk challenged the
automated Dev registration before email verification. There was no
signed-in test pilot, save or pending file deletion. A complete live
registration redirect still needs a human test or a short-lived
[Clerk testing token](https://clerk.com/docs/guides/development/testing/overview#testing-tokens).

The [follow-up review](../../../reviews/LOG.md) ran on Boat `bx_86hfpruz`.
Before the correction the interrupted guest test returned `replay`
instead of `offer`. The corrected build passed all 2,297 unit tests with
disposable PostgreSQL, including the new interruption and independent
flight cases. All 15 first-flight checks passed on Chromium, Chrome and
WebKit. They covered reloading at Scan, starting again, skipping and
replaying. With Clerk blocked, each browser reached the survey prompt
and skipped the lesson with all three browser storage APIs denied
across navigation.

## Earth Return

In Railway Dev at `d8edcae4`, choosing **Abort → Restart** after transfer
opened the homepage. The menu link also pointed to `/#flights`.
Preparing and cancelling before transfer still returned to the same orbit.
The end screen now keeps the game path for both actions.

Boat `bx_4bzc9tba` reproduced the wrong link before the change. Run
`node tests/m4-controls/press.mjs` to exercise both exits on `/play` and
the original Railway root. Chromium and WebKit passed. The build, notices,
five control unit tests and all 12 homepage, notice and return checks on
Chromium, Chrome and WebKit passed. In a Chrome guest flight, aborting after
transfer and choosing **Return to menu** reopened Flights at `/play`.

The 390 × 844 Chromium journey in `tests/m4-flight/journey.ts` passed on
software WebGL2. The ship rested on the gear for 120 ticks, lifted the
pads 5.002 m clear and finished at 20.023 m with 4,058 kg of fuel.
**Close → Restart** opened a new flight and Earth Return was available
again. This was a mobile viewport test on Linux.

Boat `bx_wde34thr` reproduced the [root query issue](../../../reviews/LOG.md)
on Dev. Starting from `/?sound=check&x=1`, the old menu link was
`/#flights` and restarting loaded the homepage. The corrected controls
and transfer recovery kept the query in Chromium and WebKit, including
encoded and repeated values. All 15 browser checks passed on Chromium,
Chrome and WebKit, including entering a fresh orbit from that URL.
Formatting, lint, the build, notices and 90 targeted unit tests passed.

## Flight input and sound checks

The input checks on `a60f7823` opened the introduction and waited for a
flight. Boat `bx_jetsuh4e` reproduced the timeout with the unmodified
Escape test. The shared sound helper now opens `/play` and appends the
optional sound query there. The dedicated sound, graphics and device
checks keep their root URLs.

All 11 affected cases and the eight subsequent planner checks passed
with the original assertions and timeouts. The existing WebKit skip
covers simultaneous touches through Chromium's DevTools protocol.
The build, notices, type checks, lint and formatting passed.

## Parallel checks

On `bx_2kufp79f`, the sorted Playwright inventories matched exactly.
The Chromium job includes HTTP (148 cases together). Chrome and WebKit
each have 142, for all 432 cases in 41 files. Each input job has six
cases. All 265 CI and firewall tests passed before the launcher was
retired. The installer retry and the negative cases for `verify` remain.

The release job still installs all five browsers. Each browser job runs
the same pinned checkout, toolchain, frozen install and build.
The final job runs without a checkout. It checks the five dependency
results, including each matrix's combined result. Look for failure
artifacts by job and browser, then run ID and attempt.

After the first [parallel run](../../../reviews/LOG.md#20-december-2026--parallel-checks),
the owner chose to keep Socket's GitHub checks and remove the firewall
launcher. Dev and production now have `RAILPACK_INSTALL_CMD` set to
`pnpm install --frozen-lockfile`. Both values were verified without
restarting either service. The account and storage switches were unchanged.

On `bx_h6xjc8ha` the direct frozen install, formatting, lint, type checks,
production build, notices and host packaging passed. All 233 unit test files
passed with 2,051 cases and three optional skips for PostgreSQL, Earth data
and the correction sweep. The four browser jobs use the same locked setup.

## Remaining release checks

Use the [Railway and Clerk setup guide](../../../ops/PLAYER-ACCOUNTS.md).
Keep development and production users and storage separate.

The owner set both Clerk variables in the production game service.
The rebuild of the old static revision `b8172eb3` stopped at Railpack
preparation with no start command. The existing deployment kept serving
both public addresses. The candidate has a Node start command.
The first rollout uses `TGU_GUEST_ONLY=true` and `TGU_CHECK_STORAGE=true`.
With the guest override enabled in a local production fixture, 16 requests
across both hostnames confirmed the guest routes and absence of account
and save endpoints. The pre-deploy check still tested storage when
explicitly requested. The 38 host and cloud tests passed again.
Verify both guest origins after the required GitHub checks and Railway
deployment. Set both switches to `false` after the storage check.
Add the two public links to Google's Branding settings once they are live.

The owner completed development sign-in. The automated two-device tests
use locally signed session tokens. Linux WebKit kept shared memory with
the stricter embedder policy. It blocked some Clerk Protect probes in the
game document during the expired-session check. Verify sign-in and
returning sessions in Safari during staging.

Verify a real restore on another device. The owner configured Google and
GitHub in Clerk production. Test the separate production webhook.
Verify each complete sign-in on the deployed domain. Keep the old
Railway address available for exports.

## Production verification

PR #14 merged after 18 passing checks at `d45b608c`. All nine push
checks on `ee964db0a5ebbc6ac8e087ed9b0b8cf7731c122a` passed. The app
tree at the two commits was identical. Railway skipped the automatic
deployment. The first direct deployment of the merge served the guest
game, but the deployment manifest lacked the storage command. Restored
the pre-deploy command and the 120 second health check on `/health` in
the service settings. The guest deployment `53ea28cf` and account
deployment `c001a27a` each logged a successful private test write, read
and removal. Both feature switches now read false. Dev still uses its
own credentials and test storage.

On Boat, `tools/check-railway.ts` passed against both origins before and
after activation, including the deployed SHA, isolated workers, cache
policy, the first orbit, skip and replay. The canonical save list returned
401 without a session. The original Railway address served the local game
and returned 404 for accounts and saves. Chromium followed sign-in from
the homepage and found the email field and both provider buttons. The
guest action on that page reached the first orbit briefing. The deployed
Clerk deletion endpoint rejected an unsigned empty request with 401.

The public checks did not use a real identity. The owner can verify a
Google or GitHub login, recover a real flight on a second device, and
confirm an actual signed deletion event in Clerk. The public branding
links are [About](https://thegreatunknown.space/about.html) and
[Privacy](https://thegreatunknown.space/privacy.html). Native Safari
evidence remains with the owner. Railway's automatic deployment may
still skip future revisions. Inspect each rollout by its served SHA.
