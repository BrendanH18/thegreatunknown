# G76 · Refresh after choosing a recovery

## Reproduction

Both cases reproduced in Chromium on `818dc1de` on Boat `bx_ggbzfmxh`.

* **Recover Sandbox** opened a Moon target from a tab interrupted during
  its first edit. Earth had since saved a Mars target. The test held
  verification of the Moon write after recovery and confirmed the original
  interruption was still in IndexedDB. Refresh opened Earth targeting Mars.
* **Flights → New & saved flights → Earlier checkpoint → Load checkpoint**
  opened the earlier Earth orbit with fuel, ahead of a dry Earth coast.
  Refresh before any edit opened the newer Sandbox targeting Mars. This
  case needs no slow write. Loading the checkpoint alone leaves the
  current save intact.

## Change

After an explicit recovery, remember the actual mode and seed on this
history entry until the replacement is verified. Refresh while recovery
is pending offers the interruption again. The existing write and review
checks still apply. Returning to the Moon and completing the save retired
the interruption and the request, with the Earth save unchanged.

For Earlier checkpoint, `startCommit.checkpoint` distinguishes the earlier
orbit from the current flight under the same local write ID. Reload
requires that exact device write and an available separate checkpoint,
then uses the ordinary archive read to verify its digest and flight.
An intervening write or missing checkpoint requires a choice. Choosing
Continue there loads the current slot. Two consecutive refreshes showed
the earlier 18,000 kg ship targeting First Light, with both slots intact.
Selecting the Moon then saved that ship to Earth and cleared the request.

The change is local to history. It adds no save format, public link or
cloud field. Ordinary entry still uses the existing latest-flight rules.
If local proof is unavailable the pilot can be asked again. Losing the
history entry loses the selection.

## Integration and checks

The implementation is `6cb4c670` on the lead's G69 integration
`63071ba9`. It retains shared-link cleanup on a confirmed switch.
The six changed source and test files matched Boat by Git object ID.
The focused Vitest run passed 105 cases across flight resume, checkpoints,
archive lifecycle, flight starts and account links.
TypeScript, scoped ESLint and Prettier passed. Vite bundled the game
with the existing large-chunk warning.

On the combined build, Playwright passed six checks each in Chromium
and Linux WebKit. They covered both reproductions, ordinary Load, Load
from a shared Moon preview, a first-edit reload and a competing
interruption of the same mode and seed. Before integrating G69, WebKit
exited during browser context creation for ordinary Load. That check
passed alone and in the final run. Deleted `bx_ggbzfmxh` and confirmed
the next lookup returned 404.

The browser checks used guest storage, a simulated pagehide in another
tab, a targeted delay of the replacement digest, and a released flight
fixture with an outbound trajectory. No live services, real account,
native Apple device or physical browser termination were tested.
