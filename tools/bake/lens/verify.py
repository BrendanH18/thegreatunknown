"""Independent check of every little-endian disc texel against Planck integrals."""
import hashlib
import math
import struct
import sys

WIDTH, HEIGHT = 512, 128
SIZE = WIDTH * HEIGHT * 16


def band_nm(centre, kelvin):
    return math.fsum(
        1 / (nm**5 * math.expm1(14387769 / (nm * kelvin)))
        for nm in (centre - 38.75 + i * 2.5 for i in range(32))
    )


def verify(path):
    with open(path, "rb") as handle:
        data = handle.read(SIZE + 1)
    if len(data) != SIZE:
        raise ValueError("expected exactly 1048576 bytes")
    white = [(nm, band_nm(nm, 5600)) for nm in (660, 540, 440)]
    peak = 0
    for i, rgba in enumerate(struct.iter_unpack("<4f", data)):
        row, col = divmod(i, WIDTH)
        radius = 12 / (1 + 3 * col / (WIDTH - 1))
        shift = 0.4 + row * 1.1 / (HEIGHT - 1)
        flux = (49 / (12 * radius)) ** 3 * 7 * (1 - math.sqrt(3 / radius))
        energy = flux * shift**4
        expected = [0.0] * 4
        if energy:
            temp = 4500 * shift * flux**0.25
            rgb = [band_nm(nm, temp) / norm for nm, norm in white]
            expected = [energy * v / max(rgb) for v in rgb] + [energy]
        for value, target in zip(rgba, expected):
            if not (0 <= value <= 1.5**4 and math.isclose(value, target, rel_tol=7e-8)):
                raise ValueError(f"invalid transfer at ({col}, {row}) {rgba}")
        peak = max(peak, rgba[3])
    print(f"{SIZE} bytes, peak {peak}, sha256 {hashlib.sha256(data).hexdigest()}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("usage: python3 verify.py output.bin")
    verify(sys.argv[1])
