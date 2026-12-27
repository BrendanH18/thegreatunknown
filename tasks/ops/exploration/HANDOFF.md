# Two flight modes

The launch page, first briefing and New flight menu offer Exploration
and Sandbox. Keep both Exploration starts independently playable and
label all three original save slots in recovery, transfers and the journal.
Leave the flight rules and storage formats intact.

The implementation sandbox is `bx_2ypzf7b5`. The integration check on
`bx_c9m33b7p` applies the same changes over the verification branch at
`925069d1`. EX-R1 has a separate checkout and `bx_vkyqwp9a` for review.

## Compatibility

All three save IDs, launch links and gameplay rules remain unchanged.
The two Exploration starts keep separate mission histories. A new seed
changes the galaxy in the selected slot. It does not create another slot.
The crash card distinguishes restarting with an empty journal from
loading an existing flight. A restart can eventually displace a backup.

## Checks on 27 December 2026

The production build, all three TypeScript targets, lint and formatting
passed. Of 451 targeted Vitest cases, 450 passed in the first run and one
required PostgreSQL. All 42 cases in the database rerun passed with a
temporary PostgreSQL 16 cluster, including that case.

The first Chromium run exposed two outdated test assumptions. The orbit
test now selects Sandbox first. The pilot test scans before checking for a
cloud upload, since previewing a new flight does not save it. All 61 cases
passed on rerun. They cover the guest and pilot briefings, seed validation,
retry after a failed launch, keyboard input, practice landings and switching
between independent mission histories. WebKit passed 20 focused cases on
`bx_ccw7efnx`, including the phone controls and resuming a Saturn start.

After an interrupted run, the 18-case Chromium follow-up passed. It
covered cross-device resume after an outage, the journal, crash recovery,
loading a survey after a failed practice flight and resuming a Moon
landing on a phone before taking off.

The narrowest phone check exposed a clipped origin and wrapped seed controls.
Both fit at 320 CSS pixels after the layout change. The final homepage
also passed checks with JavaScript disabled in Chromium and WebKit at
320, 390 and 1260 CSS pixels. The phone checks used browser emulation.
Native Apple devices and the hosted service were not tested in this work.

## Integration with the other save changes

The verification branch also changes launch handling and recovery.
An isolated build on `925069d1` kept its rejected-link handling,
preserved-copy reporting and recovery checks alongside the new labels
and launch choices. No changes went into that branch.

The submission uses that same base. The production build, all three
TypeScript targets, lint, formatting, 78 focused tests and 12 Chromium
checks passed on `bx_v8sgnb36`. One additional test passed in both
Chromium and WebKit. It mixes a seeded Exploration start with a shared
Moon orbit, pauses the preview and checks that the archive is unchanged.
Reloading still resumes the original Earth flight.

The separate gameplay audit and its fixes are outside this change.
The audit's pending report entries apply cleanly to the combined
project records.

All 69 selected Chromium cases passed across runs covering the flight
menu, starts, transfers, shared locations and resume. The first process
ended after 65 results. Of the remaining four, the upload timing case
needed an isolated run. With tracing enabled its three uploads were
21.8 and 21.7 seconds apart, past the 20-second interval. The unchanged
case passed alone without tracing. The upload policy is unchanged.

The [independent review](../../../reviews/LOG.md#ex-r1--exploration-and-sandbox)
approved the candidate. The homepage follow-up clarifies what to do
at the distant world. This work has not been deployed.

## Screens from the production bundle

[The homepage](home.png) groups the Earth and distant launches under
Exploration. The two phone captures show [Exploration](exploration.png)
and [Sandbox with Saturn selected](sandbox.png) in the same Earth flight.
The pilot can change the starting point without leaving the flight or
changing the archive until they confirm.
