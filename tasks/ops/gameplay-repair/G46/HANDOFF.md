# G46 · Refresh after choosing an older flight

## Reproduction

On `54674a92`, Chromium on Boat `bx_uqp57nnu` saved one Earth survey
and then a Sandbox flight targeting the Moon. From Sandbox, choose
**Earth Return → Fresh orbit → Start Earth Exploration → Stay in orbit**.
Reload and choose **Continue Exploration · Earth**. The target read Earth.
Reload immediately and the target changed to Moon. The earlier test
covered opening the copied address, which creates a new history entry.

## Change

After a requested Continue successfully opens the scene, record the
canonical launch query for the selected flight in this entry's
`pendingStart`. A verified device slot adds only its local write ID as
`startCommit.continued`. A reload checks the selected archive, mode,
seed and write ID again. It renews the choice only after loading
succeeds. An exit checkpoint still uses the one-use string ID from G40.

An updated slot, recovery decision, future date, storage warning or
cloud issue can require another choice. A legacy or imported save
without a local write ID can also require another choice. The existing
save, switch and replacement paths clear both fields.
No pilot identity or flight data goes into the link. Save dates,
revisions, archive formats and the writer are unchanged.

The lead can update the launch contract in INTERFACES.md at integration.
Ordinary entry and its ambiguous-date chooser keep their previous rules.

## Integration and verification

Include the lead's RA23 change `84aa231b` in `src/main.ts` when integrating G46.
On consuming a confirmed Earth Return restart, delete `entry.startCommit`
before boot. This also retires an earlier Continue of the same Earth slot.
G46 keeps the regression test for that case. The startup edit is separate
by agreement with the lead.

The initial implementation retired the ID during flight adoption.
Nine Playwright cases passed in each of Chromium and Linux WebKit,
including both Earth Return paths, competing writes, first edits,
interruption races, a different galaxy seed and expired authentication.
Both Earth Return paths checked two immediate reloads against the
original device slots, dates and backups. New entries opened Sandbox.
Four further Chromium cases passed for stale tabs, cloud selection on a
second device, conflicting copies and a corrected clock.

In a disposable two-tab check a guest continued a flight targeting the
Moon. After a simulated pilot signed in on the other tab, reload offered a
choice. The pilot continued to Mars. Editing the target to Venus retired
the choice, synced and reopened Venus. The guest save stayed unchanged.

The final build restored the original adoption code and used the
lead's `src/main.ts` from `84aa231b`. Git object IDs matched for that
file, the restored journey and all five changed source and test files.
TypeScript, Vite, scoped ESLint and Prettier passed. Vite warned about
large chunks. All 93 Vitest checks passed across flight resume, flight
checkpoints, archive lifecycle, launch queries and account links.

Both Chromium and Linux WebKit passed seven final startup checks each.
They covered the two Earth Return journeys, the lead's interrupted
restart, the seed change, a competing writer, expired sign-in and the
two-tab pilot switch. Deleted `bx_uqp57nnu` and confirmed a subsequent
lookup returned 404.

These checks used software rendering and a local simulated account.
They did not use live sign-in or native Apple hardware. If the browser
loses this history entry, ordinary latest-save selection applies.
