# M6 · Make scanning and collecting clear in the live cockpit and chase view

- **Branch** `feat/w2/m6-release` from `4cc0372a387503c111174bea3b03befe1a33c7eb` on feat/ops/m5-release. This is the integrated M5 review candidate. The lead will carry any M5 corrections before M6 review.
- **Worktree** W2's separate T3 checkout on pi5.
- **Run on** bx_xssgn86s with a finite lease for W2 alone. Confirm identity, uptime and remaining time before work. Use Boat for all installs, tests and other project execution. Use sfw inside the VM and the frozen lock.
- **Owns** src/ui/{index.ts,glass.ts,surveyReadout.ts,surveyReadout.css}, tests/m6-readout. Include tasks/w2/m6-release/HANDOFF.md.
- **Do not touch** other owners' paths, shared docs, other working copies, main, hosting or paid services. Request additional paths or contract changes from the lead.
- **Interfaces** Follow the M6 section of INTERFACES.md on the coordination branch, the release contracts and the art and UX direction in docs/ART_DIRECTION.md. Read the release plan, progress and decisions. Ship through the ordinary game entry.

Make the existing target area explain scanning and sampling at a glance. Reuse its space. Distinguish distance to centre from height over the selected mean radius, the actual range for the next action and the progress of an active scan. Preserve the labels and accessible interactions, Frame target, Inspect and the known temperature reading. Add refined subtle non-colour-only progress feedback, reduced motion and colour-safe contrast. Do not add a panel over the ship. Respect compact hit areas and the lesson or sound control. W9 will enable the existing speaker offer by default. Work from the committed Session and existing range / relative-state conventions, including near the Moon and on generated planets, no change to game range, camera motion, panel routing or stored values. Avoid per-frame allocation or layout reading. Exercise the ordinary game at desktop and compact portrait plus a short landscape. Check misdirected taps and stale scan or collect. Supply the actual player captures for the strongest two views.

## Done

Publish a first usable private source revision promptly for integration. Prove the real player action or state transition and an important failure or cancellation path. Add focused regression coverage, check types, lint and formatting. Supply native-size screenshots for UI work and measured evidence for performance work. Record exact changes, commands, verification, the first failures and remaining gaps in the handoff. Use representative screens and focused runs. Leave the release suites, public host and independent Opus 5.5 High review to the lead.

Use a fresh detached Boat checkout or a clean existing checkout without discarding any earlier evidence. Preserve outputs under the home directory. Transfer no files except a selected packet explicitly cleared by the lead after a quiet minute. Stop your assigned VM exactly when done and check the final snapshot. Notify the lead of a problem promptly and include a final private revision and idle state.
