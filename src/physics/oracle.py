"""Run python3 src/physics/oracle.py with Node 24. Standard library only."""

import json
import math
import subprocess
from decimal import Decimal as D, getcontext
from pathlib import Path

getcontext().prec = 88
PI = D("3.141592653589793238462643383279502884197169399375105820974944592307816406286208998628034825")


def trig(t, hyper=False):
    if hyper:
        p = t.exp()
        return (p - 1 / p) / 2, (p + 1 / p) / 2
    s, c = t, D(1)
    ds, dc = s, c
    for k in range(2, 100, 2):
        dc *= -t * t / (k * (k - 1))
        ds *= -t * t / (k * (k + 1))
        s += ds
        c += dc
        if abs(dc) < D("1e-87"):
            break
    return s, c


def reference(q, e, mu, t, epoch, m0, node, inc, arg):
    if e == 1:
        m = m0 + (t - epoch) * (mu / (2 * q**3)).sqrt()
    else:
        a = q / abs(e - 1)
        m = m0 + (t - epoch) * (mu / a**3).sqrt()
        if e < 1:
            m = m.remainder_near(2 * PI)

    # Bisect the original implicit equation directly in high precision.
    def residual(u):
        if e == 1:
            return u + u**3 / 3 - abs(m)
        s, _ = trig(u, e > 1)
        return (e * s - u if e > 1 else u - e * s) - abs(m)

    lo, hi = D(0), PI if e < 1 else D(4)
    while residual(hi) < 0:
        hi *= 2
    for _ in range(310):
        u = (lo + hi) / 2
        if residual(u) < 0:
            lo = u
        else:
            hi = u
    u = u.copy_sign(m) if m else D(0)
    if e == 1:
        x, y = q * (1 - u*u), 2 * q * u
    else:
        s, c = trig(u, e > 1)
        x = a * (c - e) if e < 1 else a * (e - c)
        y = a * abs(1 - e*e).sqrt() * s

    # True-anomaly velocity and three independent rotations.
    r = (x*x + y*y).sqrt()
    k = (mu / (q * (1 + e))).sqrt()
    vx, vy = -k * y / r, k * (e + x / r)

    def rotate(x, y):
        s, c = trig(arg)
        x, y = c*x - s*y, s*x + c*y
        s, c = trig(inc)
        y, z = c*y, s*y
        s, c = trig(node)
        return [float(c*x - s*y), float(s*x + c*y), float(z)]

    return rotate(x, y) + rotate(vx, vy)


def fixtures():
    for e, t in [(0.61, -13000), (1, 14000), (1.3, 50000)]:
        yield 7e6, e, 3.986004418e14, t, 37, 0.16
    for e in [1-2**-53, 1-1e-12, 1, 1+1e-12, 1+2**-52]:
        yield 7e6, e, 3.986004418e14, -13000, 0, 0
    yield 1, 0.5, 1, 1e9, -4000, 0.56
    for e in [0, 0.003, 0.5, 0.95, 0.9999, 1-1e-9, 1-1e-15, 1, 1+1e-15, 1+1e-9, 1.002, 1.5, 30]:
        for t in [0, 1e-5, -1, 100, -1e4, 1e6, -1e9, 1e11]:
            yield 7e6, e, 3.986004418e14, t, 0, 0
        for m in [1e-25, -1e-17, 1e-10, -1e-5, 0.5, 2.9]:
            yield 3e9, e, 1.327128e20, 0, 0, m
    for m in [1e12, -1e20, 1e100, -1e280]:
        yield 7e6, 2.5, 3.986004418e14, 0, 0, m


cases = [(*args, 0.8, 2.1, -0.3) for args in fixtures()]
for e in [1-2**-53, 1+2**-52]:
    cases.append((1, e, 1, 0, 0, 1e-24, 0, 0, 0))
for sign in [-1, 1]:
    cases.append((1, 1-2**-53, 1, 0, 0, sign * (math.pi - 2**-30), 0, 0, 0))

# Pass exactly the same doubles to Node and Decimal. Fail on a nonfinite
# result (JSON null) or a relative error outside the test envelope.
runner = """
import {readFileSync} from 'node:fs'
import {propagate} from './conics.ts'
const cases = JSON.parse(readFileSync(0))
const result = cases.map(([periapsis,eccentricity,mu,time,epoch,meanAnomaly,
                            ascendingNode,inclination,argumentOfPeriapsis])=>{
  const p={},v={}
  propagate({periapsis,eccentricity,epoch,meanAnomaly,ascendingNode,inclination,
             argumentOfPeriapsis},mu,time,{position:p,velocity:v})
  return [p.x,p.y,p.z,v.x,v.y,v.z]
})
console.log(JSON.stringify(result))
"""
actual = json.loads(subprocess.check_output(
    ["node", "--input-type=module", "-e", runner], cwd=Path(__file__).parent,
    input=json.dumps(cases), text=True,
))
worst = {}
for args, sample in zip(cases, actual, strict=True):
    expected = reference(*map(D, args))
    q, e, mu, t, epoch, m, *_ = args
    turns = 0 if e >= 1 else abs(t-epoch) * math.sqrt(mu / (q / (1-e))**3) / math.tau
    group = "multi-turn" if turns >= 1 else "far escape" if abs(m) >= 1e12 else "ordinary"
    distance = math.dist(sample[:3], expected[:3])
    rp = distance / math.hypot(*expected[:3])
    rv = math.dist(sample[3:], expected[3:]) / math.hypot(*expected[3:])
    if max(rp, rv) > (1e-7 if turns >= 1 else 1e-13):
        raise ArithmeticError((args, sample, expected, rp, rv))
    if group == "far escape" or abs(m) > 3:
        print("M", m, "expected", expected, "position error (m)", distance, "relative", rp, rv)
    prev = worst.get(group, (0, 0))
    worst[group] = max(prev[0], rp), max(prev[1], rv)
print(len(cases), "cases, worst relative position and velocity errors", worst)
