"""Validate the isolated I181 assembly in a full private clone, from its root."""

from subprocess import check_output

ORIGIN = "e73ebfad12b9f857693ad254bc3a76a05442ec07"
EVENTS = "ca3246a04c49a3e57667f4a063533a6e09a88a48"
PARENT = "6740bf434db4b7e42c72b0fd3b9bbe56d1c66492"
CHECKS = "204fd36b8509f1807afb98a1723a64759c80832b"
NOTICE = "e43eab754e931222f66d4bac0d6760844f3e394c"
FLOW = ".github/workflows/checks.yml"
NOTES = {"tasks/ops/ci-boundary/" + name for name in ("verify.py", "HANDOFF.md")}


def git(*args):
    return check_output(("git", *args))


def require(condition, reason):
    if not condition:
        raise SystemExit(reason)


def inventory(ref):
    result = {}
    for raw in git("ls-tree", "-rz", ref).split(b"\0"):
        if raw:
            spec, path = raw.split(b"\t", 1)
            result[path.decode()] = spec
    return result


def file(ref):
    return git("show", f"{ref}:{FLOW}")


def job(raw):
    head, mark, tail = raw.partition(b"\npermissions:")
    require(mark and b"\npermissions:" not in tail, "missing or ambiguous job boundary")
    return head, mark + tail


def main():
    require(not git("status", "--porcelain"), "dirty checkout")
    require(git("show", "-s", "--format=%P", "HEAD").decode().strip() == PARENT, "wrong parent")
    require(git("show", "-s", "--format=%P", PARENT).decode().strip() == EVENTS, "wrong event base")
    base = inventory(ORIGIN)
    want = inventory(PARENT)
    got = inventory("HEAD")
    require(file(PARENT) == file(EVENTS), "changed parent workflow")
    require(job(file(EVENTS))[1] == job(file(ORIGIN))[1], "unexpected event baseline job")
    require(job(file(ORIGIN))[0] == job(file(CHECKS))[0], "unexpected source event")
    events, _ = job(file(EVENTS))
    _, steps = job(file(CHECKS))
    require(file("HEAD") == events + steps, "changed event or job")
    changed = set()
    for ref, count in ((CHECKS, 9), (NOTICE, 3)):
        tree = inventory(ref)
        require(base.keys() <= tree.keys(), "input removed a path")
        delta = {p: sig for p, sig in tree.items() if base.get(p) != sig}
        require(len(delta) == count and not changed.intersection(delta), "input scope")
        for path, sig in sorted(delta.items()):
            if path == FLOW:
                require(ref == CHECKS and got[path].startswith(b"100644 blob "), "workflow mode")
                want[path] = got[path]
            else:
                require(want.get(path) == base.get(path), "input collides with " + path)
                want[path] = sig
            print(ref, path)
        changed.update(delta)
    require(FLOW in changed, "missing workflow")
    for path in NOTES:
        require(path not in want and got.get(path, b"").startswith(b"100644 blob "), "assembly note")
        want[path] = got[path]
    mismatch = sorted(p for p in got.keys() | want.keys() if got.get(p) != want.get(p))
    require(not mismatch, "unexpected paths " + repr(mismatch))
    print("11 exact inputs, assembled workflow and two review files. Full inventory matched.")


if __name__ == "__main__":
    main()
