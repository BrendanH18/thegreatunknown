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
| Gemini Neon High · first flight | bx_xx93j2rc | Resumed after quota reset. Early sky, warm-up, capture and HDR review |
| Lead · integration | bx_7xktr4d6, bx_bp6rdgt5 | CI, visual probes and release checks |
| Lead · flight checks | bx_qwy9xy6b, bx_ahc59dpa, bx_yuccbhu9 | Launch, release and descent investigations |
| Lead · profiling | bx_cxgzum9n, bx_8wxv7gj2 | Paired gameplay, sealed observer, memory and hardware rehearsal |
| Lead · visual evidence | bx_j6fubz5p | Live production tour and offline GPU result verification |
| Opus 5.5 High · flight recheck | bx_hub28hh6, bx_qsznuta7 | Integrated rendering, controls and fixes to the sky and lunar surface |
| Opus 5.5 High · G014 | bx_mey65m3g, bx_r23shxtg | Independent offline checks of the controller and each paired archive |
| Opus 5.5 High · G014 results | bx_8ps5gwj2 | Recompute the sealed pair and check the public hardware report |
| Opus 5.5 High · G014 recheck | bx_w6w5hqvs | Reproduce the extended aggregate and recheck the interpretation |
| Worlds · follow-up | bx_3ajuh3jg | Saved Sandbox journeys through the new starting orbits, browser tests and evidence |
| Lead · final production | bx_v3f5rr7j, bx_xtpa2uac, bx_mu4avpjc | Clean build, full browser suite, release probes and repeated profiles |
| Gemini Neon High · integration | bx_kr4j5h5g | Integrated graphics, budgets, handovers and player controls |
| Opus 5.5 High · integration | bx_bnu958va | Sandbox journeys, final visuals, map promotion and camera |
| Earth · transfer follow-up | bx_6gs264mf | Keep unused large Earth mip levels off the main thread for previews and distant views |
| Gemini Neon High · recheck | bx_yrffj9dj | Recheck the camera, active Earth, transfer caps, HDR and device measurements |
| Opus 5.5 High · recheck | bx_nkhhe97d | Check load and service, lighting, queued maps and flight integrity |
| Lead · final checks | bx_mqvyvsrk, bx_9pv9zsjh | Production build, browser suite, distribution, devices and graphics probes |
| Lead · final measurements | bx_xdxcp7fv, bx_38bpgbp8 | Ten new pairs per preset and the ten-minute Chrome control |
| Lead · flight reel | bx_mbhkawa6, bx_vrv57qgm | Clock-stepped 1080p production capture and local soundtrack |
| Opus 5.5 High · sign-off | bx_x5xsk2gs | Compare projection under roll and wide angles, check lint fix and earlier findings |
| Gemini Neon High · sign-off | bx_3ew7qnfx | Check the projection, photographs, lint and transfer telemetry |
| Lead · sign-off | bx_pu72jy9u, bx_rn9qb8uz, bx_3z9wu8g9 | Full build and browser suite, release and device checks, stock Chrome endurance |

Let players try the four new views directly in Sandbox. The lead owns the
menu, physical orbits and composition. Start a fresh, regular flight subject
to the existing confirmation. Keep the previous Earth default, both campaigns,
travel costs and the save format. The worlds follow-up owns only the new
`tests/e2e/sandbox-orbits.spec.ts` and its own handoff.

Each checkout in Boat starts at `~/tgu` with pinned dependencies and
the original production build in `~/light-original`. Keep every fork
on a finite lease and stop it when finished. Leave evidence under
`artifacts/orbital-light/<assignment>` and a short account of methods,
findings and limitations under `tasks/ops/orbital-light/<assignment>`.
The lead owns shared documents, contracts and any GPU profiling. Only
Codex runs browsers on Boat. Give Opus the resulting captures for review.
