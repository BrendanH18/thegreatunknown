# Player accounts and cloud saves

20 December 2026. Work in the current checkout with the existing Railway
service and optional Clerk accounts. The first Boat fork is `bx_3e8rp788`.
The owner also offered RunPod for this task. No GPU is needed here.

* Preserve manual guest saves, recovery and offline progress. No player
  data leaves the device until the player chooses an account and a save.
* Use a private save API on the game origin. Derive ownership from the
  authenticated session, protect against stale writes and isolate devices,
  accounts and modes. Keep the original guest slot available.
* Test sign-in boundaries, migration, a return on a second device, loss of
  connectivity, stale writes and restores. Check desktop and mobile layouts.
* Attach the owner-approved domain `thegreatunknown.space` to the current
  Railway service. Keep the old URL active. The owner controls Cloudflare DNS.
  Record setup and outstanding checks in [the handoff](player-accounts/HANDOFF.md).

The owner approved provisioning Railway PostgreSQL, a private bucket and
deploying after staging tests on 20 December. Use Boat `bx_6jex46cb` for
the integrated candidate. Bring forward the worker isolation fixes on
the current public game. Use the owner's empty `Dev` environment in the
same project and remove temporary resources after verification.

Use Boat `bx_znw29bch` for the upload memory correction. Verify an
interrupted body, the maximum-size transfer and rejection above the cap.

Use Boat `bx_w2vv95ja` for the public game description, privacy notice
and clearer cloud status after a manual save. Keep the game entry point
and the guest save flow intact.

The owner subsequently requested a public landing page, an accounts menu
in the main dashboard and a clear path to account deletion. The homepage
agent owns `public/about.html`, `public/home.css`, dedicated homepage
artwork and `tasks/ops/player-accounts/homepage/` on Boat `bx_8wc7c8ng`.
The lead owns routing, dashboard, account flow, release integration and
all other files on `bx_w2vv95ja`. Continue to support guest flights.
