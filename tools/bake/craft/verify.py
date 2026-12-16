"""Validate the complete SKIFF07 v1 file against the CPU reference."""
import hashlib
from pathlib import Path
import struct
import sys

HEADER = struct.Struct("<8s6I")
SIZE = HEADER.size + 128 * 128 * 8 * 4
REFERENCE = "8dffaf7aa1e1450c0b5848882d203a4beaf8d62e627e27b359f8b5a01b863bbf"


def verify(path):
    if not path.is_file() or path.stat().st_size != SIZE:
        raise ValueError("expected a 524320-byte regular file")
    with path.open("rb") as source:
        data = source.read(SIZE + 1)
    if len(data) != SIZE or HEADER.unpack_from(data) != (b"SKIFF07\0", 1, 128, 128, 8, 4, SIZE - HEADER.size):
        raise ValueError("invalid SKIFF07 v1 header or size")
    digest = hashlib.sha256(data).hexdigest()
    if digest != REFERENCE:
        raise ValueError(f"CPU reference mismatch, received {digest}")
    print(f"SKIFF07 v1 verified, {len(data)} bytes, SHA-256 {digest}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage: python3 verify.py output.bin")
    try:
        verify(Path(sys.argv[1]))
    except (OSError, ValueError) as error:
        sys.exit(str(error))
