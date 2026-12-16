"""Offline rehearsal on Boat. Recheck the sealed M7 sources without a token."""
import importlib.util
import io
import json
import subprocess
import tarfile
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("bake", Path(__file__).with_name("gpu_bake.py"))
b = importlib.util.module_from_spec(spec)
spec.loader.exec_module(b)
p = b.p


class Account:
    def __init__(self):
        self.pods = [{"name": "other", "id": "someone-else"}]
        self.rate = "0.89"
        self.credit = "1.76"
        self.mode = "PREPAID"
        self.events = []
        self.edit = lambda pod: None

    def __call__(self, method, path, data=None):
        if path == "/billing/balance":
            return dict(billingMode=self.mode, balanceAmount=self.credit)
        if path.startswith("/billing/pods?"):
            ident = path.split("podId=")[1]
            row = dict(podId=ident, totalAmount="0.012", timeBilledMs=48000,
                       gpuAmount="0.0119", diskAmount="0.0001")
            return dict(records=[row], metadata={"recordCount": 1})
        if path.startswith("/catalog/gpus?"):
            return {"gpus": [dict(id=p.GPU, price={"secure": self.rate}, availability="LOW")]}
        if path == "/pods" and method == "GET":
            return {"pods": self.pods, "pagination": {"hasNextPage": False}}
        if path == "/pods" and method == "POST":
            ledger = json.loads((p.BASE / "ledger.json").read_text())
            assert ledger[-1]["name"] == data["name"]
            assert data["stopAt"] == ledger[-1]["stopAt"] and data["stopAt"].endswith("Z")
            assert data["restarts"] == {"policy": "NEVER", "terminateOnExit": True}
            assert "mounts" not in data and data["ports"] == ["22/tcp"]
            self.events.append(method)
            pod = dict(data, id="only-ours", cost=self.rate, mounts={}, locked=False)
            self.pods.append(pod)
            self.edit(pod)
            return pod
        if path == "/pods/only-ours" and method == "GET":
            return self.pods[1] if len(self.pods) > 1 else None
        if path == "/pods/only-ours" and method == "DELETE":
            self.events.append(method)
            self.pods.pop(1)
            return
        raise AssertionError(path)


class Rehearsal(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.object(p.http.client, "HTTPSConnection", side_effect=AssertionError))
        self.enterContext(patch.object(p.time, "sleep"))
        self.enterContext(patch.object(p, "BASE", Path(self.enterContext(tempfile.TemporaryDirectory()))))
        self.account = Account()
        self.jobs = []
        self.private = p.BASE / "dummy"
        self.private.with_suffix(".pub").write_text("ssh-ed25519 rehearsal\n")
        for task, rev, sha in p.HISTORY:
            name = "tgu-" + task.lower() + "-" + "4" * 14
            (p.BASE / name).mkdir()
            job = dict(task=task, id=task, name=name, deleted=p.stamp(time.time() - 7600),
                       previousTotal="0.012", revision=rev, archive=sha)
            p.bill(self.account, job)
            self.jobs.append(job)
        # The release is a single commit above M6. Read its own Git objects
        # even in a shallow clone, keeping both file and tar digests pinned.
        # Restore the historical job ID for all subsequent ledger checks.
        with patch.object(b, "REV", "HEAD"):
            self.data = b.sources()
        b.history(self.jobs, b.digest(self.data))

    def start(self, work):
        with patch.object(b, "transfer", side_effect=work):
            b.run(self.account, self.jobs, self.private, self.data)

    def test_budget(self):
        for field, bad in [("credit", "1.759"), ("mode", "POSTPAID"), ("rate", "0.90")]:
            with patch.object(self.account, field, bad), self.assertRaises(p.Refused):
                self.start(None)
        with patch.object(p, "LIMIT", b.D("0.307")), self.assertRaises(p.Refused):
            self.start(None)
        with patch.dict(self.jobs[0], settled="0.001"), self.assertRaises(p.Refused):
            self.start(None)
        self.account.pods.append({"name": "tgu-incomplete"})
        with self.assertRaises(p.Refused):
            self.start(None)
        self.assertEqual(self.account.events, [])

    def test_once(self):
        self.start(None)
        job = self.jobs[-1]
        self.assertEqual(job["reserve"], "0.26")
        self.assertTrue(job["deleted"])
        self.assertNotIn("settled", job)
        b.history(self.jobs, b.digest(self.data))
        with self.assertRaises(p.Refused):
            self.start(None)
        with patch.object(time, "time", return_value=time.time() + 7600):
            p.bill(self.account, job)
            self.assertEqual(b.audit(self.account, self.jobs), b.D(".060"))
        self.assertEqual(self.account.events, ["POST", "DELETE"])
        self.assertEqual(self.account.pods, [{"name": "other", "id": "someone-else"}])

    def test_mismatch(self):
        self.account.edit = lambda pod: pod.update(mounts={"volume": "forbidden"})
        with self.assertRaises(p.Refused):
            self.start(AssertionError)
        self.assertEqual(self.account.events, ["POST", "DELETE"])

    def test_ambiguous_post(self):
        def lost(_):
            raise TimeoutError
        self.account.edit = lost
        with self.assertRaises(TimeoutError):
            self.start(AssertionError)
        self.assertEqual(self.account.events, ["POST", "DELETE"])
        self.assertTrue(self.jobs[-1]["deleted"])

    def test_abort(self):
        with self.assertRaises(KeyboardInterrupt):
            self.start(KeyboardInterrupt)
        self.assertTrue(self.jobs[-1]["deleted"])
        self.assertEqual(self.account.events, ["POST", "DELETE"])

    def test_export(self):
        with tarfile.open(fileobj=io.BytesIO(self.data)) as tar:
            self.assertEqual(set(tar.getnames()), {f"{d}/{n}" for d in b.ASSETS
                                                   for n in ("bake.cu", "verify.py")})
        print("archive", len(self.data), b.digest(self.data))
        job = dict(name="tgu-g008-" + "d" * 14, outputs={}, archive=b.digest(self.data))

        # Model the remote filesystem, not the commands. Each invocation
        # gets a new non-login shell with only the standard system paths.
        toolkit = p.BASE / "cuda" / "bin"
        toolkit.mkdir(parents=True)
        smi = toolkit / "nvidia-smi"
        smi.write_text("#!/bin/sh\necho '" + p.GPU + "'\n")
        smi.chmod(0o700)
        remote = p.BASE / "missing"

        def local(command, timeout, data=b""):
            command = command.replace("/tmp/" + job["name"], str(remote))
            command = command.replace("/usr/local/cuda/bin", str(toolkit))
            command = command.replace("/usr/local/cuda-12.8/bin", "/nonexistent")
            return subprocess.run(["/bin/sh", "-c", command], input=data, timeout=timeout,
                                  env={"PATH": "/usr/bin:/bin"}, stdout=subprocess.PIPE)

        with self.assertRaisesRegex(p.Refused, "Staging or GPU mismatch"):
            b.compile_and_export(local, job, self.data, p.BASE)
        self.assertFalse(job["outputs"])
        remote = p.BASE / "remote"
        nvcc = toolkit / "nvcc"
        nvcc.write_text('#!/bin/sh\nexec g++ -x c++ -DCPU_ONLY "$@"\n')
        nvcc.chmod(0o700)

        b.compile_and_export(local, job, self.data, p.BASE)
        self.assertEqual(job["outputs"], {
            "craft.bin": b.CRAFT_HASH,
            "earth-detail.bin": "7f44a5a06992d66742b0afec9a8112dbfefa039fe250c2232530e912a5b74de7",
            "lens.bin": "4bc093405fc8890534472aeda126db0f90f9d1632c71de1b5e2c09776109434e",
        })

    def test_short_transfer(self):
        job = dict(name="tgu-g008-" + "e" * 14, outputs={}, archive=b.digest(self.data))
        replies = iter([p.GPU.encode(), b"", b"0" * 64 + b"  output.bin\n", b"short"])

        def fake(*_):
            return subprocess.CompletedProcess([], 0, next(replies))

        with self.assertRaisesRegex(p.Refused, "output mismatch"):
            b.compile_and_export(fake, job, self.data, p.BASE)
        self.assertFalse(job["outputs"])


if __name__ == "__main__":
    unittest.main()
