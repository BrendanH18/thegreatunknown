# CR-1 · Public privacy notice

December 21, 2026 · based on `e633e2bf` · Boat `bx_nm6q85ax`

The owner’s direct support link is on the privacy page only. The tests
check both homepage paths for email addresses and mail links, follow the
privacy and contact links with JavaScript disabled, and keep the local
request allowlist. The policy links to the six providers without loading
their content. All CSS changes are scoped to the policy.

## What I verified

- [Account selection](../../../../src/cloud/clerk.ts), [profile management](../../../../src/cloud/account.ts),
  the [account panel](../../../../src/ui/flightCloud.ts) and [JSON export](../../../../src/ui/flightMenu.ts)
  distinguish device copies, guest imports, sign-out and account deletion.
  [Interfaces](../../../../INTERFACES.md) describe v7 save contents and location links.
- [Session verification](../../../../tools/cloud/auth.ts) and the [save API](../../../../tools/cloud/api.ts)
  check the signed session, player and origin. The [base policy](../../../../tools/server-policy.ts)
  and [account policy](../../../../tools/cloud/server.ts) permit external Clerk code for
  accounts and disallow inline scripts on the flight page.
- [Storage](../../../../tools/cloud/storage.ts) retains three versions per mode.
  A [signed Clerk deletion](../../../../tools/cloud/deletion.ts) triggers a
  [database transaction](../../../../tools/cloud/railway.ts) that removes the
  index entries and queues private files. The account ID fingerprint expires
  after one hour. Cleanup removes expired rows and files asynchronously.
  The [Dev deletion record](../../../../PROGRESS.md#2026-12-20--player-accounts-and-cloud-saves)
  documents the signed event and removal of three objects.

## Provider references

- The [Railway log window](https://docs.railway.com/observability/logs),
  [Clerk dashboard history](https://clerk.com/docs/guides/dashboard/logs/overview)
  and [Sentry error retention](https://docs.sentry.io/security-legal-pii/security/data-retention-periods/)
  depend on plan. The page uses published examples. Log visibility does
  not guarantee erasure. See [Railway backups](https://docs.railway.com/volumes/backups)
  and [Sentry backup expiry](https://sentry.io/security/).
- See Clerk’s [cookies](https://clerk.com/docs/guides/how-clerk-works/cookies)
  and [session checks](https://clerk.com/docs/guides/sessions/manual-jwt-verification),
  plus the revocation guides for [Google](https://support.google.com/accounts/answer/13533235?hl=en)
  and [GitHub](https://docs.github.com/en/apps/oauth-apps/using-oauth-apps/reviewing-your-authorized-oauth-apps).
- Checked the privacy links for [Clerk](https://clerk.com/legal/privacy),
  [Google](https://policies.google.com/privacy), [GitHub](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement),
  [Railway](https://railway.com/legal/privacy), [Cloudflare](https://www.cloudflare.com/privacypolicy/)
  and [Sentry](https://sentry.io/privacy/).

## Checks on Boat

- `pnpm run build` passed, including the three TypeScript checks. Vite
  warned about large chunks. ESLint on the spec and Prettier on all three
  edited web and test files passed.
- `pnpm exec vitest run tests/cloud.test.ts` passed 24 checks, including
  signed deletion handling. The PostgreSQL retirement race case skipped
  because the sandbox had no test database.
- `pnpm exec playwright test tests/e2e/notices.spec.ts tests/e2e/indexing.spec.ts --workers=1`
  passed all 12 cases across Chromium, Chrome and WebKit in two runs.
  Chromium used `TGU_CLOUD_EVIDENCE=artifacts/expansion/errors/privacy`.
  I checked the full-page screenshots at 1200 × 860 and 360 × 740.
  Both show readable links and text without clipping or overlap. The
  ignored files in this checkout are
  `artifacts/expansion/errors/privacy/privacy-1200.png` and
  `artifacts/expansion/errors/privacy/privacy-360.png`.

## Integration limits

The task card supplies the production backup status and the intended
Sentry fields. This checkout has no Sentry integration. Verify the combined
browser and server reports before enabling them. The lead owns the other
checks, including the old blanket mail link rejection in
`tools/check-railway.ts`, and the tracked contact guidance.
No live account, production configuration or published site was accessed.
