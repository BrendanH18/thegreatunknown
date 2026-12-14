# Sol reference checks

The fixtures contain numerical facts independently transcribed on 2026-12-13
from NASA/JPL-Caltech Solar System Dynamics (SSD), NAIF, the listed solution
teams and NASA GSFC. Some underlying authorities also inform the game.
No W3 generator, derived elements, private helpers or production reference
tables supply the expected values. The tests run offline against local modules.

## Physical and period references

- [NAIF gm_de440.tpc](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/gm_de440.tpc)
  supplies individual GM for 10 and 199–999 (Sun, planets, Pluto), retaining
  at least 12 significant digits. Allow 1e−12 relative conversion error.
  [SSD satellite physical parameters](https://ssd.jpl.nasa.gov/sats/phys_par/)
  supply moon GM and mean radius. Allow one unit in the last displayed
  GM digit (explicit km³/s² limits in sol.ts). Charon uses the published
  ±0.3 from PLU060 because the game's older kernel gives 105.88 versus 106.1.
- [SSD planetary parameters](https://ssd.jpl.nasa.gov/planets/phys_par.html)
  give volumetric mean radii and column B sidereal years. Preserve the
  tabulated central values (radii to 0–4 decimals in km, years to 5–8
  decimals). Require the same nominal radius within 1 µm after conversion.
  The Sun uses NAIF's 695700 km. Compare spherical GM/R² and √(2GM/R)
  from km units with SI results using the same fractional allowance as GM.
  Compare mass using [CODATA G](https://ssd.jpl.nasa.gov/astro_par.html)
  of 6.67430 × 10⁻¹¹ SI. These are conversion checks, without rotation,
  local terrain, oblateness, atmosphere or external tides. Tolerances test
  the chosen dataset and do not imply corresponding observational accuracy.
- [NAIF pck00011.tpc](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc)
  supplies linear W coefficients in degrees/day at the printed precision
  (3–12 decimal places). Reverse Pluto and Charon rates for the northern
  ecliptic pole convention. Check signed rates to 1e−11 relative. Skip
  Hyperion’s illustrative roll. The 21 synchronous orbital targets are
  360/|W rate|. The other two moons use [SSD SAT441 P](https://ssd.jpl.nasa.gov/sats/elem/)
  at 2000-01-01.5, six decimals in days. Require agreement with the fit
  to 1e−10 relative and state closure to 1e−9 after one reference period.
- Separately bisect forward ray crossings of the sampled Earth and lunar
  frames around the M2 Earth target of 365.256 days and the
  [NASA sidereal month](https://eclipse.gsfc.nasa.gov/SEhelp/moonorbit.html)
  of 27.32166 days. Limits are 0.1% and 0.5% respectively. Use 86400 s/day
  and 365.25 days/Julian year throughout.

## Geometry and limits

[Horizons vectors](https://ssd-api.jpl.nasa.gov/doc/horizons.html) use geometric
J2000 ecliptic axes (+X equinox, +Z north), km and km/s. Epoch zero is JD
2451545.0 TDB. Use DE441 Earth-Moon barycentre relative to Sun and Moon
relative to physical Earth. Store positions to within 1 mm of the printed
vectors and epoch velocities to 15 or more significant digits. The fit keeps
position (20 mm allowance) and velocity direction (1e−10 unit chord). Allow
speed changes below 0.1 and 4.1 m/s respectively. At +1/12 and +1 Julian
year use separate empirical regression ceilings of 500/2000 km for Earth
and 4000/20000 km for the Moon. Those two off-epoch comparisons illustrate
missing perturbations and precession. They give no bound between samples
or at later times.

Negate and normalize site-to-centre vectors for the equatorial zero-meridian
rays at epoch and +6 h. Their ordered cross product gives the directed
spin axis. Allow 5e−5 rad (or pole chord) for ITRF93 versus fixed mean Earth,
1e−9 for IAU_PLUTO (plu060_merged). Pluto's model +Z must point north
while its angular velocity points south.

For each locked moon project the parent direction onto rotating +X and +Y.
Average **unit** projections in time, then take atan2. Require |mean| < 5°
on each of three grids starting at epoch. Take 128 samples across one
externally specified orbit, 120 spaced 1/12 Julian year apart and 100
spaced one Julian year apart. The latter two cadences are independent
of fitted periods and can alias orbital phase. Require every sampled
|longitude| < 10° to detect a circulating face even if its mean is small.
The position and meridian fits retain offsets and optical libration.
Physical libration is frozen. Neither the means nor the peaks certify
real lunar attitudes across a century.

## Reproduction in Boat

Run after the frozen install. The second command uses preinstalled browsers
and starts only the local Vite test server.

```sh
pnpm exec vitest run tests/unit/orbits.test.ts
pnpm exec playwright test -c tools/validation/playwright.config.ts --output=/tmp/sol-proof
```

For an optional source audit read the linked tables and kernels. The following
serial queries reproduce the Horizons inputs. Public scientific HTTP traffic
falls outside Socket Firewall Free coverage. No downloads occur in the tests
or shipped application. Upstream solutions can change.

```sh
for pair in 3:500@10 301:500@399 399:coord@399 999:coord@999; do
  case "$pair" in
    *coord*) set -- --data-urlencode "SITE_COORD='0,0,0'" -d COORD_TYPE=GEODETIC \
      -d START_TIME=JD2451545.0 -d STOP_TIME=JD2451545.25 -d STEP_SIZE=6h ;;
    *) set -- --data-urlencode "TLIST='2451545.0,2451575.4375,2451910.25'" ;;
  esac
  curl -fsSG https://ssd.jpl.nasa.gov/api/horizons.api -d format=text \
    -d "COMMAND=${pair%:*}" --data-urlencode "CENTER='${pair#*:}'" \
    -d OBJ_DATA=NO -d EPHEM_TYPE=VECTORS -d VEC_TABLE=2 -d CSV_FORMAT=YES \
    -d REF_PLANE=ECLIPTIC -d REF_SYSTEM=ICRF -d VEC_CORR=NONE \
    -d OUT_UNITS=KM-S -d TIME_TYPE=TDB "$@"
done
```
