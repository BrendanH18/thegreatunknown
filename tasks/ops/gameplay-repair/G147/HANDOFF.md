# G147 · Mission guidance after a low-fuel landing

Base `d17464ad` · Boat `bx_zz25qjhr` · 28 December 2026 UTC

## Reproduction and result

The original strip said **Launch · Auto → To orbit** with a stock Moon
survey, no proofs, 6,000 kg dry mass and just 13 kg of fuel. The same
instruction failed the new dry and marginal-fuel cases before the fix.

With the Moon targeted at 8 m above mean radius, the strip now says
**Low fuel · Close panel → Scan**, then **Low fuel · Scan from here** and
**Low fuel · Collect from here**. With a different selection the first
step points to **Target**. The real progression and mission tracker credited
both proofs and offered filing without spending fuel in Earth Exploration
(13 kg) and Sandbox (0 kg). These tests supply a stationary, rotating
landed state after accepting the job in orbit. They skip the descent.

At −100 m the scanner refused. The strip says **Low fuel · Check saved
flights** when the next step needs flight and the climb is short of fuel.
Dry ships use **Out of fuel**. The board explains that ground service is
unavailable, including in Sandbox. An earlier checkpoint may not exist.
Field sampling and boarding keep priority. No input or flight rule changed.

## Checks

- In a temporary copy of the landing pilot test fixture I requested
  ascent from rest on the Moon before and after extracting the estimate.
  Both runs rejected 0 kg as dry. With 13 and 2,600 kg the pilot reported
  9 and 1,588 m/s available against a minimum of 1,687 m/s. At 3,000 kg
  the estimated climb needed 1,920 m/s with 1,789 available. The pilot
  began climbing at 3,300, 3,500, 3,600, 4,000 and 18,000 kg in both runs.
- `pnpm exec vitest run src/game/missionBrief.test.ts src/game/missionTracker.test.ts src/game/sandbox.test.ts src/ship/landingPilot.test.ts`
  passed all 76 tests, including full climbs on the Moon, Mars and Europa.
- `pnpm run typecheck`, ESLint with zero warnings and Prettier checks on
  the three changed TypeScript files passed. The tested files matched
  the worktree. The temporary probe was removed and the fork deleted.

## Limits

The airless estimate is for To orbit from rest. A delay after liftoff
can spend the margin. On worlds with air, the hint checks the ideal energy
to clear the atmosphere because a jump can follow a suborbital climb.
It does not predict drag, steering losses or subsequent jump costs.
The landing deck still prioritises critical warnings and suppresses
assignments with an empty tank. No browser or live service was used here.
The lead owns the live flight check and independent review.
