# P3 · Hand flight

Guest in Chromium, Playwright 1.66, 1440 × 900 and 844 × 390. Boat’s
source and assets matched `16a8e978`. Low graphics, keyboard and mouse,
in-game warp and Pace, no test clock or save edits.

## Flight

Scanned Earth, yawed with A, collected dust and planned 10 m/s prograde.
Returned to flight, pitched with W, reviewed the saved plan twice and
pressed Execute at T+16.383 s. Followed [the refusal](attempt.jpg) through
Use 60 s → Update burn → Execute. Reloaded after the lesson.

Started fresh Exploration Earth, seed 1. Held A, D, W, S, Q and E for
10 seconds each, then Z. With 17,939 kg left I selected Moon and used
Orbit → Moon course. Reloaded after departure, flew the correction,
tried the HUD’s Earth objective and reselected Moon. Used `]` until the
approach alert and again until Moon became primary. [Captured](captured.jpg),
lowered periapsis, scanned below 1,000 km and collected below 500 km.

Opened Far Lantern, closed and reloaded, then took its free tow.
Docked manually using W, S, E, Q, Brake and Capture. Reloaded before
and after service. Departed, closed early and reloaded. Reopened,
used Move clear, closed at 125 m offset and reloaded. Planned –288
then –395 m/s to lower and circularize. Tried Approach, Autopilot and
two Approach repeats via Earlier checkpoint. Landed with Rate → Settle –0.5.

## Faults

- **Save promise failed once in three 4× Approach runs.** In 88.2 × 90.2 km
  lunar orbit, Flights → Landing controls → Auto → Approach, then Pace 4×
  during alignment. [Saves after this burn](paceLanding.jpg) promised
  the 19.4 m/s lowering burn would persist. After [Descent began](afterApproachBurn.jpg)
  near 4 km with 14,425 kg, [reload](testLandingSave.jpg) restored
  **14,517 kg and the original orbit**. Both repeats and one normal-pace
  Autopilot → Descend and hover run restored the lowered periapsis.
- **Conflicting objective.** With Earth unscanned, [Target Earth](objectiveAgain.jpg)
  appeared after correction, again on reselecting Moon and in lunar orbit.
  Following it hid Moon course and led to [scan advice](earthTooFar.jpg)
  over 150,000 km out of range. Expected guidance compatible with the transfer.
- **Unclear limit.** Approach twice said [lower the orbit below 313 km](approach2.jpg)
  at 125–127 km. Apoapsis was still 4,378 km. Naming the high point
  would explain why circularizing at periapsis worked.

## What worked

Lesson gained 35.4 km. Its course refusal correctly cited the original
orbit and offered a real Autopilot quote. No false course closure, escape
or low-fuel interruption. Departure saved at 5,782 kg. Reloads preserved
the sample, berth, [18,000 kg refill](reloadService.jpg), departure,
clearance manoeuvre and [landing with 7,449 kg](surfaceReload.jpg).
