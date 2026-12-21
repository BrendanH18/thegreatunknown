# Manual landings and return to orbit

Work from the surface operations contract in [INTERFACES.md](../../INTERFACES.md).
Each builder owns one row, its focused tests and a handoff under
`tasks/expansion/landing/<row>/HANDOFF.md`. Use the assigned Boat lease.
The lead integrates the actual journey, verifies representative screen
sizes and supplies the independent reviewer with in-game captures.

| Row | Boat | Scope |
| --- | --- | --- |
| live | bx_8hwqfczj | Release accounts and confirm the two public addresses |
| lead | bx_b2fpnruu | Integrate saved flights, controls, descent, liftoff and the live journey |
| map | bx_3g73cv7g | Landing map, rotating instruments, hazards and coast mask |
| gear | bx_4afweg7n | Rapier support, impact, rotating stance and paid separation |
| pilot | bx_wr9r6c3b | Optional flight assists including approach, velocity control and ascent |
| deck | bx_6zdukwyp | In-flight landing console, keyboard and touch |
| view | bx_k4za2xw9 | Terrain, local spacecraft visuals, ground camera and transitions |
| start | bx_c5c5g7uv | Fresh Sandbox approach with coordinates and a sunlit recommendation |

Fly a paid descent, make manual corrections, contact the real ground,
hold, save, reload and take off. Check an unsafe impact, a rejected site,
an unavailable resource, an exhausted tank, previous orbit saves, departure
and return to orbit. Keep daily flight, the original Earth Return and the
hosted self-test independent of optional landing resources.

## Independent review

- `bx_mufpg532` · Surface checkpoint and terrain contracts. Check prior
  guest and cloud flights, verified local and streamed archive paths,
  recovery and future versions, and the coordinate and rejection rules
  for new approaches. Scope ends at the prepared site. The live
  journey, contact, visuals and deployment have separate sign-off.
- `bx_zzjfwb2h` · Recheck the v4 server admission fix, saved ground
  restores, legacy data, and cloud delivery through the integrated host.
- `bx_fua3g42n` · Verify continuous flight, surface contact, performance
  and pilot takeover in the ordinary integrator. Reviewers use the
  committed candidate. The new camera and final player journey review follow.
- `bx_v2hrk32r` · Review the integrated candidate, including the landed
  and low-altitude view, ordinary camera behaviour, input, crash recovery,
  loading, navigation, guest and account saves and presentation costs.
  The lead supplies real in-flight desktop, landscape and phone evidence.
- `bx_3zbe4ggk` · Recheck the full integrated change with special
  attention to missing or late contact code, actual impacts, pace on
  loaded gear, launch cues, release checks and previous review findings.
- `bx_7hvj2m9y` · Lead verification of cold release, full tests,
  deployment identity, guest play and the hosted landing journey.
- `bx_dcn428n8` · Lead verification of late terrain errors, cockpit
  lighting, framing near the ground and paused rendering recovery.
- `bx_wngqf4dv` · Independent Opus 5.5 High recheck of the four
  PR corrections, the precision scene and interactive flight regressions.
- `bx_gmbtnq7w` · Independent Opus 5.5 High recheck of the stable Chrome
  retry path and the split and standalone builds.
- `bx_fmrbakyv` · Opus follow-up on idle work during a paused approach.
