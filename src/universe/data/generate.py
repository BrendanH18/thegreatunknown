"""Regenerate Sol's J2000 numbers in Boat using only Python's standard library."""
from math import atan2, cos, hypot, radians, sin, sqrt, tau
from pathlib import Path
import json
import os
import re
import sys
from urllib.request import Request, urlopen

cache = Path(sys.argv[1])
cache.mkdir(parents=True, exist_ok=True)
pck = "https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/"
groups = [
    "Mercury", "Venus", "Earth Moon", "Mars Phobos Deimos",
    "Jupiter Io Europa Ganymede Callisto",
    "Saturn Mimas Enceladus Tethys Dione Rhea Titan Hyperion Iapetus Phoebe",
    "Uranus Ariel Umbriel Titania Oberon Miranda", "Neptune Triton", "Pluto Charon",
]


def fetch(name, url):
    path = cache / name
    if not path.exists():
        agent = f"thegreatunknown/1.0 ({os.environ['SSD_CONTACT']})"
        with urlopen(Request(url, headers={"User-Agent": agent}), timeout=60) as response:
            path.write_bytes(response.read())
    return path.read_text()


# Read numeric vectors in active NAIF text kernel sections only.
kernel = {}
for file in ["gm_de440.tpc", "pck00011.tpc"]:
    for block in fetch(file, pck + file).split(r"\begindata")[1:]:
        for key, values in re.findall(r"(BODY\w+)\s*=\s*\(([^)]+)\)", block.split(r"\begintext")[0]):
            kernel[key] = [float(v.replace("D", "E")) for v in values.split()]


def orientation(body):
    if body == 607:  # Hyperion tumbles. Illustrative Saturn pole and 13-day roll.
        return [*orientation(699)[:3], 0, tau / (13 * 86400)]
    system = body // 100
    terms = kernel.get(f"BODY{system}_NUT_PREC_ANGLES", [])
    phases = [radians(x) for x in terms[::3 if system == 4 else 2]]
    key = f"BODY{body}_"

    def angle(field, suffix, trig):
        amplitudes = kernel.get(key + "NUT_PREC_" + suffix, [])
        assert len(amplitudes) <= len(phases)
        correction = sum(a * trig(p) for a, p in zip(amplitudes, phases))
        return radians(kernel[key + field][0] + correction)

    ra = angle("POLE_RA", "RA", sin)
    dec = angle("POLE_DEC", "DEC", cos)
    w = angle("PM", "PM", sin)
    rate = radians(kernel[key + "PM"][1]) / 86400
    if body == 399:  # USNO GMST at JD_TT 2451545.0. PCK Earth lags by ~0.047°.
        ut_hours = 12 - (64.184 - 0.355) / 3600
        w = radians(15 * (6.697375 - 0.065707485828 / 2 + 1.0027379 * ut_hours) - 90)

    eps = radians(84381.448 / 3600)

    def ecliptic(x, y, z):
        return x, cos(eps)*y + sin(eps)*z, -sin(eps)*y + cos(eps)*z

    x, y, z = ecliptic(cos(dec)*cos(ra), cos(dec)*sin(ra), sin(dec))
    # IAU meridian = cos(W) * ascending node + sin(W) * (pole cross node).
    u, v, t = ecliptic(-sin(ra)*cos(w) - cos(ra)*sin(dec)*sin(w),
                       cos(ra)*cos(w) - sin(ra)*sin(dec)*sin(w), cos(dec)*sin(w))
    if z < 0:
        x, y, z, rate = -x, -y, -z, -rate
    # Projected X and pole cross X have the same length. The ray is equatorial.
    assert hypot(y, z) >= 1e-8 and abs(x*u + y*v + z*t) < 1e-12
    return [x, y, z, atan2(z*v - y*t, u) % tau, rate]


def orbit(target, center):
    url = (f"https://ssd.jpl.nasa.gov/api/horizons.api?format=text&COMMAND={target}"
           f"&CENTER=500%40{center}&EPHEM_TYPE=ELEMENTS&TLIST=2451545.0"
           "&CSV_FORMAT=YES&REF_PLANE=ECLIPTIC&OUT_UNITS=KM-S")
    data = fetch(str(target), url)
    assert data.startswith("API VERSION: 1.2")
    assert f"({center})" in data.split("Center body name:")[1].splitlines()[0]
    identifier = target * 100 + 99 if target in (1, 2) else target
    assert f"({identifier})" in data.split("Target body name:")[1].splitlines()[0]
    assert "Ecliptic of J2000.0" in data and "GEOMETRIC osculating" in data
    row = data.split("$$SOE")[1].split("$$EOE")[0].split(",")
    assert float(row[0]) == 2451545
    e, q, inc, node, arg, mean, nu = [float(row[i]) for i in (2, 3, 4, 5, 6, 9, 10)]
    inc, node, arg, mean, nu = map(radians, (inc, node, arg, mean, nu))
    if target == 301:
        # Fit mean a by scaling v² (vis-viva), preserving r and flight path angle.
        a = 384400
        r = q * (1 + e) / (1 + e*cos(nu))
        scale = (2/r - 1/a) / (2/r - (1-e)/q)
        # Eccentricity vector in radial and negative transverse directions.
        c, s = scale*(1 + e*cos(nu)) - 1, scale*e*sin(nu)
        e = hypot(c, s)
        arg = (arg + nu - atan2(s, c)) % tau
        anomaly = atan2(s*sqrt(1-e*e), e*e + c)
        mean = (anomaly - e*sin(anomaly)) % tau
        q = a * (1-e)
    return [1000*q, e, inc, node, arg, mean]


def record(name, parent, code, elements):
    mu = kernel[f"BODY{code}_GM"][0] * 1e9
    return [name, parent, mu, orientation(code), elements]


rows = [record("Sun", None, 10, None)]
for system, group in enumerate(groups, 1):
    planet, *moons = group.split()
    primary = system * 100 + 99
    rows.append(record(planet, "sun", primary, orbit(system, 10)))
    for n, moon in enumerate(moons, 1):
        code = system * 100 + n
        rows.append(record(moon, planet.lower(), code, orbit(code, primary)))

with Path(__file__).with_name("j2000.ts").open("w") as out:
    print("// Generated by generate.py. See PROVENANCE.md for sources and assumptions.", file=out)
    print("// Name, parent, GM, [pole xyz, prime, spin], [q, e, i, node, argument, M] in SI.", file=out)
    print("// prettier-ignore\nexport const j2000 = [", file=out)
    for row in rows:
        print("  " + json.dumps(row, allow_nan=False).replace('"', "'") + ",", file=out)
    print("] as const", file=out)
