# Pilot accounts on Railway

The current game runs at [thegreatunknown.space](https://thegreatunknown.space).
Keep [the original Railway URL](https://thegreatunknown.up.railway.app)
connected for players exporting earlier guest saves. Cloudflare hosts the
DNS records. Both names point to one regular Railway service on port 8080.

## Before enabling accounts

The game runs in guest mode with no backing services. The optional account
deployment needs a Clerk instance, PostgreSQL and a private Railway bucket.
Obtain the owner's approval for new paid resources. Use separate resources
and a Clerk development instance for a staging test. Never give the test
runner production database or bucket credentials.

1. Configure email verification codes, Google and GitHub on Clerk. Check
   whether passwords should also be enabled. Clerk supplies shared credentials
   for development. For production, finish [domain verification](https://clerk.com/docs/guides/development/deployment/production),
   register the [Google](https://clerk.com/docs/guides/configure/auth-strategies/social-connections/google)
   and [GitHub](https://clerk.com/docs/guides/configure/auth-strategies/social-connections/github)
   connections with the callback URLs Clerk supplies, and put OAuth secrets
   directly in Clerk. Use the game's exact HTTPS origin for the production app.
2. Use Railway's Node 24 [Railpack build](https://railpack.com/languages/node/).
   Set `RAILPACK_NO_SPA=true` to retain the Node runtime and the release
   inventory. On both Dev and production set the
   [install command](https://docs.railway.com/builds/build-configuration)
   `RAILPACK_INSTALL_CMD` to `pnpm install --frozen-lockfile`.
   The tracked [Railway config](../railway.json) builds with `pnpm run build`,
   verifies private storage and starts `node tools/cloud/server.ts`.
   Keep `dist`, `artifacts/w10/release.json`,
   runtime dependencies, `tools` and `src/core` together. The app listens
   on Railway's `PORT`. Set the HTTP healthcheck to `/health`.
   For staging, use the project's `Dev` environment. Keep its app, bucket
   and database separate and scope the source branch to that service.
   The [pre-deploy command](https://docs.railway.com/deployments/pre-deploy-command)
   writes a unique synthetic save, reads it back and retires it. With
   accounts disabled, set `TGU_CHECK_STORAGE=true` only for an initial
   storage check. Set it to `false` or leave it unset for normal operation
   and rollback.
3. Add reference variables in the game service for PostgreSQL and the
   [private bucket](https://docs.railway.com/storage-buckets). Use the
   private network database URL. Keep secrets out of `VITE_*`, site HTML,
   repositories, screenshots and logs. The runtime reads the following names.

| Variable | Use |
| --- | --- |
| `TGU_ORIGIN` | `https://thegreatunknown.space` without a trailing slash in production. Use the actual staging origin for tests. |
| `TGU_LEGACY_HOST` | `thegreatunknown.up.railway.app` for guest exports. The two production hosts are also built in. |
| `CLERK_PUBLISHABLE_KEY` | The matching `pk_live_` public key for production. With no key the game runs in guest mode. |
| `TGU_GUEST_ONLY` | Set to `true` to keep credentials in Railway while disabling all account routes. Set to `false` to enable a configured instance. |
| `DATABASE_URL` | Reference the database service. The role needs table and index creation and access to the save tables. |
| `ENDPOINT`, `REGION`, `BUCKET` | Base HTTPS endpoint, region and name from Railway's bucket credentials tab. |
| `ACCESS_KEY_ID`, `SECRET_ACCESS_KEY` | References to the bucket's read/write credentials. |
| `TGU_BUCKET_PATH_STYLE` | Leave unset for virtual-hosted buckets. Use `true` only if the bucket requires path-style addressing. |
| `CLERK_WEBHOOK_SIGNING_SECRET` | Signing secret for the Clerk account deletion endpoint below. |

4. In the matching Clerk instance, [create a webhook](https://clerk.com/docs/guides/development/webhooks/syncing)
   for `user.deleted` at `https://thegreatunknown.space/api/clerk` or the
   corresponding staging address. Store its signing secret directly in the
   game service. Configure the live publishable key and webhook secret
   together. The service rejects a live key without the deletion secret.
   In development the endpoint stays disabled until the secret is set.
   Test the endpoint before inviting players. The app needs no Clerk API
   secret for sign-in or session verification.
5. Keep `/`, `/play` and `/account` uncached. Honor `no-store` on the API.
   Check any CDN or proxy rules for authorization headers, conditional PUTs,
   request size limits and redirects. Only versioned public assets should
   be immutable. The separate account document hosts Clerk's interactive
   UI. Game pages retain cross-origin isolation.
6. On the first production deployment set `TGU_GUEST_ONLY=true` and
   `TGU_CHECK_STORAGE=true`. Verify the private storage check and both
   guest origins. Set both flags to `false` together to activate Clerk.
   Check the canonical origin again with the production issuer and confirm
   the original Railway address remains guest-only.

### Check the runtime separately on Boat

After a successful build, verify the service in a clean directory with
only production dependencies. Use a fresh Boat fork with a finite lease
and test credentials only. The inventory check runs both before copying
and when the server starts. With no account variables the server accepts
requests for `http://127.0.0.1:4173` and `http://localhost:4173`.

```bash
set -e
stage=$(mktemp -d)
node tools/host-build.ts "$stage"
mkdir -p "$stage/tools/cloud" "$stage/src/core"
cp package.json pnpm-lock.yaml pnpm-workspace.yaml LICENSE CREDITS.md "$stage/"
cp tools/cloud/*.ts "$stage/tools/cloud/"
cp tools/{host,host-build,server-policy}.ts "$stage/tools/"
cp src/core/{cloudProtocol,crash}.ts "$stage/src/core/"
cd "$stage"
pnpm install --prod --frozen-lockfile
pnpm start
```

## Google sign-in branding

After verifying both public pages on the production host, use these
fields in Google Auth Platform under Branding.

| Field | Value |
| --- | --- |
| App name | The Great Unknown |
| Application home page | `https://thegreatunknown.space/` |
| Application privacy policy link | `https://thegreatunknown.space/privacy.html` |
| Authorized domain | `thegreatunknown.space` |

The public notice links directly to the developer's support inbox.
Keep it monitored and keep the Google support contact current. Check the [brand verification
requirements](https://developers.google.com/identity/verification/authentication-verification)
and verify ownership of the domain. After Google approves a branding
change, publish the approved branding. The OAuth client keeps the game
origin and Clerk's exact callback URL. Neither field takes an information
page URL.

## Optional crash reporting

Set `SENTRY_DSN` on the Railway **game service** to the HTTPS browser
DSN for the intended Sentry project. Use the hosted public key URL.
No API key, organization token or upload credential is needed. Never
copy the production setting into Dev. Remove the variable and redeploy
to turn reporting off. An invalid address leaves reporting disabled.

Check the project's IP address and data scrubbing settings before
collecting events. Browser reports go directly to the project. A
provider can see the network address of an incoming request even when
the event has no account details. See [Sentry's data scrubbing
settings](https://docs.sentry.io/security-legal-pii/scrubbing/server-side-scrubbing/)
and [retention periods](https://docs.sentry.io/security-legal-pii/security/data-retention-periods/).
The game sends a broad error class, release and code locations. It
discards messages, account data, page URLs and save payloads. There
are no automatic sessions, replays, breadcrumbs or performance traces.

To exercise faults, run the `tests/e2e/crash.spec.ts` tests against
a local build on Boat. They intercept a synthetic project. Never
trigger a deliberate production crash to check a deployment.

## Verify a release

On Boat, use `node tools/check-railway.ts <https-origin> <full-commit>`
with Chrome available. On a host with accounts enabled, append the
Clerk Frontend API origin (HTTPS, no trailing slash) as the third argument.
Prefix the command with `TGU_EXPECT_REPORTING=1` when checking the
custom domain with reporting enabled. The probe checks the configured
origin, verifies isolation and blocks outbound reports. Leave the
flag unset for Dev or any host without reporting.
On the new homepage the probe follows the guest link, starts the lesson,
skips it and replays it without contacting the account service. On both
hosts it also checks direct flight, the device test, worker isolation on
HTTP 200 and 304, the healthcheck and access to the private API.

- Open both URLs in a fresh browser. The older host should open a guest
  flight, with exports and imports. The new homepage should offer guest
  play without fetching the game or Clerk. Only the configured origin
  should offer **Sign in** in the header and **Get started** in both
  launch groups. Check the `/play` shortcut.
  Check that `/?selftest` neither opens saves nor sends results.
- On the test instance, switch between sign-in and registration with an
  email entered. Check that the address stays filled and the URL stays
  on `/account`. Complete registration. On **Welcome aboard**, check the
  pilot and cloud save notice and choose **Start tutorial**. Verify the
  highlighted Scan control and try **Skip** and **Replay lesson**.
  Verify **Fly on my own** starts free flight. Ordinary sign-in should
  offer **Continue to flight** without repeating setup. Check both homepage
  launch groups on the way back in.
- In a fresh browser choose **Play as guest**. Check that **Your first
  orbit** offers **Start tutorial** and **Fly on my own** without
  loading Clerk or requesting saves. Reload at several points in the
  lesson. Before a survey, check that **Start lesson** is available.
  After a survey, **Resume lesson** should lead to collection. Once the
  sample is aboard, **Open Orbit** should lead to planning. Try **Review
  saved burn** for a matching unarmed manoeuvre with time to spare.
  Verify that reloading never arms the engine.
  After skipping, completing or choosing **Fly on my own**, return through
  the homepage and verify that the briefing no longer blocks flight.
- Fly in each guest mode, change targets and export a JSON backup.
  Scan a world, hide the tab and reload. Verify the scan resumes without a
  prompt. Reopen the homepage and use **Continue playing** to check it.
  Confirm no account API requests were made while flying as a guest.
- On **Welcome aboard**, choose **Transfer browser flights**. Verify all
  three flights reached the same account and the guest originals remain
  available. Use **Continue playing** to resume the newest flight. Repeat
  from account settings and check for duplicates. Verify
  that a different account flight requires confirmation. Inspect status
  codes only. Start flying and check for **Cloud up to date** after the
  device autosave.
- On another device, sign in and continue the cloud flight. Verify its
  seed, time and journal. Interrupt a connection, fly on each device and
  reconnect. Both copies should be offered. Try an earlier cloud version
  and the previous local copy. Sign out and verify the guest save remains.
- If the service loses a previously acknowledged cloud slot, check the
  storage configuration and backups first. An empty history does not cause
  an automatic upload. After recovery a player can choose **Create cloud
  copy** for a queued device save. The server accepts this request only
  when no other device has recreated that slot.
- In development, open **Account → Manage account** or **Flights →
  Account & saves → Manage account**. The game should stay paused in its
  tab. With a disposable staging user and a test save, choose **Security
  → Delete account**. Verify HTTP 204 on the signed event, disappearance of
  its listed saves and removal of private files. For a delivery check
  without a test account use **Testing → Send Example** for `user.deleted`
  in the corresponding Clerk endpoint.
  Keep failed deliveries available for retry in Clerk. Never post raw
  webhook payloads or Authorization headers.
- For automated checks on Boat, build first and run `pnpm test`, then
  `pnpm run test:e2e -- tests/e2e/flight-cloud.spec.ts tests/e2e/flight-sync.spec.ts`.
  Set `TGU_TEST_DATABASE_URL` to a disposable PostgreSQL database to exercise
  the real catalog. Without it the tests use an in-memory catalog. Browser
  tests use synthetic users and signed local session fixtures. The S3
  transport test uses a loopback HTTP fixture.

## What stays on each system

- The browser retains guest and account saves in different IndexedDB
  databases. Guest flights stay local until the player chooses to transfer
  them. The transfer leaves the original guest copies in the browser.
  The game stores a local profile selection for offline play. Sign-out
  clears that selection. Local copies can persist on shared devices.
  Export needed saves before clearing site data.
- Clerk manages identity and credentials. The save API [verifies the
  session](https://clerk.com/docs/guides/sessions/manual-jwt-verification)
  with the instance's public keys, checks the origin and scopes rows to
  the issuer and user. PostgreSQL stores identifiers, hashes, sizes, seed,
  simulation time and save timestamps. The private bucket stores compressed
  archive bytes, including the flight journal and custom discovery names.
- A pilot autosave updates the local slot and queue together. A failed upload retries
  while the game is open or the next time that account opens. Offline saving
  requires a loaded game and working browser storage. No background worker
  downloads a full game for offline startup.
- The database retains three cloud versions per mode. Each archive is
  bounded at 128 MiB before compression. Monitor storage, database memory
  and network usage. Each service process reserves twice the size of every
  save in transit as it arrives, at least 4 MiB each and up to 1 GiB in
  total. That is up to 256 small saves at once. One player can have four
  transfers and 256 MiB of that. Past a limit the player's device keeps the
  save and retries later. Sending a save to or from the player's device may
  take two minutes. Each player has 90 requests and 384 MiB of combined save
  traffic per minute.
  The process-local limits reset on restart.
- Release the client and server together. When transferring a backup,
  the browser uses `PUT /api/saves/{mode}/earlier` with the current head
  and ordered history. An older server can accept the current flight but
  cannot store these backups. Retry the transfer once both are updated.
  A backup older than all three retained versions stays in the browser.
  **Preserved copies** are local export files. The transfer result
  explains how to find them. Sign out on the original browser to export
  a guest copy. The signed-in pilot has a separate list.
- The first database operation creates `tgu_save_slots`, `tgu_save_garbage`
  and `tgu_retired_accounts`. A minute timer removes up to 32 expired
  objects. Unpublished uploads and displaced versions get one hour of
  grace. A verified deletion removes metadata immediately, queues the live
  objects for removal and keeps a short-lived fingerprint for one hour to
  prevent a late upload from recreating a deleted account. Check database
  and bucket backup policies separately.

## Recovery

If account rollout fails, set `TGU_GUEST_ONLY=true` and
`TGU_CHECK_STORAGE=false` and redeploy the same build for guest play.
Keep the keys, original host, database and bucket.
Account saves remain in their own namespace and reappear when the same
issuer and origin are restored. Restore database metadata and bucket
objects together. Verify the hashes before trusting recovered saves.
Storage cleanup and webhook handling are inactive while the cloud service
is disabled. Check for failed Clerk deliveries and retry them on recovery.
