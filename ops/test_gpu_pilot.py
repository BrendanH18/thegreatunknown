"""Offline fixtures only. Run with python3 -IB ops/test_gpu_pilot.py."""
import importlib.util
import json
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
        self.deletes = 0
        self.billed = False

    def __call__(self, method, path, data=None):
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

    def lease(self):
        job = dict(name="tgu-g007-123456789abcde", stopAt=pilot.stamp(time.time() + 720), hourly="0.89")
        pod = dict(pilot.request(job, "ssh-ed25519 fake"), id="testpod", locked=False, mounts={}, cost=0.89)
        self.client.live = [pod]
        return job, pod

    def test_settlement_delay(self):
        job, _ = self.lease()
        pilot.cleanup(self.client, job)
        pilot.bill(self.client, job)
        self.assertNotIn("settled", job)
        self.client.billed = True
        pilot.bill(self.client, job)
        self.assertNotIn("settled", job)
        with patch.object(pilot.time, "time", return_value=pilot.time.time() + 7500):
            pilot.bill(self.client, job)
        self.assertEqual(job["settled"], "0.0301")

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
                pilot.audited_usage(self.client, jobs)
            pilot.bill(self.client, job)
        self.assertEqual(pilot.audited_usage(self.client, jobs), pilot.D("0.0903"))
        self.client.billed = False
        with self.assertRaises(pilot.Refused):
            pilot.audited_usage(self.client, jobs)
        self.client.billed = True
        with self.assertRaises(pilot.Refused):
            pilot.audited_usage(self.client, [jobs[0], jobs[0]])
        for i in range(3):
            for patch_record in [dict(settled="0.0001"), dict(deleted=None),
                                 dict(deleted=pilot.stamp(pilot.time.time() - 3600)),
                                 dict(billing=jobs[i]["billing"] | dict(timeBilledMs="2"))]:
                corrupted = jobs.copy()
                corrupted[i] = jobs[i] | patch_record
                with self.assertRaises(pilot.Refused):
                    pilot.audited_usage(self.client, corrupted)

    def test_four_bills(self):
        closed = pilot.stamp(time.time() - 8000)
        self.client.billed = True
        jobs = [dict(deleted=closed, previousTotal="0.0301", id=identity)
                for identity in ("firstpod", "testpod", "thirdpod", "fourthpod")]
        for job in jobs:
            pilot.bill(self.client, job)
        before = json.dumps(jobs)
        self.assertEqual(pilot.audited_usage(self.client, jobs), pilot.D("0.1204"))
        self.assertEqual(json.dumps(jobs), before)
        for change in [dict(id="firstpod"), dict(settled=None), dict(deleted=None),
                       dict(billing=jobs[3]["billing"] | dict(diskAmount="0"))]:
            with self.assertRaises(pilot.Refused):
                pilot.audited_usage(self.client, jobs[:3] + [jobs[3] | change])
        for field in ["LIMIT", "PROFILING"]:
            with patch.object(pilot, field, pilot.D("0.12039")), self.assertRaises(pilot.Refused):
                pilot.audited_usage(self.client, jobs)

    def test_cleanup_requires_the_exact_identity(self):
        for name, identity in [("unexpected", "testpod"), ("expected", "swapped")]:
            self.client.live = [dict(name=name, id=identity, status="RUNNING")]
            with self.assertRaises(pilot.Refused):
                pilot.cleanup(self.client, dict(name="expected", id="testpod"))
            self.assertEqual(self.client.deletes, 0)
            self.assertEqual(len(self.client.live), 1)

    def test_mismatched_pod(self):
        job, pod = self.lease()
        job["id"] = "testpod"
        pilot.verify(job, pod)
        self.assertEqual(job["confirmedStop"], job["stopAt"])
        for change in [dict(stopAt="2031-01-01T00:00:00Z"), dict(locked=True),
                       dict(restarts={"policy": "NEVER", "terminateOnExit": False}),
                       dict(restarts={"policy": "ALWAYS"}), dict(mounts={"persistent": {"size": 1}}),
                       dict(mounts={"network": "test"}), dict(disk=40), dict(cost=1),
                       dict(gpu={"id": pilot.GPU, "count": 2}), dict(cloud="COMMUNITY")]:
            with self.assertRaises(pilot.Refused):
                pilot.verify(job, pod | change)

    def test_lost_creation_response(self):
        job, _ = self.lease()
        pilot.cleanup(self.client, job)
        self.assertFalse(self.client.live)
        self.assertEqual(self.client.deletes, 1)
        self.assertEqual(job["id"], "testpod")
        self.assertTrue(job["deleted"])

    def test_ssh_target(self):
        key = pilot.BASE / "oneshot"
        direct = dict(host="127.0.0.1", port=30000, username="root")
        with self.assertRaises(pilot.Refused):
            pilot.remote_args(direct, key)
        direct["host"] = "8.8.8.8"
        args = pilot.remote_args(direct, key)
        self.assertIn("IdentityAgent=none", args)
        self.assertIn("StrictHostKeyChecking=accept-new", args)


if __name__ == "__main__":
    unittest.main()
