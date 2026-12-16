"""G008. Only the lead on the coordination host can reserve one timed bake."""
import fcntl
import hashlib
import importlib.util
import io
import json
import os
import re
import secrets
import signal
import subprocess
import sys
import tarfile
import tempfile
import time
from decimal import Decimal as D, ROUND_CEILING
from pathlib import Path


def module(name):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(name + ".py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


p = module("gpu_pilot")
check = p.check
REV = "7086fd592fbd8da09adb810b16ce03bd6c6b2404"
ARCHIVE = "edaa7292cdd4dd506e59bef5d6aebad429d8fe4196c1bc9e54c8c447e33f8f53"
SHARED_RESERVE = D("1.50")
NEW_LIMIT = D("8.00")
# One reservation well inside even a single output allocation.
BAKE_LIMIT = D("0.35")
ASSETS = {
    "craft": ("craft.bin", 524320,
              "66e4ab4f53f1d25dacdf5e9f07aa2ef258670f5de125829e2821aaa5885a186b",
              "2492c3e4beef259ca6f220ce70dfa117a805501bd11d80e17a8041955b31d995"),
    "earth": ("earth-detail.bin", 426008,
              "411a5c699ce42d62adc5272238c10069304cd956e2bbd0fcab94b44efcc80649",
              "08e93018da2cd3808f7dd79a001fe2ac4562a88311de6e2fa1b196384b90e02c"),
    "lens": ("lens.bin", 1048576,
             "a23f0f645ae74027450184530694faf01aa0487f27e02a9240bafdf55eb56698",
             "a6c81c8fb450be33c263cd2fd170e4d6464a2390b77c5d0bb6f32f5322f028df"),
}
CRAFT_HASH = "8dffaf7aa1e1450c0b5848882d203a4beaf8d62e627e27b359f8b5a01b863bbf"


def digest(data):
    return hashlib.sha256(data).hexdigest()


def sources():
    """Only six reviewed Git blobs. Suppress local tar metadata."""
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w", format=tarfile.USTAR_FORMAT) as bundle:
        for folder, (_, _, cu, verifier) in ASSETS.items():
            for path, sha in [("bake.cu", cu), ("verify.py", verifier)]:
                item = tarfile.TarInfo(folder + "/" + path)
                data = subprocess.check_output(
                    ["git", "cat-file", "blob", REV + ":tools/bake/" + item.name])
                check(digest(data) == sha, "Source changed")
                item.size = len(data)
                bundle.addfile(item, io.BytesIO(data))
    data = buffer.getvalue()
    check(len(data) == 30720 and digest(data) == ARCHIVE, "Unrehearsed input")
    return data


def history(jobs, archive):
    check(isinstance(jobs, list) and len(jobs) in (4, 5), "Ledger count")
    # Check the sealed historical records before extending the ledger.
    expected = (*p.HISTORY, ("G008", REV, archive))
    for j, (task, revision, sha) in zip(jobs, expected):
        check((j["task"], j["revision"], j["archive"]) == (task, revision, sha)
              and re.fullmatch("tgu-" + task.lower() + "-[a-f0-9]{14}", j["name"]),
              "Ledger identity changed")
        evidence = p.BASE / j["name"]
        check(evidence.is_dir() and not evidence.is_symlink(), "Missing evidence")
    check({j["name"] for j in jobs} == {d.name for d in p.BASE.glob("tgu-g*")},
          "Ledger does not match evidence")


def reserve(call, jobs, archive):
    check(len(jobs) == 4, "One attempt only")
    p.check_history(jobs)
    used = p.audited_usage(call, jobs)
    check(not any(x["name"].startswith("tgu-") for x in p.pods(call)), "Pending project job")
    catalog = call("GET", "/catalog/gpus?include=AVAILABILITY&product=POD&cloud=SECURE&count=1")
    card, = (c for c in catalog["gpus"] if c["id"] == p.GPU)
    rate = D(str(card["price"]["secure"]))
    check(card["availability"] in {"HIGH", "MEDIUM", "LOW"} and
          0 < rate <= D("0.89"), "GPU unavailable or over quote")
    disk = p.DISK * p.DISK_RATE / (28 * 24)
    hold = ((rate + disk) * (p.SECONDS + p.MARGIN) / 3600).quantize(
        D(".01"), rounding=ROUND_CEILING)
    check(hold <= min(BAKE_LIMIT, NEW_LIMIT) and used + hold <= p.LIMIT, "Over allowance")
    balance = call("GET", "/billing/balance")
    check(balance["billingMode"] == "PREPAID" and
          D(str(balance["balanceAmount"])) >= SHARED_RESERVE + hold, "Shared prepaid reserve")
    now = int(time.time())
    return dict(task="G008", name="tgu-g008-" + secrets.token_hex(7), archive=archive,
                revision=REV, created=p.stamp(now), stopAt=p.stamp(now + p.SECONDS),
                gpu=p.GPU, hourly=str(rate), diskGB=p.DISK, diskGBMonth=str(p.DISK_RATE),
                marginSeconds=p.MARGIN, previous=str(used), reserve=str(hold),
                outputs={}, autopayConfirmedOff=True)


def compile_and_export(ssh, job, payload, out):
    check(re.fullmatch("tgu-g008-[a-f0-9]{14}", job["name"]), "Invalid job directory")
    check(digest(payload) == job["archive"], "Unverified archive")
    path = "/tmp/" + job["name"]
    # SSH starts a new non-login shell for each command. Do not rely on
    # the image's interactive setup for either nvcc or nvidia-smi.
    shell = ("set -eu; umask 077; export PATH=/usr/local/cuda/bin:"
             "/usr/local/cuda-12.8/bin:/usr/local/nvidia/bin:$PATH; ")
    prefix = shell + "cd " + path + "; "
    stage = (shell + "mkdir " + path + "; cd " + path + "; cat > input.tar; "
             "echo '" + job["archive"] + "  input.tar' | sha256sum --quiet -c -; "
             "tar xf input.tar; command -v nvcc >/dev/null; command -v python3 >/dev/null; "
             "nvidia-smi --query-gpu=name --format=csv,noheader")
    result = ssh(stage, 20, payload)
    check(not result.returncode and result.stdout.strip() == p.GPU.encode(), "Staging or GPU mismatch")
    for target, (name, size, _, _) in ASSETS.items():
        print("Baking", target, flush=True)
        here = prefix + "cd " + target + "; "
        build = ssh(here + "nvcc -O3 -std=c++17 bake.cu -o bake > build.log 2>&1", 60)
        check(not build.returncode, target + " compilation failed")
        proof = ssh(here + "./bake output.bin > run.log 2>&1; "
                    "python3 -IB verify.py output.bin > verified.log 2>&1; "
                    "sha256sum output.bin", 55)
        check(not proof.returncode and re.fullmatch(rb"[0-9a-f]{64}  output.bin\n", proof.stdout),
              target + " validation failed")
        reply = ssh(here + "head -c " + str(size + 1) + " output.bin", 35)
        data = reply.stdout
        sha = digest(data)
        check(not reply.returncode and len(data) == size and sha == proof.stdout[:64].decode(),
              target + " output mismatch")
        if target == "craft":
            check(sha == CRAFT_HASH, "Integer reference mismatch")
        with (out / name).open("xb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        check(digest((out / name).read_bytes()) == sha, "Local write failed")
        job["outputs"][name] = sha
        print(name, size, sha, flush=True)


def transfer(call, job, private, out, payload, cutoff):
    command = []

    def ssh(script, seconds=10, data=b""):
        left = min(seconds, cutoff - time.monotonic())
        check(left > 0, "End of transfer window")
        return subprocess.run(command + [script], input=data, stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL, timeout=left)

    while time.monotonic() < cutoff - 270:
        pod = call("GET", "/pods/" + p.identifier(job["id"]))
        p.verify(job, pod)
        check(pod["status"] not in {"ERROR", "EXITED", "TERMINATED"}, "Startup failed")
        direct = (pod.get("ssh") or {}).get("direct") or {}
        if direct.get("host") and direct.get("port"):
            command = p.remote_args(direct, private)
            if not ssh("true").returncode:
                compile_and_export(ssh, job, payload, out)
                return
        time.sleep(4)
    raise p.Refused("Direct SSH unavailable")


def run(call, jobs, keypath, payload):
    public = keypath.with_suffix(".pub").read_text().strip()
    check(public.startswith("ssh-ed25519 ") and "\n" not in public, "Invalid transfer key")
    job = reserve(call, jobs, digest(payload))
    cutoff = time.monotonic() + p.SECONDS - 65
    out = p.BASE / job["name"]
    out.mkdir(mode=0o700)
    jobs.append(job)
    p.write_ledger(jobs)
    print(job["name"], "reserved USD", job["reserve"], "through", job["stopAt"], flush=True)
    try:
        pod = call("POST", "/pods", p.request(job, public))
        check(pod["name"] == job["name"], "Creation response mismatch")
        job["id"] = p.identifier(pod["id"])
        p.verify(job, pod)
        p.write_ledger(jobs)
        print("Verified", p.GPU, "USD/h", job["confirmedHourly"], job["confirmedStop"],
              "no mounts or restarts", flush=True)
        transfer(call, job, keypath, out, payload, cutoff)
        job["baked"] = True
    except BaseException as exc:
        job["error"] = str(exc) if isinstance(exc, p.Refused) else type(exc).__name__
        raise
    finally:
        try:
            p.cleanup(call, job)
            p.write_ledger(jobs)
            p.bill(call, job)
        finally:
            p.write_ledger(jobs)


def audit(call, jobs):
    total = p.audited_usage(call, jobs[:4])
    if len(jobs) == 5:
        j = jobs[-1]
        check(j.get("deleted") and j.get("settled") and j["id"] not in
              {x["id"] for x in jobs[:4]}, "Reconcile outstanding G008 first")
        copy = dict(j)
        del copy["settled"]
        p.bill(call, copy)
        check(copy.get("settled") == j["settled"] and copy["billing"] == j["billing"]
              and D(j["previous"]) == total, "Updated bill")
        spent = D(j["settled"])
        check(0 < spent <= D(j["reserve"]) <= min(BAKE_LIMIT, NEW_LIMIT), "Review charges")
        total += spent
    check(total <= p.LIMIT, "Project ceiling")
    print("Audited", len(jobs), "closed jobs, USD", total)
    return total


def main():
    os.umask(0o077)
    check(p.BASE.is_dir() and Path.cwd().resolve() == p.BASE.parents[2].resolve(),
          "Primary checkout only")
    with (p.BASE / "operator.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        jobs = json.loads((p.BASE / "ledger.json").read_text())
        history(jobs, ARCHIVE)
        token = sys.stdin.buffer.read(4096).strip().decode("ascii")
        check(token.isprintable() and token, "Missing key")
        call = p.api(token)
        if sys.argv[1:] == ["audit"]:
            audit(call, jobs)
            return
        if sys.argv[1:] == ["reconcile"]:
            check(len(jobs) == 5, "No G008 job")
            job = jobs[-1]
            if not job.get("deleted"):
                p.cleanup(call, job)
                p.write_ledger(jobs)
            p.bill(call, job)
            p.write_ledger(jobs)
            if job.get("settled"):
                audit(call, jobs)
            return
        check(sys.argv[1:] == ["launch", "--prepaid-autopay-off", "--disk-rate-checked",
                              "--supervised-g008"], "Verify storage rate and Auto-Pay first")
        payload = sources()
        with tempfile.TemporaryDirectory(dir="/run/user/" + str(os.getuid())) as tmp:
            private = Path(tmp) / "one-time"
            subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-C", "g008",
                            "-f", str(private)], check=True)
            run(call, jobs, private, payload)


if __name__ == "__main__":
    def interrupt(*_):
        raise KeyboardInterrupt
    for sig in (signal.SIGTERM, signal.SIGHUP):
        signal.signal(sig, interrupt)
    try:
        main()
    except BaseException as exc:
        print("Bake ended:", str(exc) if isinstance(exc, p.Refused) else type(exc).__name__)
        sys.exit(1)
