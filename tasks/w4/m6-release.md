# M6 · Calculate reviewable lunar manoeuvres from the current Sol flight

- **Branch** `feat/w4/m6-release` from `4cc0372a387503c111174bea3b03befe1a33c7eb` on feat/ops/m5-release. This is the integrated M5 review candidate. The lead will carry any M5 corrections before M6 review.
- **Worktree** W4's separate T3 checkout on pi5.
- **Run on** bx_958myym6 with a finite lease for W4 alone. Confirm identity, uptime and remaining time before work. Use Boat for all installs, tests and other project execution. Use sfw inside the VM and the frozen lock.
- **Owns** src/physics/lunarPlan.ts and internal lunarPlan*.ts, tests/m6-lunar-plan. Include tasks/w4/m6-release/HANDOFF.md.
- **Do not touch** other owners' paths, shared docs, other working copies, main, hosting or paid services. Request additional paths or contract changes from the lead.
- **Interfaces** Follow the M6 section of INTERFACES.md on the coordination branch, the release contracts and the art and UX direction in docs/ART_DIRECTION.md. Read the release plan, progress and decisions. Ship through the ordinary game entry.

Use the successful three-burn Sol flight in README and the tested lower-orbit manoeuvre of 9a9172cd:tests/journey/lunar-survey/{orbit.ts,moon.pw.ts}. Supply optional calculations for the stock launch window, correction, Moon capture and lowering for sample collection. Keep math in SI with the same TDB clock, Burn directions, finite-thrust model and regular forecast. Label fixed starts and assumptions in the result. Never give stale commands, a guaranteed safe route or an arbitrary injection after manual burns. Distinguish the selected target, orbital state, time window, propulsion and relevant starting conditions. Ordinary flight with a changed orbit needs honest manual planning advice. Cover real coasts, expired opportunities and a displaced start. Test true capture and an orbit with attainable sample altitude, no change to dynamics.
Export lunarPlan(session: Session): { title: string; detail: string; burn?: Burn } | null via src/physics/lunarPlan.ts. A Burn has absolute time. Called on demand only from W6's paused editor. Return null when unrelated to this route. Keep stable, concise player wording. Tell W6 and lead the expected first values, milestones, timing limits and first usable source pin early. No changes to planner, controls or progression.

## Done

Publish a first usable private source revision promptly for integration. Prove the real player action or state transition and an important failure or cancellation path. Add focused regression coverage, check types, lint and formatting. Supply native-size screenshots for UI work and measured evidence for performance work. Record exact changes, commands, verification, the first failures and remaining gaps in the handoff. Use representative screens and focused runs. Leave the release suites, public host and independent Opus 5.5 High review to the lead.

Use a fresh detached Boat checkout or a clean existing checkout without discarding any earlier evidence. Preserve outputs under the home directory. Transfer no files except a selected packet explicitly cleared by the lead after a quiet minute. Stop your assigned VM exactly when done and check the final snapshot. Notify the lead of a problem promptly and include a final private revision and idle state.
