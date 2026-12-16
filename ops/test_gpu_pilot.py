"""Offline fixtures only. Run with python3 -IB ops/test_gpu_pilot.py."""
import importlib.util
import hashlib
import json
import os
import shutil
import subprocess
import tarfile
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("pilot", Path(__file__).with_name("gpu_pilot.py"))
pilot = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pilot)


class Fixture:
    def __init__(self):
        self.live = []
        self.balance = dict(billingMode="PREPAID", balanceAmount=10)
        self.price = 0.89
        self.creates = 0
        self.deletes = 0
        self.mutate = lambda p: None
        self.billed = False

    def __call__(self, method, path, data=None):
        if path == "/billing/balance":
            return self.balance
        if path.startswith("/catalog/gpus?"):
            return {"gpus": [dict(id=pilot.GPU, price={"secure": self.price}, availability="HIGH")]}
        if path == "/pods" and method == "POST":
            assert json.loads((pilot.BASE / "ledger.json").read_text())[-1]["name"] == data["name"]
            assert "mounts" not in data
            self.creates += 1
            pod = dict(data, id="testpod", locked=False, mounts={}, cost=self.price)
            self.live.append(pod)
            self.mutate(pod)
            return pod
        if path == "/pods" and method == "GET":
            return {"pods": self.live, "pagination": {"hasNextPage": False}}
        if path == "/pods/testpod":
            if method == "DELETE":
                self.deletes += 1
                self.live.clear()
            return self.live[0] if self.live else None
        if path.startswith("/billing/pods?"):
            pod = path.split("podId=")[-1]
            assert pod in ("testpod", "firstpod", "thirdpod", "fourthpod")
            rows = [dict(podId=pod, diskAmount="0.0001", gpuAmount="0.03",
                         timeBilledMs=120000, totalAmount="0.0301")] if self.billed else []
            return dict(records=rows, metadata={"recordCount": len(rows)})
        raise AssertionError(path)


class Guards(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.enterContext(patch.object(pilot, "BASE", Path(tmp.name)))
        self.enterContext(patch.object(pilot.time, "sleep"))
        self.enterContext(patch.object(pilot.http.client, "HTTPSConnection", side_effect=AssertionError))
        self.client = Fixture()
        self.jobs = []
        self.key = pilot.BASE / "oneshot"
        self.key.with_suffix(".pub").write_text("ssh-ed25519 fake\n")

    def start(self, effect=None):
        with patch.object(pilot, "transfer", side_effect=effect):
            pilot.run(self.client, self.jobs, self.key, pilot.BASE / "dummy")

    def test_reserve_and_billing(self):
        self.start()
        job, = self.jobs
        self.assertEqual(job["reserve"], "0.26")
        self.assertTrue(job["deleted"])
        self.assertNotIn("settled", job)
        with self.assertRaises(pilot.Refused):
            self.start()
        self.client.billed = True
        pilot.bill(self.client, job)
        self.assertNotIn("settled", job)
        with patch.object(pilot.time, "time", return_value=pilot.time.time() + 7500):
            pilot.bill(self.client, job)
        self.assertEqual(job["settled"], "0.0301")
        self.assertEqual(self.client.creates, 1)

    def test_budget_before_create(self):
        for invalid in [dict(deleted=True, settled="1.75"), dict(deleted=False), {}]:
            with self.assertRaises(pilot.Refused):
                pilot.reserve(self.client, [invalid], 0)
        self.client.price = .90
        with self.assertRaises(pilot.Refused):
            self.start()
        self.client.price = .89
        for credit, mode in [(10, "POSTPAID"), (.25, "PREPAID")]:
            self.client.balance.update(balanceAmount=credit, billingMode=mode)
            with self.assertRaises(pilot.Refused):
                self.start()
        self.assertEqual(self.client.creates, 0)

    def test_history_guard(self):
        first, second, third, fourth = [dict(name="tgu-" + key.lower() + "-123456789abcde",
                                     task=key, revision=rev, archive=sha)
                                for key, rev, sha in pilot.HISTORY]
        (pilot.BASE / first["name"]).mkdir()
        with self.assertRaises(pilot.Refused):
            pilot.check_history([first, second])
        (pilot.BASE / second["name"]).mkdir()
        for invalid in [[], [first], [second], [second, first], [first, second, third],
                        [first, second | dict(revision=pilot.REV)],
                        [first | dict(archive=pilot.SHA), second]]:
            with self.assertRaises(pilot.Refused):
                pilot.check_history(invalid)
        with self.assertRaises(pilot.Refused):
            pilot.check_history([first, second])
        (pilot.BASE / third["name"]).mkdir()
        history = [first, second, third]
        pilot.check_history(history)
        for invalid in [history[:2], history[::-1], [first, second, third | dict(archive="x")],
                        [first, second | dict(revision="x"), third], history + [fourth]]:
            with self.assertRaises(pilot.Refused):
                pilot.check_history(invalid)
        path = pilot.BASE / fourth["name"]
        path.symlink_to(pilot.BASE / third["name"])
        with self.assertRaises(pilot.Refused):
            pilot.check_history(history + [fourth])
        path.unlink()
        path.mkdir()
        pilot.check_history(history + [fourth])
        for invalid in [history, history + [fourth, fourth], history + [third]]:
            with self.assertRaises(pilot.Refused):
                pilot.check_history(invalid)

    def test_final_bill_required(self):
        jobs = [dict(id=name, deleted=pilot.stamp(pilot.time.time() - 8000))
                for name in ("firstpod", "testpod", "thirdpod")]
        self.client.billed = True
        for job in jobs:
            pilot.bill(self.client, job)
            with self.assertRaises(pilot.Refused):
                pilot.previous_usage(self.client, jobs)
            pilot.bill(self.client, job)
        pilot.previous_usage(self.client, jobs)
        job = pilot.reserve(self.client, jobs, 0)
        self.assertEqual((job["previous"], job["reserve"], job["task"]), ("0.0903", "0.26", "G007"))
        self.assertTrue(job["name"].startswith("tgu-g007-"))
        self.assertEqual(job["revision"], pilot.REV)
        self.client.billed = False
        with self.assertRaises(pilot.Refused):
            pilot.previous_usage(self.client, jobs)
        self.client.billed = True
        with self.assertRaises(pilot.Refused):
            pilot.previous_usage(self.client, [jobs[0], jobs[0]])
        for i in range(3):
            for patch_record in [dict(settled="0.0001"), dict(deleted=None),
                                 dict(hardwareFlight=True),
                                 dict(deleted=pilot.stamp(pilot.time.time() - 3600)),
                                 dict(billing=jobs[i]["billing"] | dict(timeBilledMs="2"))]:
                corrupted = jobs.copy()
                corrupted[i] = jobs[i] | patch_record
                with self.assertRaises(pilot.Refused):
                    pilot.previous_usage(self.client, corrupted)
        self.assertEqual(self.client.creates, 0)

    def test_four_bills_do_not_rearm_launch(self):
        closed = pilot.stamp(time.time() - 8000)
        self.client.billed = True
        jobs = [dict(deleted=closed, previousTotal="0.0301", id=identity)
                for identity in ("firstpod", "testpod", "thirdpod", "fourthpod")]
        for job in jobs:
            pilot.bill(self.client, job)
        before = json.dumps(jobs)
        self.assertEqual(pilot.audited_usage(self.client, jobs), pilot.D("0.1204"))
        self.assertEqual(json.dumps(jobs), before)
        with self.assertRaises(pilot.Refused):
            pilot.previous_usage(self.client, jobs)
        for change in [dict(id="firstpod"), dict(settled=None), dict(deleted=None),
                       dict(billing=jobs[3]["billing"] | dict(diskAmount="0"))]:
            with self.assertRaises(pilot.Refused):
                pilot.audited_usage(self.client, jobs[:3] + [jobs[3] | change])
        for field in ["LIMIT", "PROFILING"]:
            with patch.object(pilot, field, pilot.D("0.12039")), self.assertRaises(pilot.Refused):
                pilot.audited_usage(self.client, jobs)
        self.assertEqual(self.client.creates, 0)

    def images(self):
        for image in ("orbit.png", "burn.png"):
            (pilot.BASE / image).write_bytes(b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
                                             + (2560).to_bytes(4, "big") + (1440).to_bytes(4, "big"))

    def test_no_software_or_partial_success(self):
        self.images()
        for backend in ("webgpu", "webgl2"):
            with self.subTest(backend=backend):
                self.exercise_flight(backend)

    def exercise_flight(self, backend):
        gl = backend == "webgl2"
        vendor = dict(vendor="nvidia", renderer="nvidia")
        canvas = dict(backend=backend, sameCanvas=True, live=True, mixed=False, unmasked=vendor)
        graphics = dict(gl="nvidia", stack=vendor)
        process = dict(stable=True, cpuAdvanced=True, bound=gl)
        viewport = dict(width=2560, height=1440)
        stages = ["opening", "first", "coast", "second", "cut"]
        inputs = [dict(stage=k, trusted=True, down=i % 2 == 0) for i, k in enumerate(stages[1:])]
        attempts = [dict(choice=k, failure="no-adapter") for k in ["angle", "surfaceless"]]
        adapters = [dict(vendor="nvidia", architecture="unknown", isFallbackAdapter=False)]
        summary = dict(schema=1, sha=pilot.REV, completed=True, verified=True, mode="hardware",
                       backend=backend, requestedBackend=backend, result="hardware-" + backend,
                       canvas=canvas, finalCanvas=canvas, process=process,
                       graphics=graphics, finalGraphics=graphics, inputs=inputs,
                       attempts=attempts if gl else [dict(choice="angle")],
                       choice="angle-gl" if gl else "angle", workUnit="draw-call" if gl else "queue-submit",
                       readings=[18000, 17980, 17950], activity=[dict(verified=True, increased=2)] * 2,
                       startup=dict(viewport, isolated=True, sha=pilot.REV, backend=backend, ready=12),
                       viewport=viewport, pixels=[dict(blue=6000, bright=2000, area=2560 * 1440)] * 2,
                       stages={k: dict(submits=16) for k in stages})
        path = pilot.BASE / "summary.json"
        raw = pilot.BASE / "flight.json"
        trace = dict(inputs=inputs, hidden=False, overflow=False, adapters=[] if gl else adapters,
                     uploads=[dict(stage="opening", width=w, height=w//2, mip=0, bytes=w*w*bpp//2)
                              for w, bpp in [(8192, 4), (8192, 1), (2048, 4)]])
        raw.write_text(json.dumps(trace))
        path.write_text(json.dumps(summary))
        pilot.accept_flight(pilot.BASE)
        for change in [dict(sha=pilot.PREVIOUS), dict(completed=False), dict(verified=False),
                       dict(mode="rehearse"), dict(failure="missing-icd"), dict(pixels=[]),
                       dict(viewport=dict(width=960, height=600)), dict(result="cpu-" + backend),
                       dict(activity=[]), dict(sensorError=True), dict(readings=[18000] * 3),
                       dict(canvas=canvas | dict(mixed=True)), dict(process=process | dict(stable=False)),
                       dict(finalCanvas=canvas | dict(live=False)), dict(stages={}), dict(inputs=[]),
                       dict(finalGraphics=dict(stack=vendor, gl="software")),
                       dict(process=process | dict(bound=False)) if gl else dict(choice="swiftshader"),
                       dict(attempts=attempts[:1]) if gl else dict(workUnit="draw-call")]:
            path.write_text(json.dumps(summary | change))
            with self.assertRaises(pilot.Refused):
                pilot.accept_flight(pilot.BASE)
        path.write_text(json.dumps(summary))
        for change in [dict(hidden=True), dict(overflow=True), dict(uploads=trace["uploads"][1:]),
                       dict(adapters=adapters if gl else [dict(vendor="nvidia", isFallbackAdapter=True)])]:
            raw.write_text(json.dumps(trace | change))
            with self.assertRaises(pilot.Refused):
                pilot.accept_flight(pilot.BASE)
        raw.write_text(json.dumps(trace))
        orbit = pilot.BASE / "orbit.png"
        valid = orbit.read_bytes()
        orbit.write_bytes(valid[:8])
        with self.assertRaises(pilot.Refused):
            pilot.accept_flight(pilot.BASE)
        orbit.write_bytes(valid)

    def offline_job(self):
        # Run exactly the operator's shell strings under /tmp in Boat. No
        # provider, network transport, real SSH key or persistent ledger.
        self.client = Fixture()
        job = pilot.reserve(self.client, [], int(time.time()))
        job["id"] = "testpod"
        pod = pilot.request(job, "test")
        pod.update(id=job["id"], locked=False, mounts={}, cost=self.client.price,
                   status="RUNNING", ssh={"direct": {"host": "invalid", "port": 22}})
        self.client.live = [pod]
        root = Path("/tmp") / job["name"]
        self.assertFalse(root.exists() or root.is_symlink())
        self.addCleanup(shutil.rmtree, root, ignore_errors=True)
        out = pilot.BASE / job["name"]
        out.mkdir()
        self.enterContext(patch.object(pilot, "remote_args", return_value=["bash", "-c"]))
        return job, root, out

    def bundle(self, fault=""):
        # Synthetic evidence, under the same strict file-list invariant as
        # the sealed flight. Never relax that comparison to ignore operator files.
        self.images()
        self.exercise_flight("webgpu")
        payload = pilot.BASE / "mock"
        payload.mkdir()
        for name in pilot.RESULTS:
            shutil.copyfile(pilot.BASE / name, payload / name)
        script = """set -eu
test "$1" = hardware
mkdir results-hardware
if ! cmp -s <(find . -type f ! -path ./MANIFEST -print | LC_ALL=C sort) <(cut -c67- MANIFEST); then
  cd results-hardware
  echo '{"failure":"manifest"}' >summary.json
  sha256sum ./summary.json >CHECKSUMS
  exit 9
fi
sha256sum --quiet -c MANIFEST
cp summary.json flight.json orbit.png burn.png results-hardware/
cd results-hardware
sha256sum ./summary.json ./flight.json ./orbit.png ./burn.png >CHECKSUMS
"""
        (payload / "run.sh").write_text(script + fault + "\n")
        manifest = "".join(f"{hashlib.sha256(f.read_bytes()).hexdigest()}  ./{f.name}\n"
                           for f in sorted(payload.iterdir()))
        (payload / "MANIFEST").write_text(manifest)
        archive = pilot.BASE / "upload.tgz"
        with tarfile.open(archive, "w:gz") as pack:
            pack.add(payload, arcname=".")
        self.enterContext(patch.object(pilot, "SHA", hashlib.sha256(archive.read_bytes()).hexdigest()))
        self.enterContext(patch.object(pilot, "MANIFEST", hashlib.sha256(manifest.encode()).hexdigest()))
        return archive

    def transport(self, job, out, archive, seconds=600):
        pilot.transfer(self.client, job, self.key, out, archive, time.monotonic() + seconds)

    def test_layout_and_retrieval(self):
        archive = self.bundle()
        # G005's old working directory fails before the simulated flight.
        old = pilot.BASE / "mock"
        shutil.copyfile(archive, old / "flight.tgz")
        with (old / "run.log").open("wb") as log:
            rc = subprocess.run(["bash", "run.sh", "hardware"], cwd=old, stdout=log, stderr=log)
        self.assertEqual(rc.returncode, 9)
        job, root, out = self.offline_job()
        self.transport(job, out, archive)
        self.assertTrue(job["hardwareFlight"])
        self.assertEqual(set(job["outputs"]), pilot.RESULTS)
        self.assertEqual({p.name for p in root.iterdir()}, {"flight.tgz", "payload", "run.log"})
        for name in pilot.RESULTS:
            self.assertEqual((out / name).read_bytes(), (pilot.BASE / name).read_bytes())
        self.assertEqual(self.client.creates, 0)

    def test_manifest_failure_preserves_evidence(self):
        archive = self.bundle()
        job, root, out = self.offline_job()
        run = subprocess.run

        def inject(command, **kw):
            if "bash run.sh" in command[-1]:
                (root / "payload" / "unexpected").touch()
            return run(command, **kw)
        with patch.object(pilot.subprocess, "run", side_effect=inject):
            with self.assertRaisesRegex(pilot.Refused, "Profile failed"):
                self.transport(job, out, archive)
        self.assertEqual(job["profileExit"], 9)
        self.assertEqual(json.loads((out / "summary.json").read_text()), {"failure": "manifest"})
        self.assertNotIn("hardwareFlight", job)

    def test_tampered_envelope(self):
        archive = self.bundle()
        job, root, out = self.offline_job()
        with archive.open("ab") as stream:
            stream.write(b"bad")
        with self.assertRaisesRegex(pilot.Refused, "integrity or unpack"):
            self.transport(job, out, archive)
        self.assertFalse((root / "payload").exists())

    def test_untrusted_output(self):
        for fault, reason in [
            ("rm burn.png", "Export integrity"),
            ("printf X >>orbit.png", "Export integrity"),
            ("truncate -s 16777217 burn.png && sed -i '/burn.png/d' CHECKSUMS && "
             "sha256sum ./burn.png >>CHECKSUMS", "Export integrity"),
            ("rm CHECKSUMS", "output manifest"),
            ("head -c 1025 /dev/zero >>CHECKSUMS", "output manifest"),
            ("head -n1 CHECKSUMS >dup && cat dup >>CHECKSUMS", "Unrecognized result"),
            ("sed -i 's|./burn.png|../burn.png|' CHECKSUMS", "Invalid result"),
            ("exit 4", "Profile failed"),
        ]:
            with self.subTest(fault=fault), tempfile.TemporaryDirectory() as sub:
                with patch.object(pilot, "BASE", Path(sub)):
                    archive = self.bundle(fault)
                    job, _, out = self.offline_job()
                    with self.assertRaisesRegex(pilot.Refused, reason):
                        self.transport(job, out, archive)
                    self.assertNotIn("hardwareFlight", job)

    def test_transfer_fails_closed(self):
        archive = self.bundle()
        job, root, out = self.offline_job()
        with self.assertRaisesRegex(pilot.Refused, "Direct SSH unavailable"):
            self.transport(job, out, archive, seconds=200)
        with self.assertRaisesRegex(pilot.Refused, "transfer directory"):
            self.transport(job | dict(name="../"), out, archive)
        self.assertFalse(root.exists())
        root.mkdir()
        (root / "flight.tgz").write_bytes(b"prior")
        with self.assertRaisesRegex(pilot.Refused, "Archive transfer failed"):
            self.transport(job, out, archive)
        self.assertEqual((root / "flight.tgz").read_bytes(), b"prior")
        self.assertNotIn("profileExit", job)

    def test_interrupted_after_upload(self):
        archive = self.bundle()
        job, root, out = self.offline_job()
        run = subprocess.run

        def interrupt(command, **kw):
            if "tar xzf" in command[-1]:
                raise subprocess.TimeoutExpired(command[0], kw["timeout"])
            return run(command, **kw)
        with patch.object(pilot.subprocess, "run", side_effect=interrupt):
            with self.assertRaises(subprocess.TimeoutExpired):
                self.transport(job, out, archive)
        self.assertEqual({p.name for p in root.iterdir()}, {"flight.tgz"})
        self.assertFalse(list(out.iterdir()))
        self.assertNotIn("hardwareFlight", job)

    @unittest.skipUnless(os.environ.get("TGU_SEALED_ARCHIVE"), "opt-in exact archive on CPU Boat")
    def test_pinned_cpu_refusal(self):
        for name in ("/dev/nvidiactl", "/dev/nvidia0", "/usr/bin/nvidia-smi",
                     "/usr/local/nvidia/bin/nvidia-smi"):
            self.assertFalse(Path(name).exists(), "Use only the CPU Boat sandbox")
        archive = Path(os.environ["TGU_SEALED_ARCHIVE"])
        self.assertEqual(archive.stat().st_size, pilot.ARCHIVE_SIZE)
        job, root, out = self.offline_job()
        with self.assertRaisesRegex(pilot.Refused, "Profile failed"):
            self.transport(job, out, archive)
        summary = json.loads((out / "summary.json").read_text())
        self.assertEqual(summary["sha"], pilot.REV)
        self.assertEqual(summary["mode"], "hardware")
        self.assertIs(summary["verified"], False)
        self.assertEqual(summary.get("failure"), "missing-icd")
        self.assertNotIn("hardwareFlight", job)
        print("Sealed CPU control", summary["failure"], job["outputs"], flush=True)

    def test_foreign_pod(self):
        self.client.live.append(dict(id="foreign"))
        with self.assertRaises(pilot.Refused):
            self.start()
        self.assertEqual(self.client.live, [dict(id="foreign")])

    def test_cleanup_requires_the_exact_identity(self):
        for name, identity in [("unexpected", "testpod"), ("expected", "swapped")]:
            self.client.live = [dict(name=name, id=identity, status="RUNNING")]
            with self.assertRaises(pilot.Refused):
                pilot.cleanup(self.client, dict(name="expected", id="testpod"))
            self.assertEqual(self.client.deletes, 0)
            self.assertEqual(len(self.client.live), 1)

    def test_mismatch_teardown(self):
        for change in [dict(stopAt="2031-01-01T00:00:00Z"), dict(locked=True),
                       dict(restarts={"policy": "NEVER", "terminateOnExit": False}),
                       dict(restarts={"policy": "ALWAYS"}), dict(mounts={"persistent": {"size": 1}}),
                       dict(mounts={"network": "test"}), dict(disk=40), dict(cost=1),
                       dict(gpu={"id": pilot.GPU, "count": 2}), dict(cloud="COMMUNITY")]:
            self.jobs = []
            self.client.mutate = lambda p: p.update(change)
            with self.assertRaises(pilot.Refused):
                self.start(AssertionError)
            self.assertFalse(self.client.live)
            self.assertTrue(self.jobs[-1]["deleted"])

    def test_lost_creation_response(self):
        def missing(_):
            raise TimeoutError
        self.client.mutate = missing
        with self.assertRaises(TimeoutError):
            self.start()
        self.assertFalse(self.client.live)
        self.assertEqual(self.client.creates, 1)
        self.assertEqual(self.jobs[-1]["id"], "testpod")

    def test_interrupt_cleanup(self):
        with self.assertRaises(KeyboardInterrupt):
            self.start(KeyboardInterrupt)
        self.assertFalse(self.client.live)
        self.assertTrue(self.jobs[-1]["deleted"])

    def test_ssh_target(self):
        direct = dict(host="127.0.0.1", port=30000, username="root")
        with self.assertRaises(pilot.Refused):
            pilot.remote_args(direct, self.key)
        direct["host"] = "8.8.8.8"
        args = pilot.remote_args(direct, self.key)
        self.assertIn("IdentityAgent=none", args)
        self.assertIn("StrictHostKeyChecking=accept-new", args)


if __name__ == "__main__":
    unittest.main()
