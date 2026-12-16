# M6 · Play a complete expedition

Use the [player guide](../../../README.md) and the [verification card](../m6-release.md).
The release starts at M5 `4cc0372a`. The ten handoffs in
`tasks/w1/m6-release/` through `tasks/w10/m6-release/` identify the
tested components. They do not stand in for the final review.

## What the player earns

The guide reads the same held flight as the journal. It earns nothing
on its own. The lesson makes a real manoeuvre. Save the result if you
want to keep it, then start a fresh Sol campaign for the fixed lunar
window. The Moon course fills a draft only. A manual edit, a missed
window or a different engine can make the next suggestion unavailable.

In The Great Unknown, seed 42, the first world is an ocean. Surveying
it and collecting dust gives 4 data and 2 resources. A jump drive
leaves 2 and 1. The first offered survey trip costs 500 kg. A second
world is rocky. It can have the same generated name as the first, so
check the address before renaming. After surveying and sampling both,
the named records, 6 data, 3 resources and 17,500 kg survive reload.
The cooldown uses unpaused real time. Check it before spending time
taking pictures. Sandbox starts upgraded but a jump still costs fuel.

## Verification before review

These are integration observations on Boat, all with software graphics.
The reviewers have fresh instructions for the exact candidate.

- `2887f44b` passed both campaign journeys on bx_mpxzr7yd in about
  5.6 and 3.5 minutes. It passed the desktop and touch draft checks.
- `292aa967` passed the two survey destination journeys on bx_myeykjbm.
  Escape during staging, immediate reopening and retry produced just one
  paid arrival. The Unknown save had 6 data and 3 resources. The Sandbox
  save had 4 and 2. The original neighbourhood comparison also passed
  without fetching any historical commit. The complete three-mode
  journey also passed on desktop in 5.1 minutes and on touch in 3.0.
- `04a73ba5` on bx_mxp8n42m passed the continuous lunar flight in Linux
  WebKit in 8.7 minutes. The four burn epochs in TDB seconds from J2000
  were 21079830, 21133820, 21377100 and 21405655. The pilot scanned at
  750.3 km, could not collect at 750.2 km and collected at 374.6 km.
  The save showed a bound orbit, 2,194.43 kg, 10 data and 4 resources.
  The last burn depends on the actual approach.
- The HUD's powered short landscape check on `04a73ba5` with W2's
  `a9862ada` occupied at most 26,740 of 181,760 pixels in the cases
  measured. Long aliases are shortened on the short screen. The full
  name remains available to assistive technology and in the journal.
- M5 main run [49865077468](https://github.com/BrendanH18/thegreatunknown/actions/runs/49865077468)
  passed on the first attempt. Its previous rapid Escape and G bug
  and the separate pending retry problem are covered here. The candidate
  also clarifies arrival refusals, exposes the route when focusing an
  address, shares colour and region definitions, and distinguishes a
  guaranteed impact from uncertain terrain clearance.

## First failures

An initial local clone lacked the requested ref. The lead now fetches
the release ref before checking the detached SHA. Two early UI revisions
passed the DOM's string-or-boolean hidden state to boolean arguments.
The build caught this and a later test annotation error. The focused
compact tests exposed a hit-zone collision and a swipe through a gap
between paused controls. The corrected layout and tray passed the
unmodified checks. A separate test needed to cancel a scan before the
next frame, since a slow browser can finish the scan between commands.

Formatting caught wrapping in several files and lint caught a missing
URL import in the catalogue probe. On `8a46a6ec` the desktop readout
program hit its 150-second limit after sampling. The same run passed
both phone sizes. The deadline for that standalone program is now
240 seconds. All three readout profiles passed on `01892de1`, including
the long name, in 4.7 minutes total. The desktop took 2.6 minutes. No
change to the simulation clock or scan duration was needed. Keep the
original run with the repeat on bx_mpxzr7yd.

The lesson lost a tap on Skip when a mouse pointer was holding thrust
in WebKit. It now uses the same press handler as the flight controls.
The combined build at `0e3af40c` passed both the WebKit hybrid test and
Chromium two-finger test. They held 100% until release and then showed
zero. The 568 × 320 readout test passed on that build too. The early
four-second scan announcement with the lesson open used 15.71% of the
screen at that size. We removed a duplicate visual reminder while
retaining the complete spoken announcement and the Cancel control.
The R2 gameplay reviewer then measured 15.13% for the combined
transient state at 568 × 320, and 14.1% at idle. R1-6 measured up to
16.64% at 480 × 320. The short landscape case remains open for M8.

These numbers describe the exercised profiles only. Real audio quality,
hardware frame times and native Safari still need device evidence.
