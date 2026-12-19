# Flight performance · 19 December 2026

The owner wants the app to run 50× faster and asked for parallel work.
Measure from `1d4c8030` in Boat, with the same workloads, quality, simulation,
inputs and outputs. Report the actual factors for whole journeys and for
individual operations separately. Include slow cases as well as improvements.
Preserve rendering, physics, accessibility, device evidence and all game
features. No change to replay, clock or performance thresholds for a speedup.

| Assignment | Boat | Files and evidence |
| --- | --- | --- |
| Lead | bx_s5e5w64d | Ordinary flight, scheduling, integration, tools and tests |
| Physics | bx_jtzszt5w | src/physics, matching tests, perf50/physics/HANDOFF.md |
| Terrain | bx_u4zthm5t | src/planet/ground, flightGround and flightTerrain, matching tests, perf50/terrain/HANDOFF.md |
| Renderer | bx_kfghj6by | src/render and shaders/render, matching tests, perf50/render/HANDOFF.md |
| Autopilot | bx_ehx4dxwk | src/autopilot, matching tests, perf50/autopilot/HANDOFF.md |
| Stars | bx_h4najja3 | src/universe, matching tests, perf50/stars/HANDOFF.md |
| Charts | bx_qbfgcjsw | src/ui orbit and system panels, matching tests, perf50/charts/HANDOFF.md |
| Lead | bx_tftuu9ec | Rehearse two offline builds and verify the hardware profile |
| Lead | bx_pt8c55nk | Integration tests and player journeys |
| Lead | bx_j9s4zg9x | Chrome journeys and input tests |
| Lead | bx_kwmkp2bf | WebKit journeys and planner tests |
| Lead | bx_274jy22f | Build, unit, delivery and device checks |
| Lead | bx_gr8nz7ty | Recheck release, pacing and offline hardware packaging |
| Lead | bx_nns935yd | Recheck WebKit and planner |
| Lead | bx_x37xdnne | Recheck Chrome and mobile input |
| Lead | bx_xfd3euzt | Chart initialization, editor and terrain checks |
| Lead | bx_nzkd67ds | Final WebKit, chart and atmosphere journeys |
| Lead | bx_ybpnrd8w | Final type, unit, physics, build, delivery and endurance checks |
| Lead | bx_t63s9w3p | Repeat flight and visual checks, profile complete autopilot transfers and the shared frame solver |
| Lead | bx_334k5edb | Offline profile and cold startup after the frame solver fix |
| Lead | bx_eeh73r8v | WebKit, Chrome, phone, planner and sky checks after the frame solver fix |
| Lead | bx_wpxx8zvr | Check paired measurements, time a full editor visit, verify hardware receipts and isolate WebGL2 flush costs |
| Lead | bx_qwkev2rv | Alternate short Observatory visits and reverse the order of the 30-minute flights with timed controls |
| P50-1 | bx_g4w7khmr | Independent review of dynamics, planning and the autopilot |
| P50-2 | bx_eshz6v5f | Independent review of rendering, Earth, input and pacing |
| P50-3 | bx_c9tdrg2w | Independent review of terrain, star streaming and charts |
| P50-1b | bx_fq5zmgak | Independent recheck of immediate planner edits, tests and measurement |
| P50-2b | bx_xp4tm9ks | Independent recheck of queue recovery and Earth promotion |
| G012 | bx_er5rrj44 | Independent review of the sealed GPU comparison and controller |
| P50-final, G013 | bx_xzu4u2vu | Independent review of the final changes, measurements and offline GPU package |
| P50-final, G013 recheck | bx_597t4ks4 | Same reviewer, startup fix and newly sealed pair |
| P50-final, G013 recheck | bx_4dfgnnw5 | Same reviewer, frame translation and replacement profile |

The lead owns Earth's globe and atmosphere, the camera input to the
world visual in the viewport, and any integration changes to the flight
computer, voyage and planner. Follow a regression in whole transfers into
the shared frame translations in src/core/frames.ts and tests. Each builder
can include a small repeatable benchmark under tools/perf in their own area.

Each builder has one isolated Boat lease. Use the existing system and
public contracts. Coordinate changes to those contracts or another area
with the lead. Provide the workload, reproduction steps, checks and known
limits under this directory. Capture representative frames for graphics
changes. Close the assigned lease at completion.
