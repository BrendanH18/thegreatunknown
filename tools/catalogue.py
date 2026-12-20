"""Boat-only build of the pinned HYG neighbourhood. See public/catalogue/README.md."""

import argparse
import csv
import gzip
import hashlib
import io
import json
import math
import struct
from pathlib import Path
from urllib.request import urlopen

COMMIT = "53e3df311869e813ace5f1ad2ec4ce909f13256c"
URL = f"https://codeberg.org/astronexus/hyg/media/commit/{COMMIT}/data/hyg/CURRENT/hyg_v44.csv.gz"
SHA256 = "00b349893b9a53106dd488d8371e8d2fa586043e500bb3cdb8bff3931682197d"
OUTPUT = Path(__file__).resolve().parents[1] / "public/catalogue/hyg-4.4.bin"
BRIGHT = OUTPUT.with_name("bright-4.4.bin")
LY = 9_460_730_472_580_800
PC = 648000 / math.pi * 149_597_870_700
EPSILON = math.radians(84381.448 / 3600)
SCALE = 10_000_000


def position(ra, dec, distance):
    if not (0 <= ra < 24 and -90 <= dec <= 90):
        raise ValueError("Invalid HYG direction")
    a, d = math.radians(15 * ra), math.radians(dec)
    x = distance * math.cos(d) * math.cos(a)
    y = distance * math.cos(d) * math.sin(a)
    z = distance * math.sin(d)
    c, s = math.cos(EPSILON), math.sin(EPSILON)
    axes = (x, c * y + s * z, c * z - s * y)
    result = [round(v * SCALE) for v in axes]
    if any(math.floor(v / 10) != n // (10 * SCALE) for v, n in zip(axes, result)):
        raise ValueError("Quantization changed a cell")
    return result


def select(rows):
    previous = -1
    for r in rows:
        key, distance = int(r["id"]), float(r["dist"]) * PC / LY
        if key <= previous or not math.isfinite(distance) or distance < 0:
            raise ValueError("Invalid HYG order, duplicate ID or invalid distance")
        previous = key
        if (key == 0) != (distance == 0) or (key == 0) != (r["proper"] == "Sol"):
            raise ValueError("Ambiguous Sol")
        if distance > 100:
            continue
        coords = position(float(r["ra"]), float(r["dec"]), distance)
        magnitude = float(r["absmag"])
        component, primary = int(r["comp"]), int(r["comp_primary"])
        if not math.isfinite(magnitude) or component < 1 or primary < 0:
            raise ValueError("Invalid photometry or component")
        ids = [int(r[k]) if r[k] else None for k in ("hip", "hd", "hr")]
        yield [key, *ids, r["gl"], r["bf"], r["proper"], component, primary,
               r["base"], *coords, r["spect"], magnitude]


def build(archive):
    if hashlib.sha256(archive).hexdigest() != SHA256:
        raise ValueError("Unexpected HYG 4.4 archive SHA-256")
    with gzip.open(io.BytesIO(archive), "rt", encoding="utf-8", newline="") as f:
        stars = list(select(csv.DictReader(f, strict=True)))
    if len(stars) != 4049 or stars[0][0] != 0:
        raise ValueError("Unexpected HYG coverage")
    data = json.dumps(stars, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
    # Suppress timestamp and file name. GzipFile also fixes the OS byte.
    out = io.BytesIO()
    with gzip.GzipFile(fileobj=out, mode="wb", mtime=0, compresslevel=9) as f:
        f.write(data.encode())
    return out.getvalue()


def bright_sky(archive):
    """An optical supplement, disjoint from the navigable neighbourhood."""
    if hashlib.sha256(archive).hexdigest() != SHA256:
        raise ValueError("Unexpected HYG 4.4 archive SHA-256")
    points = []
    with gzip.open(io.BytesIO(archive), "rt", encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f, strict=True):
            parsecs = float(row["dist"])
            distance = parsecs * PC / LY
            magnitude = float(row["mag"])
            if distance <= 100 or parsecs >= 100000 or magnitude > 6.5:
                continue
            ticks = position(float(row["ra"]), float(row["dec"]), distance)
            xyz = [axis / SCALE * LY for axis in ticks]
            # Ballesteros (2012), equation 14. Neutral tint without B-V.
            temperature = 6600
            if row["ci"]:
                colour = min(2, max(-0.4, float(row["ci"]))) * 0.92
                temperature = 4600 * (1 / (colour + 1.7) + 1 / (colour + 0.62))
            absolute = magnitude - 5 * math.log10(parsecs / 10)
            if not all(math.isfinite(v) for v in [*xyz, absolute, temperature]):
                raise ValueError("Invalid distant starlight")
            points.append((magnitude, int(row["id"]), struct.pack("<5f", *xyz, absolute, temperature)))
    if len(points) != 8114:
        raise ValueError("Unexpected distant HYG coverage")
    return b"".join(entry[2] for entry in sorted(points))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, help="local copy of hyg_v44.csv.gz")
    parser.add_argument("--check", action="store_true", help="compare without writing")
    args = parser.parse_args()
    if args.source:
        source = args.source.read_bytes()
    else:
        with urlopen(URL, timeout=60) as response:
            source = response.read()
    for path, payload in [(OUTPUT, build(source)), (BRIGHT, bright_sky(source))]:
        print(f"{path.name} {len(payload)} bytes {hashlib.sha256(payload).hexdigest()}")
        if args.check:
            if payload != path.read_bytes():
                raise SystemExit(f"{path.name} differs from pinned product")
            print("Byte-identical catalogue")
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(payload)
