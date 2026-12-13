# W6 pilot

A003 trial and commit model on staged 35176eb. Import createShip and
createPilot from src/ship. There is no visual change.

## Explorer model

- 6,000 kg dry, 18,000 kg shared propellant. The 240 kN main engine has
  450 s vacuum Isp plus 15 s per level (0–3). All jets use 300 s.
  Standard gravity is 9.80665 m/s². The delta-v display assumes main only.
- Each RCS translation axis delivers 1,500 N. Each torque axis uses two
  opposing 1,500 N jets on 3 m arms. Count both jets, even at zero net force.
  Approximate the tank as central and fix all principal moments at
  36,000 kg m². This omits tank geometry changes and slosh. Free spin and
  coaxial torque use an exact exponential. Mixed axes use fourth-order
  Magnus steps of at most 1/60 s. Replan at each 60 Hz powered tick.
- Manual is the default. Any rotational input takes priority over the entire
  hold. Damp requests zero spin. Pointing holds request up to 0.3 rad/s,
  taper within 0.3 rad and damp below 1e-9 rad. They choose +pitch at the
  antipode and disengage on a missing direction. No automatic throttle.
  Node execution and autopilot await their own interface gate.

## Integration and evidence

Use one plan and one commit on the same ship. Only translation and frame
may change between them. A new plan replaces the previous profile. The
profile goes to zero at exhaustion. W4 still needs to resolve the final
fractional impulse in its quadrature. A003 has no explicit cutoff field.
Stats report commanded flows and the last accepted consumption and duration.
Use refresh after a load, jump, refuel or engine upgrade.

Boat bx_mxp8n42m, Node 24.22.1 Linux x64. See artifacts/w6/pilot/ for
checkout logs, scripts and measurements. All 20 pilot tests passed locally
in Boat. The independent probe measured the following.

- Four full burns with midpoint quadrature split at depletion agreed with
  Tsiolkovsky within 4e-6 m/s. Level zero gives 6,117.71 m/s. A coplanar
  impulsive estimate from 300 km Earth orbit to 100 km lunar orbit leaves
  2,188 m/s. Actual transfer, finite-burn losses and capture remain untested.
- Maximum quaternion distance from 6 kHz RK4 over 10 s was 6.47e-11 or less.
  Peak norm error over one million coast ticks was 4.45e-16 or less. All
  128 spinning target cases reached direction error below 1e-9 in 45 s.
- Warm development runs of 200,000 plans, three samples and one commit
  per plan averaged 287 ns manual and 312 ns target hold per plan. V8
  still ran 18 and 24 young-generation collections respectively. These
  are isolated Node measurements. Browser integration remains unmeasured.
