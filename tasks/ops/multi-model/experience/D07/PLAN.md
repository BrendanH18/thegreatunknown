# D07 · Worlds that look different

From source, saves and pictures. Nothing was run. Densities and shares are my arithmetic.

**Main finding.** A new colour in `planetary.ts` alone would barely change an arrival. At 400 km, two thirds to 97% of the picture on the captured planets comes from the ground shader, which has one fixed palette for all rock (`shaders/planet/ground.ts:23`, blended in `orbitalApproach`). Change both.

## 1. What the player sees

The first matching rule wins. R is radius in Earths. "Light" means under 70% of `4100 + 1400 R²` kg/m³, my estimate for an Earth-like mix (Venus 0.98, Mars 0.87, Moon 0.80).

| Look | Rule | Why |
| --- | --- | --- |
| Pale highlands | Rocky moon | Small bodies cool early and keep old crust |
| Scorched rock | 600 K or more | Noon near 850 K. Mercury is dark too |
| Rust plains | Star under 5,300 K, R 0.8–1.2 | Active cool stars can strip a sea, leaving oxygen |
| Pale highlands | Light | Little iron to darken the crust |
| Basalt plains | R 1.2 or more | Big worlds stay warm and erupt |
| Weathered rock | The rest | Today's tan |

Starting colours (sRGB), to be judged on screen:

| Look | Orbit, charts | Ground: loose, cliff, high | Roughness | Stones |
| --- | --- | --- | --- | --- |
| Scorched | `655b56` | `5c524d` `2f2a29` `8a7f78` | 0.90 | `57504d` |
| Rust | `a6533a` | `9a4d35` `4a2a22` `c08a62` | 0.90 | `7a4a3a` |
| Pale | `cfcac0` | `b9b4ab` `6f6b67` `e6e2da` | 0.86 | `a5a19b` |
| Basalt | `6c7986` | `5d6873` `33383e` `8b96a0` | 0.78 | `59626b` |
| Weathered | `b39b86` | as today | 0.83 | as today |

**Relief** stays at today's crater depth factor, 10,500 m, for all five. Section 4 says why.

The scan adds the look: **"World 1 · Rust plains · 522 K · +4 data"**. Let it wrap on phones. Dust, repeat scans and the journal's Composition row say:

- Scorched: "Dark crust, baked by its star"
- Rust: "Iron oxide dust over silicate rock"
- Pale: "Pale, feldspar-rich crust"
- Basalt: "Basalt crust over a silicate mantle"
- Weathered: "Iron core and silicate mantle", as today

Chart dots take the orbit colour. Star details says "Rust plains" instead of "rocky".

### Worlds in the captures

| World | K | R | Density ÷ estimate | Look |
| --- | --- | --- | --- | --- |
| Kiln (O4/52) | 651 | 1.27 | 0.87 | Scorched |
| TGU 10,0,0 0 (O4/57, O1/68) | 569 | 1.43 | 0.66 | Pale |
| Survey 4 (O4/58) | 341 | 1.23 | 0.72 | Basalt |
| Survey 5 (O4/60) | 372 | 1.60 | 0.68 | Pale |
| World 6 (O4/61) | 522 | 1.07 | 0.67 | Rust |
| Its moon (O4/65–67) | 522 | 0.06 | – | Pale |
| Ochre (O1/64) | 365 | 0.81 | 1.12 | Rust |
| Its moon (O1/67) | 365 | 0.03 | – | Pale |
| Lalande 21185 (O2/54) | not shown | 1.27 | 0.70 | Pale, or Scorched from 600 K |
| Shoals (O4/46) | 284 | 1.04 | – | Ocean, unchanged |

O4's five jumps would show four looks, never the same twice running. I chose the 600 K and 0.8 limits with these worlds in view, so that proves little. My estimate for first planets of cool stars, ignoring rejected orbits: 30% weathered, 30% rust, 18% basalt, 16% pale, 7% scorched.

## 2. The smallest version

All of section 1: one rule, two palettes, stones and words. Leave out dark patches seen from orbit, a "why it looks like this" journal line, new relief, glow, frost, new field notes and Sol.

## 3. Where it goes

- `src/universe/rockLook.ts` (new): the rule and table, as a pure function.
- `planetary.ts`, `candidate()`: call it and **draw no new random numbers**, or later orbits change. Pass in the star's temperature from `formation.ts`. Keep albedo 0.18 so temperatures don't move.
- `core/contracts/world.ts`: optional `look` on `Body`, a shared type, so ask the integrator. Without it, rendering stays as today, which protects Mercury, Venus and the Moon.
- `ground.ts`, `ground/material.ts`: palette by look. `rock.ts` already uses `body.color`.
- `landingStones.ts`: rocky stones are fixed grey today.
- `flight/actions.ts:845`, `ui/atlas/profile.ts:126`: words.
- Terrain workers get kind, seed, radius and tile, and return heights. No change.

**Saves** hold world IDs, names and the star, not colour, composition or look. Old local and cloud saves stay valid. Keep `generatorVersion` at 1, because restore requires a match. I found no stored cache of planets.

**Named worlds** keep their name, ID, orbit, gravity, temperature, rewards and landing sites. Their colour and composition text change on the next load, also in old journal entries. Ochre turns redder, which suits it. Mention the change once in the release notes.

## 4. What could go wrong

- **Scorched, rust and basalt blur together** in dim light. ART_DIRECTION.md counts "raised or washed-out blacks" as a defect, so separate them by hue, not brightness.
- **New relief would move the ground under landed ships and samples.** DECISIONS.md, 21 December: "Restore against the same deterministic terrain before replacing the live flight." So basalt keeps its craters. Smooth lava plains would need a surface version in the save.
- **Overclaiming.** The look is inferred, not simulated. AGENTS.md: "Keep approximations and gameplay assists visible." Keep the journal's "Generated · simulation model" heading.

## 5. How to know that it worked

- The captured worlds get the looks above. Test both sides of each limit.
- Across a few hundred systems, only colour, composition and look differ from before. If one look passes 40% of first planets, move a limit.
- Landed and walking saves from before the change restore at the same height, with their samples.
- `tests/m6-flight/journal.ts` expects the old composition. Update it.
- Pictures of each look at 400 km, 30 km and on the ground, by day, at dusk and in greyscale, on desktop and phone.
- After four jumps, can a person match unlabelled arrival pictures to their worlds?

## 6. Whether to do it

**Yes, medium effort.** It fixes sameness of colour, not of shape. Nearly every first planet is still airless rock, so D08's choice of arrival planet matters as much. Build this first, so that D08 can show the look before the jump.
