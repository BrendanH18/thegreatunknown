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

Use Boat `bx_h2hd282a` to verify the review findings on downloads, temporary
signing-key outages, refreshed save lists and sign-out with a stale device
selection. Exercise failure and recovery using isolated fixtures.

The owner likes the opening of the homepage and asked Fable to review
the prominence of save options in the game pitch. Review the existing
desktop and mobile captures and propose changes. The review checkout
is read-only with a separate Boat lease on `bx_854r9u6b`.

The owner also wants onboarding and a hands-on tutorial for new account
holders. Continue on `bx_h2hd282a`. Cover account creation, entering
the lesson, flying independently, skipping, completion and replay. Keep
guest and returning pilot flows intact and verify keyboard and touch.

The owner approved Fable's design direction with sign-in as the primary
action for new players. Keep the opening and the guest path. On the same
Boat lease, show real gameplay below the opening, including an Observatory
view. Compact the modes, replace the saves band with a final chance to
play and test every account state at both sets of links.

On the same lease, extend the first orbit briefing to new guests who
choose play from the public page or account screen. Keep it optional,
respect existing local flights and verify no account service is needed.

Use Boat `bx_86hfpruz` for the follow-up review of guest lesson
persistence. Check an interrupted start, storage denial across navigation
and the documented limit on detecting older guest archives.

Use Boat `bx_4bzc9tba` to check Earth Return after the homepage change.
Keep Restart and Return to menu on the flight route and preserve the
original Railway root for guest flights.

Use Boat `bx_wde34thr` to verify the follow-up on Earth Return links.
Keep the game query across restart, menu and fresh orbit navigation.

Use Boat `bx_jetsuh4e` to reproduce the CI failure in the shared sound
and input fixture. Exercise flight input and audio on the game route
and keep the dedicated diagnostic pages available at the root.

Use Boat `bx_2kufp79f` for the owner's request to parallelize public CI.
Keep all the release checks, preserve the required `verify` result and
compare the Playwright inventories before and after the split.
The independent workflow review has a separate lease on `bx_s3vng622`.

Use `bx_h6xjc8ha` to remove the firewall launcher at the owner's request.
Check direct package installs in the parallel jobs and the Railway game
services. Preserve Socket's GitHub reports and the locked dependencies.
Use `bx_3xcw5e5u` for Opus to check the revised workflow independently.
