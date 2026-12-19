# Whole game speed · December 19

The owner wants 50× for the whole game. Compare ordinary, unchanged
production play to 1d4c8030 and the previous c9b0e492. Preserve all
visual quality, physics, gameplay, evidence and budgets. Separate cold
start, active game actions, completed frame throughput and full routes.

| Assignment | Boat | Scope |
| --- | --- | --- |
| Lead | bx_fktndsn7 | Flight scheduling and integration, whole routes, verification |
| GPU | bx_jdcb69sk | Renderer and shaders/render, sustained completed frame cost |
| Sim | bx_uccnaew4 | Physics and core frames, full game ticks and transfers |
| Startup | bx_jxebgx9s | Game entry, loading and delivery, Vite and HTML, startup overlap |
| Earth | bx_ft5vvpx4 | Orbital Earth and atmosphere in src/planet and shaders/planet |
| HUD | bx_c7vpwjp7 | Per-frame UI, cockpit and flight instruments in src/ui |
| Observatory | bx_uqns3jws | Observatory transitions, loading, instruments and lifecycle |
| Lead | bx_8rpaegbf | Profile and replay flight, compare both baselines and verify combined changes |
| Lead | bx_vcwa433h | Check game clock, interaction and integration with slow drivers |
| Lead | bx_ut2g3vey | Unmodified pilot journey and screenshot comparisons on three builds |
| Lead | bx_m75gj968 | Measure fixed steps in a sustained powered flight and verify graphics work |
| Lead | bx_vzx6chay | Ten-minute endurance check with unchanged thresholds |
| Lead | bx_38nx9w4x | Production build, unit and integration checks |
| Lead | bx_ua4v3ndd | Full WebKit gameplay regression suite |
| Lead | bx_hgfrv8ka | Full Chrome gameplay regression suite |
| Lead | bx_73h4szk4 | Display-hang fix, application and browser checks on the corrected revision |
| Lead | bx_sabsz975 | Coordinate GPU agent’s stamped production comparison for HUD and Observatory |
| Lead | bx_n4zu9dft | Cross-check the ordinary journey with 10 ms polling and the in-page activation timestamp |
| W50-F2 · Opus 5.5 High | bx_dnxx5et6 | Recheck summary validation, source rounds, polling caveat and result logs |
| W50-F · Opus 5.5 High | bx_sp22xb5a | Check whole-route measurements, benchmark integrity and limits |
| W50-B2 · Opus 5.5 High | bx_hzwbbmbp | Recheck frozen-display recovery, replay and interim time accounting |
| W50-E · Opus 5.5 High | bx_aqmmddgt | Review Earth shaders, pixel equivalence, camera scissor and render targets |
| W50-D · Opus 5.5 High | bx_7kzuu9mh | Review hidden loading, upload completion, resource bounds and admission |
| W50-C · Opus 5.5 High | bx_r4x7jkxw | Review Observatory visit reuse, lifecycle, imagery and return to flight |
| W50-B · Opus 5.5 High | bx_x28hr3vm | Review the simulation clock, pacing, controls, HUD response and instrument sampling |
| W50-A · Opus 5.5 High | bx_m3h5cybq | Review local propagation bounds, ephemeris, staged publication and frame arithmetic |

Keep task handoffs and supporting notes in whole-game/<assignment>/HANDOFF.md.
Coordinate shared edits with the lead before changing interfaces.
