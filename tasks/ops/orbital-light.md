# Orbital light · graphics update

Build on `5b9eecbe`. Give the pilot a markedly better view from the
first live frame, through a burn, into daylight and out to other worlds.
Keep the actual sky, camera-relative geometry, flight, the opt-in device
lab, stream and upload caps, input and all four presets intact. Aim for
less work for a completed frame at the same settings. Compare the
ordinary production build with the original at the same viewport, clock,
backend and preset. Retain failures and separate software and hardware.

| Assignment | Boat | Ownership |
| --- | --- | --- |
| Lead | bx_mf86v9ze | Live sky, exposure, camera, presentation, integration and verification |
| Vehicle | bx_2xyudwuv | Skiff, finish, lighting, plume, associated tests |
| Earth | bx_xs9f9arg | Orbital Earth, clouds, air and material tests |
| Worlds | bx_rpa839z4 | Non-Earth orbital materials, rings, giant planets, stellar light, their tests |
| Camera | bx_n2xznqee | Live composition and controls in Photograph, capture and restore tests |
| Opus 5.5 High · design | bx_3bcvbqk2 | Independent assessment of the opening and priorities |
| Gemini Neon High · design | bx_zsh6kww8 | Review frame costs and lighting risks independently |
| Opus 5.5 High · first flight | bx_krz3b3dx | Assess the first integrated images and planetary studies |

Each checkout in Boat starts at `~/tgu` with pinned dependencies and
the original production build in `~/light-original`. Keep every fork
on a finite lease and stop it when finished. Leave evidence under
`artifacts/orbital-light/<assignment>` and a short account of methods,
findings and limitations under `tasks/ops/orbital-light/<assignment>`.
The lead owns shared documents, contracts and any GPU profiling. Only
Codex runs browsers on Boat. Give Opus the resulting captures for review.
