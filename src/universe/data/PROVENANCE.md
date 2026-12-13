# Sol data and credits

Retrieved in Boat on 2026-12-13. Credit NASA/JPL-Caltech Solar System
Dynamics (SSD), NAIF, the contributing ephemeris teams, NASA PDS Ring-Moon
Systems Node, NASA Science and NSSDCA, ESA and USNO/IERS. This compilation
uses numerical facts, our own conversions, descriptions and illustrative
colours. No third-party software, artwork, kernels, web text or source
tables are bundled. See [NAIF rules](https://naif.jpl.nasa.gov/naif/rules.html)
and [SSD API fair use](https://ssd-api.jpl.nasa.gov/doc/index.php).
These public data and reference sites fall outside Socket Firewall package
coverage. No API calls are made at build time or in the game.

## Epoch and orbits

Run `python3 src/universe/data/generate.py ~/research` in Boat (Python 3.11+
for cbrt, verified with 3.12.3). The generator verifies both NAIF kernels
against pinned SHA-256 digests before using the coefficients. For a fresh
cache set SSD_CONTACT to a valid public contact for the User-Agent. Requests
are serial and cached. Keep the checked-in snapshot for reproducible builds.
A fresh query can change as JPL refines its ephemerides. Regeneration
covers j2000.ts. Profiles and the belt sample are curated separately.

- [Horizons API v1.2](https://ssd-api.jpl.nasa.gov/doc/horizons.html),
  geometric ELEMENTS at TLIST 2451545.0 TDB (J2000, epoch 0 s), KM-S,
  J2000 ecliptic, +X equinox, +Z north. Read QR (km), EC, IN, OM, W and TA
  (true anomaly). Convert angles from degrees to radians and distances to
  metres after fitting. No Laplace or equatorial angles enter as ecliptic.
- Targets 1–9 relative to Sun 10 are system barycentres (DE441).
  Approximate each as the primary centre. This omits reflex motion, notably
  Earth's ~4,700 km and Pluto's ~2,100 km orbital offsets. Moons use their
  physical primary as centre, including 301/399 and 901/999. Solutions
  in order of planet are DE441, MAR099, JUP365, SAT441L, URA184, NEP098
  and PLU060, including merged kernels.

### Period fit and limits

- Use [SSD sidereal orbital periods](https://ssd.jpl.nasa.gov/planets/phys_par.html)
  (reference B, Julian years × 365.25 days) for Mercury through Pluto.
  This yields 10,755.6986 days for Saturn and 90,553.0174 for Pluto.
  Hyperion and Phoebe use [SSD satellite P](https://ssd.jpl.nasa.gov/sats/elem/)
  from SAT441, 21.276658 and 550.303910 days respectively.
- For the 21 synchronous moons use 360° / |linear PCK W rate| in days.
  This matches the constant model spin including retrograde systems.
  The lunar rate 13.17635815°/day gives 27.32166171 days, within 0.07 s
  of the 27.321661-day sidereal target. See [NASA on the sidereal month](https://eclipse.gsfc.nasa.gov/SEhelp/moonorbit.html).
  The 27.321582-day tropical period follows the moving equinox.
- Preserve J2000 position and velocity direction for every orbit. Set
  μ = GM(parent) + GM(child) and a = ∛(μ(T/2π)²) with T in seconds.
  At the original radius r choose speed √(μ(2/r − 1/a)). Horizons may
  use a different system GM, so rescale v²/μ by the ratio of new to old
  (2/r − 1/a). This scales both 1 + e cos ν and e sin ν. Recover e and
  ν, retain argument + ν and the orbit plane, then recompute periapsis
  and mean anomaly via eccentric anomaly. These fixed ellipses omit
  perturbations, precession, resonances and tidal evolution.
- Relative to Horizons the largest speed adjustment is −25.07 m/s for
  Mimas. The largest fraction is +0.4151% for the Moon (+4.043 m/s,
  fitted a ≈ 384,748 km). Saturn changes by −21.92 m/s and Pluto by
  +9.51 m/s. Matching mean rates removes secular spin slip. Optical
  libration from eccentricity and tilt remains, e.g. ~12.97° peak to
  peak in lunar sub-Earth longitude. Physical libration terms in the
  attitude model are evaluated only at epoch. The century-long repeat
  test measures internal consistency. Position errors relative to a
  multi-body ephemeris still accumulate.

### Independent checks

`references.ts` pins test inputs separately from generation. Periods
follow the sources above, with the lunar sidereal target and individual
kernel GMs rounded to 12 significant figures. Earth, Moon, Phobos, Io,
Titan, Miranda, Triton and Charon use Horizons VECTORS queries with the
same centres and VEC_TABLE=2. For the other 24, solve E − e sin E = MA
from the original Horizons A, EC and MA. Rotate the ellipse position and
its time derivative by Rz(OM) Rx(IN) Rz(W) with the Horizons Keplerian GM.
Store pre-fit positions to 0.001 m and velocities to 10⁻⁸ m/s. Tests use
W4 to check all 32 positions within 2 cm and velocities within 10⁻⁶ m/s
after scaling only speed. Tests of W1 negate the vector from CENTER=coord@body
to COMMAND=body, GEODETIC SITE_COORD='0,0,0'. Pluto's spin direction
also uses normalized position × velocity. ITRF93 Earth and MEAN_ME Moon
differ from the fixed model by ~0.0013° and ~0.0018° at epoch.

## Gravity and attitude

- [NAIF generic PCKs](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/),
  gm_de440.tpc (December 2022 compilation) and pck00011.tpc. Use individual
  BODYnnn_GM, never a system total for a primary. Multiply by 10⁹ to get
  m³/s². Mass in kg is GM divided by [CODATA G](https://ssd.jpl.nasa.gov/astro_par.html)
  of 6.67430 × 10⁻¹¹. Mean radii from SSD
  [planets](https://ssd.jpl.nasa.gov/planets/phys_par.html) and
  [satellites](https://ssd.jpl.nasa.gov/sats/phys_par/), km × 1000.
- Evaluate IAU pole RA, declination and W including periodic terms at
  epoch (sine for RA and W, cosine for declination). Use linear W rate
  in rad/s, holding pole and libration fixed. For Neptune this selects
  the PCK meridian period of 15.97 h. Rotate the pole and zero-longitude
  ray by Rx(−84381.448″) from ICRF. The ray starts at RA + 90° on the
  celestial equator and rotates through W about the source pole. For a
  southern ecliptic pole (Pluto and Charon), reverse pole and rate together.
  Measure that same ray about the resulting pole from projected ecliptic +X.
- Earth uses [USNO GMST](https://aa.usno.navy.mil/faq/GAST) at TT noon,
  taking TDB ≈ TT and TT−UT1 ≈ 64.184−0.355 s from
  [IERS finals2000A](https://maia.usno.navy.mil/ser7/finals2000A.all),
  MJD 51544–51545. This avoids the older IAU_EARTH phase offset. With a
  fixed mean pole expect ~0.0013° departure from ITRF93 at epoch.
- [Hyperion](https://science.nasa.gov/saturn/moons/hyperion/) tumbles
  chaotically. No IAU pole or fixed W exists. Illustrate with Saturn's
  pole, zero initial angle and a prograde 13-day roll.

## Physical profiles

- [NASA fact sheets](https://nssdc.gsfc.nasa.gov/planetary/factsheet/)
  for Sun, planets, Moon and Pluto. Temperatures in K are effective for
  Sun, blackbody for Moon, representative surface for solids and 1 bar
  for giants. Gas shells use Pa, kg/m³ and metres at zero altitude. Use
  standard sea level on Earth and 1 bar on giants. Tops are model cutoffs
  at roughly 12 scale heights. Exospheres and the solar corona are omitted.
- [NASA moon summaries](https://science.nasa.gov/solar-system/moons/)
  inform qualitative composition, Enceladus, Tethys, Dione, Hyperion and
  Triton temperatures. [ESA Titan](https://www.esa.int/Science_Exploration/Space_Science/Cassini-Huygens/Facts_about_Titan)
  supplies 94 K and 1.5 bar. Use [Voyager Triton](https://ntrs.nasa.gov/citations/19900031375)
  at 14 microbar and [Io SO₂ observations](https://ntrs.nasa.gov/citations/19900060019)
  with a nominal global 1 nanobar for patchy gas. For Io, Triton and
  Pluto estimate density by p/(R T) using SO₂ or N₂ specific gas constants.
  For Io, Triton and Titan approximate scale height as R T/g.
- Other moon temperatures estimate radiative equilibrium with
  278.3 K × (1−A)^(1/4) / √(distance in au). Adopt indicative Bond
  albedos for thermal contrast, with no local heating or seasonal model.
  At 1.524 au take 0.02 for Phobos and Deimos. At 5.203 au take 0.55,
  0.67, 0.43, 0.20 for Io through Callisto. At 9.54 au use 0.5 for Mimas
  and Rhea, 0.1 for Iapetus and 0.05 for Phoebe. At 19.19 au use 0.3 for
  Ariel and Miranda, 0.15 for Umbriel and 0.22 for Titania and Oberon.
  At 39.48 au use 0.25 for Charon.
- [PDS Jupiter](https://pds-rings.seti.org/jupiter/jupiter_tables.html) Main,
  [Saturn](https://pds-rings.seti.org/saturn/saturn_tables.html) C through A,
  [Uranus](https://pds-rings.seti.org/uranus/uranus_tables.html) Six to Epsilon,
  [Neptune](https://pds-rings.seti.org/neptune/neptune_tables.html) Galle to
  Adams. Use centre distances for narrow rings. Gaps and faint extensions omitted.
- [SSD SBDB Query](https://ssd-api.jpl.nasa.gov/doc/sbdb_query.html) v1.0,
  fields=i, sb-class=MBA, sb-cdata=`{"AND":["H|LT|12"]}`. Bright sample
  of 2,016 asteroids gives √mean(i²) = 11.68959°, rounded to 11.69° then
  converted to radians. Use [MBA](https://ssd-api.jpl.nasa.gov/doc/sbdb_filter.html)
  semimajor axis limits of 2.0–3.2 au (149597870700 m/au) as tracer limits.
  This visual annulus omits individual eccentricities and selection effects.
