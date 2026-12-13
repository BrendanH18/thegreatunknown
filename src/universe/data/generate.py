"""Regenerate Sol's J2000 numbers in Boat using only Python's standard library."""
from hashlib import sha256
from math import atan2, cbrt, cos, hypot, radians, sin, sqrt, tau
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
# SSD Planetary Physical Parameters [B], sidereal periods in Julian years.
years = [0.2408467, 0.61519726, 1.0000174, 1.8808476, 11.862615,
         29.447498, 84.016846, 164.79132, 247.92065]
# SSD Satellite Mean Elements P (days) for the two asynchronous satellites.
free_periods = {607: 21.276658, 609: 550.303910}
checksums = {
    "gm_de440.tpc": "924ddf4fb9ead9fe8a1aa55780bcabde40b09d00065d58226e24b68d8092f140",
    "pck00011.tpc": "3dff7b1dbeceaa01f25467767d3fa25816051c85d162d1edf04acb310ee28bb1",
}


def fetch(name, url):
    path = cache / name
    if not path.exists():
        agent = f"thegreatunknown/1.0 ({os.environ['SSD_CONTACT']})"
        with urlopen(Request(url, headers={"User-Agent": agent}), timeout=60) as response:
            path.write_bytes(response.read())
    data = path.read_bytes()
    if name in checksums and sha256(data).hexdigest() != checksums[name]:
        raise ValueError(f"Unexpected SHA-256 for {name}")
    return data.decode()


# Read numeric vectors in active NAIF text kernel sections only.
kernel = {}
for file in checksums:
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


def gm(code):
    return kernel[f"BODY{code}_GM"][0]  # km³/s²


def orbit(target, center, body, days):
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
    e, q = float(row[2]), float(row[3])
    inc, node, arg, nu = (radians(float(row[i])) for i in (4, 5, 6, 10))

    # Keep position and flight path angle, fitting speed to the sidereal period.
    # Horizons may use a different GM. Scale v²/GM, not just v².
    mu = gm(center) + gm(body)
    a = cbrt(mu * (days * 86400 / tau)**2)
    r = q * (1 + e) / (1 + e*cos(nu))
    scale = (2/r - 1/a) / (2/r - (1-e)/q)
    assert scale > 0
    # Reconstruct e cos(nu') and e sin(nu') from the scaled eccentricity vector.
    c, s = scale*(1 + e*cos(nu)) - 1, scale*e*sin(nu)
    e = hypot(c, s)
    assert 0 < e < 1
    arg = (arg + nu - atan2(s, c)) % tau
    anomaly = atan2(s*sqrt(1-e*e), e*e + c)
    mean = (anomaly - e*sin(anomaly)) % tau
    return [1000*a*(1-e), e, inc, node, arg, mean]


def record(name, parent, code, elements):
    return [name, parent, gm(code) * 1e9, orientation(code), elements]


rows = [record("Sun", None, 10, None)]
for system, group in enumerate(groups, 1):
    planet, *moons = group.split()
    primary = system * 100 + 99
    period = years[system - 1] * 365.25
    rows.append(record(planet, "sun", primary, orbit(system, 10, primary, period)))
    for n, moon in enumerate(moons, 1):
        code = system * 100 + n
        # A fixed spin model requires equal mean motion for synchronous moons.
        period = free_periods.get(code) or 360 / abs(kernel[f"BODY{code}_PM"][1])
        rows.append(record(moon, planet.lower(), code, orbit(code, primary, code, period)))

with Path(__file__).with_name("j2000.ts").open("w") as out:
    print("// Generated by generate.py. See PROVENANCE.md for sources and assumptions.", file=out)
    print("// Name, parent, GM, [pole xyz, prime, spin], [q, e, i, node, argument, M] in SI.", file=out)
    print("// prettier-ignore\nexport const j2000 = [", file=out)
    for row in rows:
        print("  " + json.dumps(row, allow_nan=False).replace('"', "'") + ",", file=out)
    print("] as const", file=out)
