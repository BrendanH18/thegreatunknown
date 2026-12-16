"""Validate TGU Earth transport with an independent optical depth integral."""
from hashlib import sha256
from math import exp, hypot, isclose, isfinite, sqrt
from statistics import mean, pstdev
from struct import iter_unpack, unpack_from
from sys import argv
from zlib import crc32


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def reference(x, y):
    radius = 6371008.4
    h = 120000 * (y / 95) ** 2
    r = radius + h
    horizon = -sqrt(1 - (radius / r) ** 2)
    u = x / 191
    mu = horizon + (1 - horizon) * u * (u + 0.1) / 1.1
    impact = r * sqrt(1 - mu ** 2)
    start = r * mu
    end = sqrt((radius + 120000) ** 2 - impact ** 2)
    step = (end - start) / 4096
    heights = [hypot(impact, start + step * (i + 0.5)) - radius for i in range(4096)]
    air = sum(exp(-z / 8500) for z in heights)
    fog = sum(exp(-z / 1200) for z in heights)
    ozone = sum(max(0, 1 - abs(z - 25000) / 15000) for z in heights)
    return [exp(-step * 1e-6 * (air * a + 4.44 * fog + ozone * o))
            for a, o in zip((5.802, 13.558, 33.1), (0.65, 1.881, 0.085))]


def verify(data):
    require(len(data) == 426008, "incorrect file size")
    require(unpack_from("<4sI6H", data) == (b"TGUE", 1, 192, 96, 64, 32, 256, 256),
            "incorrect Earth header")
    require(crc32(data[:-4]) == unpack_from("<I", data, -4)[0], "CRC mismatch")
    direct = list(iter_unpack("<4e", data[20:147476]))
    sky = list(iter_unpack("<4e", data[147476:163860]))
    for table, limit in ((direct, 1), (sky, 0.04)):
        for pixel in table:
            require(pixel[3] == 0 and all(isfinite(v) and 0 <= v <= limit for v in pixel),
                    "invalid radiance or padding")
    for x in (0, 3, 21, 96, 191):
        for y in (0, 8, 40, 85, 95):
            for v, ref in zip(direct[192*y+x], reference(x, y)):
                require(isclose(v, ref, abs_tol=0.00055), "direct integral mismatch")
    for i, expected in ((0, (0, 0, 0)), (32, (0.00285, 0.00180, 0.00193)),
                        (63, (0.00583, 0.01140, 0.02281)),
                        (1056, (0.00305, 0.00268, 0.00544)),
                        (2047, (0.00409, 0.00793, 0.01878))):
        require(all(isclose(a, b, rel_tol=0.01) for a, b in zip(sky[i], expected)),
                "diffuse order mismatch")
    cloud = [data[163860+c:-4:4] for c in range(4)]
    for c, layer in enumerate(cloud):
        require(min(layer) == 0 and max(layer) == 161 and 80 < mean(layer) < 100
                and 44 < pstdev(layer) < 57, "invalid cloud extinction")
        require(mean(abs(a-b) for a, b in zip(layer, cloud[c-1])) > 20, "duplicate layers")
        require(mean(abs(layer[i]-layer[i+255]) for i in range(0, len(layer), 256)) < 30,
                "longitude seam")
        require(mean(abs(a-b) for a, b in zip(layer[:256], layer[-256:])) < 30, "latitude seam")
    print("TGUE v1", len(data), sha256(data).hexdigest(), "peak sky", max(map(max, sky)))


if __name__ == "__main__":
    require(len(argv) == 2, "usage: python3 verify.py output.bin")
    with open(argv[1], "rb") as source:
        verify(source.read(426009))
