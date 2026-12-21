# Flight controls and recovery

The flight controls build includes the sound and station changes from
`d9d58aaa`. The captures show `5c94b342` and the camera follow-up
`d47d8ec0` on Boat `bx_kxysda5k`.
After the rebase onto `706e0605`, those two trees match `79bb6381`
and `ac1df500`. The final reviewed tree `8183d7b1` matches `65865aa6`.

## What to check

* Tap Pause, then tap the same spot to resume. Compare the
  [active controls](controls-phone.png) with the
  [paused controls](paused-phone.png) at 390 × 844. The sound and
  credit links move to the bottom. Swipe through the paused tray on
  a short screen to read expanded credits.
* From Pause, choose **Flights → Landing controls** or
  **Flights → Space stations**. A successful selection resumes the
  ship. Reopen Flights to close the landing deck.
* Cut thrust in a manual Mars practice landing. The
  [desktop](ended-desktop.png) and [phone](ended-phone.png) views show
  the cause and the same zero hull reading as the instruments.
  **Try again** repeats the approach. **New flight** opens the launch
  choices. A save on the device adds **Load save**.
* After the [first burn](lesson-phone.png), choose **Fly to the Moon**.
  The [quote](moon-transfer.png) shows the cost and arrival time. Close
  it to keep the Earth target and the remaining fuel, or choose **Engage**.
* Press `B` for Photograph. Request time warp while holding prograde,
  retrograde or target. Check the release notice and manual control.
  Remap the pitch, yaw or roll keys in Settings and check the same
  shortcuts on the walking and docking pads.

## Evidence and limits

Chromium repeated the Mars landing at the original coordinates, opened
new-flight choices and restored a saved Sol orbit at its original
revision. A pilot walked to a sample with a remapped key. Another used a
remapped docking jet at Meridian, saved the refit, restored it on a
phone and departed. Chromium and WebKit completed the finite lesson
burn, opened the Moon quote and returned to Earth without engaging it.

After [the first review](../../../reviews/LOG.md#2026-12-21--flight-controls-and-recovery),
we kept the centre of a short paused screen available for camera drags.
Chromium, Chrome and WebKit passed all nine repeat checks covering the
same-position tap, the landscape camera area, rotation and enlarged
credits. A Chromium touch drag [turned the view](turned-saturn.png)
away from [Saturn](paused-saturn.png) at 844 × 390. Recenter restored
the same sunlit area while time stayed paused. At 320 × 480, swiping
the instruments or the warp display scrolled the tray.

A Jupiter test compared the full launch state before and after
a retry, then repeated it from a save made after a burn.

The build, type checks, formatting, lint and notices passed. All
2,568 tests passed with PostgreSQL 16, packaged Earth detail and both
the lunar transfer and correction sweeps enabled together.
Across the standalone panels, 38 walking and landing checks and 30
docking checks passed. The sound and input suites passed 19 checks.
Three browser-specific checks only run in Chromium.

Chrome and Chromium on CI reached the two-minute limit in the combined
pause test. On Boat `bx_5v8xn35d` the original case took about 90 seconds
per browser on two shared CPU cores. After separating rotation, expanded
controls and silent flight and checking independent touch targets together,
all six cases passed in 13.3–27.4 seconds each under the same constraint.
All seven pause positions are still tested with the original timeout.
All 24 pause and credits cases passed across Chromium, Chrome and WebKit.

The heating test uses the flight thermal solver with a depleted shield
and example save headers. The Mars tests use the full flight and archive.
Existing saves do not contain the original launch selection. Sandbox
restores can restart at a verified site or supported orbit. Other restores
restart the same mode and seed. The phone evidence uses browser emulation.
Native Apple device verification remains with the owner.
