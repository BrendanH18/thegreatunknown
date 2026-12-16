# M6 · Let a pilot use a reviewed Moon burn suggestion in Orbit

- **Branch** `feat/w6/m6-release` from `4cc0372a387503c111174bea3b03befe1a33c7eb` on feat/ops/m5-release. This is the integrated M5 review candidate. The lead will carry any M5 corrections before M6 review.
- **Worktree** W6's separate T3 checkout on pi5.
- **Run on** bx_mxp8n42m with a finite lease for W6 alone. Confirm identity, uptime and remaining time before work. Use Boat for all installs, tests and other project execution. Use sfw inside the VM and the frozen lock.
- **Owns** src/ui/{orbit.ts,orbit.css,lunarDraft.ts}, tests/m6-moon. Include tasks/w6/m6-release/HANDOFF.md.
- **Do not touch** other owners' paths, shared docs, other working copies, main, hosting or paid services. Request additional paths or contract changes from the lead.
- **Interfaces** Follow the M6 section of INTERFACES.md on the coordination branch, the release contracts and the art and UX direction in docs/ART_DIRECTION.md. Read the release plan, progress and decisions. Ship through the ordinary game entry.

Integrate W4's lunarPlan(session: Session): { title: string; detail: string; burn?: Burn } | null from src/physics/lunarPlan.ts into the normal orbit editor. Supply an opt-in compact Moon course cue when relevant. Explain the physics, the fixed start and the next action. A single explicit control can fill an editable draft only, without adding, arming, paying, changing time, targeting or moving the ship. Require the ordinary Add burn, forecast and Execute next burn and allow cancellation. Never replace a dirty draft or existing nodes. Hide the helper for unrelated flights. Retain the tutorial and current control labels and support touch. Verify the real flight from fresh Sol by selecting Moon, using the editor, coasting, paying actual finite burns and reaching bound lunar orbit. Exercise the lowering/collection route with W4 when available, preserving real map steps. Adapt tests/lunar and the proven 9a9172cd:tests/journey/lunar-survey pilot to the new control. No hidden cheats. Keep the actual ordinary-flight browser proof as a reproducible standalone test. Supply source and selectors early to the lead and W4.

## Done

Publish a first usable private source revision promptly for integration. Prove the real player action or state transition and an important failure or cancellation path. Add focused regression coverage, check types, lint and formatting. Supply native-size screenshots for UI work and measured evidence for performance work. Record exact changes, commands, verification, the first failures and remaining gaps in the handoff. Use representative screens and focused runs. Leave the release suites, public host and independent Opus 5.5 High review to the lead.

Use a fresh detached Boat checkout or a clean existing checkout without discarding any earlier evidence. Preserve outputs under the home directory. Transfer no files except a selected packet explicitly cleared by the lead after a quiet minute. Stop your assigned VM exactly when done and check the final snapshot. Notify the lead of a problem promptly and include a final private revision and idle state.
