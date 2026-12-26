"""Shared RunPod accounting and lifecycle checks. See RUNPOD.md."""
import http.client
import ipaddress
import json
import os
import re
import time
from datetime import datetime, timezone
from decimal import Decimal as D
from pathlib import Path

BASE = Path("/home/pi/code/thegreatunknown/artifacts/ops/runpod")
PREVIOUS = "c45c8f7b20e9ffbfe7991a80a122aa1990b172bc"
SECOND = "1348cf3e01ba75cd8af2e12fe054902f58d1b068"
REV = "8d79e133dbe99a8f216bf4dfc847165ea39404db"
SHA = "a8c399fe6fa5abaccfd9e8e4491b602cf2961525ff0d0bb5c6e08797ec873e19"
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
