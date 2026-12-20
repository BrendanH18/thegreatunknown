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
  Leave production deployments and paid resources unchanged. Record setup and
  outstanding integration checks in [the handoff](player-accounts/HANDOFF.md).
