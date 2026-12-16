"""Check the external packing receipt on trusted Boat before extracting anything."""

import hashlib
import json
from pathlib import Path
import re
import sys
import tarfile


def check(ok):
    if not ok:
        raise ValueError("Invalid hardware pack")


def digest(stream):
    checksum = hashlib.sha256()
    for block in iter(lambda: stream.read(1024 * 1024), b""):
        checksum.update(block)
    return checksum.hexdigest()


def verify(prefix, sha):
    check(re.fullmatch("[0-9a-f]{40}", sha))
    receipt = Path(prefix + ".json")
    check(receipt.stat().st_size <= 4096)
    info = json.loads(receipt.read_bytes())
    check(info["sha"] == sha)
    archive = Path(prefix + ".tar.gz")
    size = archive.stat().st_size
    check(0 < size <= 256 * 1024**2)
    with archive.open("rb") as stream:
        check(info["archive"] == {"bytes": size, "sha256": digest(stream)})

    names = set()
    roots = set()
    hashes = {}
    total = 0
    dirs = 0
    manifest = None
    with tarfile.open(archive, "r|gz") as bundle:
        for item in bundle:
            name = item.name
            check(len(names) < 512 and name not in names)
            names.add(name)
            check(name == "." or re.fullmatch(r"\.(?:/[a-zA-Z0-9_+-][a-zA-Z0-9_.+-]*)+", name))
            if name != ".":
                roots.add(name.split("/")[1])
            check(not item.pax_headers and not item.linkname and not item.mode & 0o7000)
            check(not re.search(r"swiftshader|libcuda|nvidia|\.map$", name, re.I))
            if item.isdir():
                check(item.size == 0)
                dirs += 1
                continue
            check(item.type == tarfile.REGTYPE and item.size > 0)
            total += item.size
            check(total <= 768 * 1024**2)
            with bundle.extractfile(item) as stream:
                if name == "./MANIFEST":
                    check(item.size <= 65536)
                    manifest = stream.read()
                else:
                    hashes[name] = digest(stream)
    check(len(hashes) + 1 == info["files"] and dirs == info["directories"])
    check(total == info["bytes"] and sorted(roots) == info["roots"])
    check(hashes["./revision"] == hashlib.sha256((sha + "\n").encode()).hexdigest())
    expected = "".join(f"{hashes[p]}  {p}\n" for p in sorted(hashes)).encode()
    check(manifest == expected)
    check(info["manifest"] == {"bytes": len(expected), "sha256": hashlib.sha256(expected).hexdigest()})
    print("Verified", sha, len(names), "entries", total, "bytes")


if __name__ == "__main__":
    verify(*sys.argv[1:])
