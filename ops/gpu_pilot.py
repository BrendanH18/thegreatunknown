"""Lead-only local control for the rehearsed C1701 flight. See RUNPOD.md."""
import fcntl
import hashlib
import http.client
import ipaddress
import json
import os
import re
import secrets
import signal
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone
from decimal import Decimal as D, ROUND_CEILING
from pathlib import Path

BASE = Path("/home/pi/code/thegreatunknown/artifacts/ops/runpod")
PREVIOUS = "c45c8f7b20e9ffbfe7991a80a122aa1990b172bc"
SECOND = "1348cf3e01ba75cd8af2e12fe054902f58d1b068"
REV = "8d79e133dbe99a8f216bf4dfc847165ea39404db"
SHA = "a8c399fe6fa5abaccfd9e8e4491b602cf2961525ff0d0bb5c6e08797ec873e19"
MANIFEST = "2f44d581586b0f3f266b1bb8d454a405d87b14767d1d904037f22d0ec1160445"
ARCHIVE_SIZE = 248317905
HISTORY = (
    ("G003", PREVIOUS, "effda0609d5efd0cc6e29e4531129741bdad4938fb837f9eef5383656ca50e87"),
    ("G004", SECOND, "0d77072bd0c10bddf7054af75b836fb8806365fe0868a428d1d6bcc0b7557b40"),
    ("G005", REV, SHA),
    ("G007", REV, SHA),
)
IMAGE = "runpod/pytorch:1.0.2-cu1281-torch280-ubuntu2404"
GPU = "NVIDIA GeForce RTX 4090"
DISK, SECONDS, MARGIN = 20, 720, 300
DISK_RATE = D("0.10")
LIMIT, PROFILING = D("9.57"), D("2.00")
RESULTS = {"summary.json", "flight.json", "orbit.png", "burn.png"}


class Refused(Exception):
    """Messages are fixed by the client. Never log provider bodies or headers."""


def check(ok, what):
    if not ok:
        raise Refused(what)


def stamp(seconds):
    return datetime.fromtimestamp(seconds, timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def api(key):
    def call(method, path, payload=None):
        connection = http.client.HTTPSConnection("api.runpod.io", timeout=15)
        try:
            connection.request(method, "/v2" + path, json.dumps(payload) if payload else None,
                               {"Authorization": "Bearer " + key, "Content-Type": "application/json",
                                "Accept": "application/json"})
            reply = connection.getresponse()
            if reply.status == 404 and method == "GET" and path.startswith("/pods/"):
                return None
            if reply.status // 100 != 2:
                raise Refused(method + " HTTP " + str(reply.status))
            return None if method == "DELETE" else json.load(reply, parse_float=D)
        finally:
            connection.close()
    return call


def write_ledger(jobs):
    new = BASE / "ledger.tmp"
    with new.open("w") as f:
        json.dump(jobs, f, indent=2)
        f.flush()
        os.fsync(f.fileno())
    new.replace(BASE / "ledger.json")
    fd = os.open(BASE, os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def pods(call):
    data = call("GET", "/pods")
    check(data["pagination"]["hasNextPage"] is False, "Check additional account pages")
    return data["pods"]


def check_history(jobs):
    # G006 was offline. A fourth reservation is final even if the POST fails.
    check(isinstance(jobs, list) and len(jobs) in (3, 4), "Missing or unexpected history")
    for job, (task, rev, artifact) in zip(jobs, HISTORY):
        check(job.get("task") == task and job.get("revision") == rev and
              job.get("archive") == artifact and
              re.fullmatch("tgu-" + task.lower() + "-[a-f0-9]{14}", job.get("name", "")),
              "Unexpected project history")
    check({j["name"] for j in jobs} == {p.name for p in BASE.glob("tgu-g*")},
          "Ledger and evidence disagree")
    check(all((BASE / j["name"]).is_dir() and not (BASE / j["name"]).is_symlink()
              for j in jobs), "Missing evidence directory")


def previous_usage(call, jobs):
    check(len(jobs) == 3, "Require three prior leases and no fourth reservation")
    audited_usage(call, jobs)
    check(not any(j.get("hardwareFlight") for j in jobs), "Flight already completed")


def audited_usage(call, jobs):
    # check_history has already bound the tasks, revisions and archives.
    check(len(jobs) in (3, 4), "Unexpected billing history")
    check(all(j.get("id") and j.get("deleted") and j.get("settled") for j in jobs),
          "Resolve all prior leases first")
    check(len({identifier(j["id"]) for j in jobs}) == len(jobs), "Duplicate billing identity")
    total = D(0)
    for job in jobs:
        charge = D(job["settled"])
        check(charge > 0 and charge == D(job["billing"]["totalAmount"]), "Prior usage discrepancy")
        # Require a current matching reading for each charge, including billed time.
        copy = dict(job)
        del copy["settled"]
        bill(call, copy)
        check(copy.get("settled") == job["settled"] and copy["billing"] == job["billing"],
              "Reconcile changed billing before launch")
        total += charge
    check(total <= min(PROFILING, LIMIT), "Allowance exhausted")
    return total


def reserve(call, jobs, now):
    check(all(j.get("settled") and j.get("deleted") for j in jobs), "Unresolved reservation")
    check(not pods(call), "Account has active or retained Pods")
    balance = call("GET", "/billing/balance")
    check(balance["billingMode"] == "PREPAID", "Prepaid required")
    catalog = call("GET", "/catalog/gpus?include=AVAILABILITY&product=POD&cloud=SECURE&count=1")
    card, = [g for g in catalog["gpus"] if g["id"] == GPU]
    check(card["availability"] in {"HIGH", "MEDIUM", "LOW"}, "No selected GPU")
    rate = D(str(card["price"]["secure"]))
    check(0 < rate <= D("0.89"), "Compute price out of range")
    # The shortest calendar month overestimates per-second disk cost.
    worst = (rate + DISK * DISK_RATE / (28 * 24)) * (SECONDS + MARGIN) / 3600
    hold = worst.quantize(D(".01"), rounding=ROUND_CEILING)
    paid = [D(j["settled"]) for j in jobs]
    check(all(v >= 0 for v in paid), "Invalid ledger")
    used = sum(paid, D(0))
    check(used + hold <= min(PROFILING, LIMIT), "Allowance exhausted")
    check(D(str(balance["balanceAmount"])) >= hold, "Insufficient prepaid credit")
    return dict(name="tgu-g007-" + secrets.token_hex(7), task="G007", revision=REV,
                archive=SHA, previous=str(used), reserve=str(hold), created=stamp(now),
                stopAt=stamp(now + SECONDS), gpu=GPU, hourly=str(rate), diskGB=DISK,
                diskGBMonth=str(DISK_RATE), marginSeconds=MARGIN)


def request(job, public):
    return dict(name=job["name"], gpu={"id": GPU, "count": 1}, disk=DISK, image=IMAGE,
                env={"PUBLIC_KEY": public, "NVIDIA_DRIVER_CAPABILITIES": "all"},
                cloud="SECURE", ports=["22/tcp"], stopAt=job["stopAt"],
                restarts={"policy": "NEVER", "terminateOnExit": True})


def verify(job, pod):
    check(pod["name"] == job["name"] and pod["id"] == job["id"], "Unexpected Pod")
    check(pod["cloud"] == "SECURE" and pod["image"] == IMAGE, "Unexpected cloud or image")
    check(pod["gpu"]["count"] == 1 and pod["gpu"]["id"] == GPU, "Unexpected GPU")
    check(pod["disk"] == DISK and set(pod["ports"]) == {"22/tcp"}, "Unexpected disk or port")
    mounts = pod["mounts"]
    check(isinstance(mounts, dict) and all(v is None for v in mounts.values()), "Storage attached")
    check(pod["locked"] is False and pod["restarts"]["policy"] == "NEVER" and
          pod["restarts"]["terminateOnExit"] is True, "Unsafe lifecycle")
    check(datetime.fromisoformat(pod["stopAt"].replace("Z", "+00:00")) ==
          datetime.fromisoformat(job["stopAt"].replace("Z", "+00:00")), "Incorrect deadline")
    rate = D(str(pod["cost"]))
    check(0 < rate <= D(job["hourly"]), "Unexpected price")
    job.update(confirmedHourly=str(rate), confirmedStop=job["stopAt"], mounts=0,
               cloud="SECURE", restart="NEVER", locked=False, image=IMAGE)


def identifier(value):
    check(re.fullmatch("[A-Za-z0-9_-]{4,80}", value), "Invalid Pod ID")
    return value


def find(call, job):
    matches = [p for p in pods(call) if p["name"] == job["name"]]
    check(len(matches) <= 1, "Duplicate job names. Reconcile manually")
    if matches:
        job["id"] = identifier(matches[0]["id"])


def cleanup(call, job):
    # Never send another POST after an ambiguous result.
    for i in range(5):
        try:
            if not job.get("id"):
                find(call, job)
            if job.get("id"):
                path = "/pods/" + identifier(job["id"])
                live = call("GET", path)
                if live is not None:
                    check(live["name"] == job["name"] and live["id"] == job["id"],
                          "Unexpected Pod")
                if live is None or live.get("status") == "TERMINATED":
                    check(not any(p["id"] == job["id"] or p["name"] == job["name"]
                                  for p in pods(call)), "Still listed")
                    job["deleted"] = stamp(time.time())
                    print("Deletion verified", flush=True)
                    return
                call("DELETE", path)
        except Exception:
            pass
        time.sleep(3)
    raise Refused("Check outstanding reservation and Pod inventory immediately")


def bill(call, job):
    check(job.get("deleted"), "Deletion unconfirmed")
    path = "/billing/pods?bucketSize=hour&lastN=168&podId=" + identifier(job["id"])
    response = call("GET", path)
    rows = response["records"]
    check(all(r["podId"] == job["id"] for r in rows), "Wrong billing identity")
    check(response["metadata"]["recordCount"] == len(rows), "Incomplete billing result")
    check(all(D(str(r[k])) >= 0 for r in rows for k in
              ("totalAmount", "diskAmount", "gpuAmount", "timeBilledMs")), "Unexpected billing row")
    total = sum((D(str(r["totalAmount"])) for r in rows), D(0))
    ms = sum(r["timeBilledMs"] for r in rows)
    if job.get("settled"):
        check(D(job["settled"]) == total and ms > 0, "Final bill changed. Reconcile manually")
    if total > 0 and ms > 0:
        job["billing"] = {key: str(sum(D(str(r[key])) for r in rows)) for key in
                          ("totalAmount", "gpuAmount", "diskAmount", "timeBilledMs")}
        print("Provider reports USD", total, "for", ms, "ms", flush=True)
        # Keep reservation through the provider's current hour and reporting lag.
        deleted = datetime.fromisoformat(job["deleted"].replace("Z", "+00:00")).timestamp()
        if time.time() > deleted + 7200 and job.get("previousTotal") == str(total):
            job["settled"] = str(total)
        job["previousTotal"] = str(total)
    if not job.get("settled"):
        print("Reservation retained pending billing reconciliation", flush=True)

def remote_args(direct, private):
    ip = ipaddress.IPv4Address(direct["host"])
    port = int(direct["port"])
    check(ip.is_global and not ip.is_multicast and 0 < port <= 65535
          and direct["username"] == "root", "Invalid direct SSH mapping")
    return ["ssh", "-F", "/dev/null", "-T", "-p", str(port), "-i", str(private),
            "-o", "IdentityAgent=none", "-o", "ForwardAgent=no", "-o", "IdentitiesOnly=yes",
            "-o", "BatchMode=yes", "-o", "ConnectTimeout=7", "-o", "StrictHostKeyChecking=accept-new",
            "-o", "GlobalKnownHostsFile=/dev/null", "-o", "UserKnownHostsFile=" + str(private.parent / "hosts"),
            "root@" + str(ip)]


def accept_flight(out):
    report = json.loads((out / "summary.json").read_bytes())
    view = {"width": 2560, "height": 1440}
    backend = report.get("backend")
    check(report.get("schema") == 1 and report.get("sha") == REV and report.get("mode") == "hardware" and
          report.get("verified") is True and report.get("completed") is True and
          backend in ("webgpu", "webgl2") and report.get("requestedBackend") == backend and
          report.get("result") == "hardware-" + backend and "failure" not in report and
          report.get("viewport") == view, "Not a verified hardware flight")
    start = report.get("startup", {})
    check(start.get("isolated") is True and start.get("sha") == REV and
          start.get("backend") == backend and all(start.get(k) == v for k, v in view.items()) and
          0 < start.get("ready", 0) < float("inf"), "Wrong build or drawing size")
    trace = json.loads((out / "flight.json").read_bytes())
    process = report.get("process", {})
    check(process.get("stable") is True and process.get("cpuAdvanced") is True and
          trace.get("hidden") is False and trace.get("overflow") is False,
          "Interrupted or incomplete flight")
    actual = [report.get(k, {}) for k in ("canvas", "finalCanvas")]
    check(all(c.get("sameCanvas") is True and c.get("live") is True and
              c.get("mixed") is False and c.get("backend") == backend for c in actual),
          "Missing active flight canvas")
    vendor = {"vendor": "nvidia", "renderer": "nvidia"}
    check(all(report.get(k, {}).get("stack") == vendor and report[k].get("gl") == "nvidia"
              for k in ("graphics", "finalGraphics")), "Unconfirmed graphics stack")
    if backend == "webgl2":
        attempts = report.get("attempts", [])
        check(report.get("choice") == "angle-gl" and process.get("bound") is True and
              report.get("workUnit") == "draw-call" and trace.get("adapters") == [] and
              all(c.get("unmasked") == vendor for c in actual) and
              [a.get("choice") for a in attempts] == ["angle", "surfaceless"] and
              all(a.get("failure") in ("no-adapter", "webgpu-unavailable") and
                  not a.get("adapter") for a in attempts), "Unverified GL fallback")
    else:
        check(report.get("choice") in ("angle", "surfaceless") and
              report.get("workUnit") == "queue-submit" and trace.get("adapters") and
              all(a.get("vendor") == "nvidia" and a.get("isFallbackAdapter") is False and
                  a.get("architecture") != "software" for a in trace["adapters"]),
              "Unverified WebGPU adapter")
    activity = report.get("activity", [])
    check(len(activity) == 2 and not report.get("sensorError") and all(
          a.get("verified") is True and a.get("increased", 0) >= 2 for a in activity),
          "Uncorroborated burn activity")
    events = trace.get("inputs", [])
    phases = ["first", "coast", "second", "cut"]
    fuel = report.get("readings", [])
    check(len(fuel) == 3 and 18000 == fuel[0] > fuel[1] > fuel[2] >= 0 and
          events == report.get("inputs") and [e.get("stage") for e in events] == phases and
          all(e.get("trusted") is True and e.get("down") is (i % 2 == 0) for i, e in enumerate(events)) and
          all(report.get("stages", {}).get(k, {}).get("submits", 0) > 0 for k in ["opening", *phases]),
          "Missing input or flight activity")
    for width, bpp in [(8192, 4), (8192, 1), (2048, 4)]:
        check(any(u.get("stage") == "opening" and u.get("mip") == 0 and
                  u.get("width") == width and u.get("height") == width // 2 and
                  u.get("bytes") == width * width * bpp // 2 for u in trace.get("uploads", [])),
              "Missing Earth upload")
    pixels = report.get("pixels", [])
    area = view["width"] * view["height"]
    check(len(pixels) == 2 and all(p.get("area") == area and p.get("blue", 0) > .001 * area
          and p.get("bright", 0) > .0003 * area for p in pixels), "Missing flight pixels")
    for name in ("burn.png", "orbit.png"):
        with (out / name).open("rb") as image:
            header = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
            dimensions = view["width"].to_bytes(4, "big") + view["height"].to_bytes(4, "big")
            check(image.read(24) == header + dimensions,
                  "Missing 1440p flight capture")


def transfer(call, job, private, out, archive, cutoff):
    check(re.fullmatch(r"tgu-g[0-9]{3}-[a-f0-9]{14}", job["name"]), "Invalid transfer directory")
    command = None

    def ssh(script, seconds=12, source=subprocess.DEVNULL):
        left = min(seconds, cutoff - time.monotonic())
        check(left > 0, "End of transfer window")
        return subprocess.run(command + [script], stdin=source, stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL, timeout=left)

    path = "/pods/" + job["id"]
    while time.monotonic() < cutoff - 240:
        current = call("GET", path)
        verify(job, current)
        check(current["status"] not in {"ERROR", "EXITED", "TERMINATED"}, "Startup failed")
        direct = (current.get("ssh") or {}).get("direct")
        if direct and direct.get("host") and direct.get("port"):
            command = remote_args(direct, private)
            if not ssh("true").returncode:
                break
        time.sleep(5)
    else:
        raise Refused("Direct SSH unavailable")
    print("Direct SSH ready. Transferring the rehearsed archive", flush=True)
    # The sealed runner inventories every file below its working directory.
    # Neither the transport archive nor shell redirections belong in it.
    prefix = "set -eu; umask 077; cd /tmp/" + job["name"] + "; "
    setup = ("set -eu; umask 077; mkdir /tmp/" + job["name"] + "; "
             "cd /tmp/" + job["name"] + "; cat > flight.tgz")
    with archive.open("rb") as stream:
        check(not ssh(setup, 240, stream).returncode, "Archive transfer failed")
    check(cutoff - time.monotonic() >= 160, "Insufficient time for profile and export")
    unpack = (prefix + "echo '" + SHA + "  flight.tgz' | sha256sum --quiet -c -; "
              "mkdir payload; tar xzf flight.tgz -C payload; cd payload; "
              "echo '" + MANIFEST + "  MANIFEST' | sha256sum --quiet -c -")
    check(not ssh(unpack, 30).returncode, "Archive integrity or unpack failure")
    print("Archive verified. Starting isolated hardware flight", flush=True)
    payload = prefix + "cd payload; "
    status = ssh(payload + "bash run.sh hardware >../run.log 2>&1", 125).returncode
    job["profileExit"] = status
    read = payload + "cd results-hardware; "
    manifest = ssh(read + "head -c 1025 CHECKSUMS")
    check(not manifest.returncode and 0 < len(manifest.stdout) <= 1024
          and manifest.stdout.endswith(b"\n"), "Missing or truncated output manifest")
    (out / "CHECKSUMS").write_bytes(manifest.stdout)
    saved = {}
    for line in manifest.stdout.decode("ascii").splitlines():
        match = re.fullmatch(r"([a-f0-9]{64})  \./([a-z.]+)", line)
        check(match is not None, "Invalid result manifest")
        digest, name = match.groups()
        check(name in RESULTS and name not in saved, "Unrecognized result")
        received = ssh(read + "head -c 16777217 " + name, 25)
        check(not received.returncode and 0 < len(received.stdout) <= 16777216
              and hashlib.sha256(received.stdout).hexdigest() == digest,
              "Export integrity failure")
        (out / name).write_bytes(received.stdout)
        saved[name] = digest
    job["outputs"] = saved
    check(status == 0 and saved.keys() == RESULTS, "Profile failed or incomplete. Inspect exported evidence")
    accept_flight(out)
    job["hardwareFlight"] = True


def run(call, jobs, keypath, archive):
    now = int(time.time())
    cutoff = time.monotonic() + SECONDS - 60
    job = reserve(call, jobs, now)
    public = keypath.with_suffix(".pub").read_text().strip()
    check(public.startswith("ssh-ed25519 ") and "\n" not in public, "Invalid transfer key")
    out = BASE / job["name"]
    out.mkdir(mode=0o700)
    jobs.append(job)
    write_ledger(jobs)
    print(job["name"], "reserved USD", job["reserve"], "through", job["stopAt"], flush=True)
    try:
        pod = call("POST", "/pods", request(job, public))
        check(pod["name"] == job["name"], "Incorrect creation response")
        job["id"] = identifier(pod["id"])
        verify(job, pod)
        write_ledger(jobs)
        print("Verified", GPU, "USD/h", job["confirmedHourly"], "automatic stop", job["stopAt"],
              "no mounts or restarts", flush=True)
        transfer(call, job, keypath, out, archive, cutoff)
        print("Results verified", flush=True)
    except Refused as e:
        job["error"] = str(e)
        print("Stopped:", str(e), flush=True)
        raise
    finally:
        try:
            cleanup(call, job)
            write_ledger(jobs)
            bill(call, job)
        finally:
            write_ledger(jobs)


def main():
    os.umask(0o077)
    check(BASE.is_dir() and Path.cwd().resolve() == BASE.parents[2].resolve(), "Primary checkout only")
    ledger = BASE / "ledger.json"
    with (BASE / "operator.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        jobs = json.loads(ledger.read_text())
        check_history(jobs)
        token = sys.stdin.buffer.read(4096).strip().decode("ascii")
        check(token.isprintable() and token, "Missing key")
        call = api(token)
        if sys.argv[1:] == ["audit"]:
            total = audited_usage(call, jobs)
            print("Verified", len(jobs), "closed trials. Total USD", total, "remaining USD", LIMIT - total)
            return
        if sys.argv[1:] == ["reconcile"]:
            job = jobs[-1]
            if not job.get("deleted"):
                if job.get("id"):
                    p = call("GET", "/pods/" + identifier(job["id"]))
                    check(p is None or p["name"] == job["name"], "Unexpected identity")
                    if p is None:
                        check(not any(p["name"] == job["name"] for p in pods(call)), "Name conflict")
                        job["deleted"] = stamp(time.time())
                if not job.get("deleted"):
                    cleanup(call, job)
                write_ledger(jobs)
            bill(call, job)
            write_ledger(jobs)
            return
        check(sys.argv[1:] == ["launch", "--prepaid-autopay-off", "--disk-rate-checked",
                               "--supervised-g007"],
              "Operator must verify payment and storage terms")
        previous_usage(call, jobs)
        archive = BASE / "flight-8d79e13.tar.gz"
        check(archive.stat().st_size == ARCHIVE_SIZE, "Unexpected archive")
        with archive.open("rb") as stream:
            check(hashlib.file_digest(stream, "sha256").hexdigest() == SHA, "Local payload mismatch")
        runtime = Path(os.environ.get("XDG_RUNTIME_DIR", "/run/user/" + str(os.getuid())))
        with tempfile.TemporaryDirectory(dir=runtime) as tmp:
            private = Path(tmp) / "one-time"
            subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-C", "g007",
                            "-f", str(private)], check=True)
            run(call, jobs, private, archive)


if __name__ == "__main__":
    def interrupt(*_):
        raise KeyboardInterrupt
    for sig in (signal.SIGTERM, signal.SIGHUP):
        signal.signal(sig, interrupt)
    try:
        main()
    except BaseException as exc:
        print("Pilot ended:", str(exc) if isinstance(exc, Refused) else type(exc).__name__)
        sys.exit(1)
