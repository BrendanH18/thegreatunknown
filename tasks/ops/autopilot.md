# Autopilot

## Scope

The owner asked for a complete autopilot. Add flight programs that a
pilot can engage from ordinary flight, with a quote first and a takeover
at any moment. Reuse the existing clock, pilot, burn guidance, terrain,
n-body stepper, HUD and dialogs. No change to the physics, saves or
Earth Return. Ordinary flight keeps ending on contact.

Programs: fly to a neighbouring body and enter orbit, circularize,
change altitude, match a plane, coast to an apsis, fly the pilot's burn
plan, descend to a hover over airless ground and climb to orbit.

Work on Boat only, with finite leases. Seven builders worked in
parallel on disjoint files against contracts the lead wrote first. Two
agents then proved the programs in real headless flight and one in the
real browser game. Review AP-R1 is independent.

## Evidence

- Unit and journey tests in src/autopilot, src/flight, src/ui and
  tests/autopilot. The journeys use the game's own actions and clock.
- tests/e2e/autopilot.spec.ts drives the real app on desktop and phone.
  tests/e2e/autopilot-hud.spec.ts checks the HUD entry and status box.
- See [the handoff](autopilot/HANDOFF.md) for results and open risks.
