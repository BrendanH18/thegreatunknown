# M6 · Give the pilot a reliable survey guide at their current flight

- **Branch** `feat/w1/m6-release` from `4cc0372a387503c111174bea3b03befe1a33c7eb` on feat/ops/m5-release. This is the integrated M5 review candidate. The lead will carry any M5 corrections before M6 review.
- **Worktree** W1's separate T3 checkout on pi5.
- **Run on** bx_5zmzfgae with a finite lease for W1 alone. Confirm identity, uptime and remaining time before work. Use Boat for all installs, tests and other project execution. Use sfw inside the VM and the frozen lock.
- **Owns** src/flight/{journeyPanels,surveyGuide,lesson}.ts, tests/m6-guide. Include tasks/w1/m6-release/HANDOFF.md.
- **Do not touch** other owners' paths, shared docs, other working copies, main, hosting or paid services. Request additional paths or contract changes from the lead.
- **Interfaces** Follow the M6 section of INTERFACES.md on the coordination branch, the release contracts and the art and UX direction in docs/ART_DIRECTION.md. Read the release plan, progress and decisions. Ship through the ordinary game entry.

Integrate the live survey guidance adapter in 9a9172cd (I205), taking only the relevant changes into the current journey. Preserve M5 companion resolution, eligibility, recovery, Sandbox service and the M4 return. Read the committed view just before entering Flights. Revalidate at display. Withhold stale advice, handle a scan at zero progress, panel replacement and hidden or disposed owners, including load/revisit. A flight paused before Flights must stay paused afterwards. Stop offering the Earth lesson from another system. No auto-navigation, purchases or progress flags.
W7 exports campaignHint with its existing input and SurveyHint shape, extended to The Great Unknown with authenticated voyage.home. Serve Sol and Unknown, no campaign hint for Sandbox. W8 exports createSurveyGuidance(host, returnTo) from src/ui/surveyGuidance exactly as I205, preserving .flight-menu, .notice and .back. Use these paths directly. Check the binding on current gameplay with W7/W8. Supply an early integration pin. Show suppression during changed or lost authority and that all normal menus keep working.

## Done

Publish a first usable private source revision promptly for integration. Prove the real player action or state transition and an important failure or cancellation path. Add focused regression coverage, check types, lint and formatting. Supply native-size screenshots for UI work and measured evidence for performance work. Record exact changes, commands, verification, the first failures and remaining gaps in the handoff. Use representative screens and focused runs. Leave the release suites, public host and independent Opus 5.5 High review to the lead.

Use a fresh detached Boat checkout or a clean existing checkout without discarding any earlier evidence. Preserve outputs under the home directory. Transfer no files except a selected packet explicitly cleared by the lead after a quiet minute. Stop your assigned VM exactly when done and check the final snapshot. Notify the lead of a problem promptly and include a final private revision and idle state.
