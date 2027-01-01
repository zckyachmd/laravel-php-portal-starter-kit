"""Offline fixtures for the derivative tag's exact-main quality attestation."""

from copy import deepcopy
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location(
    "verify_main_quality", Path(__file__).with_name("verify-main-quality.py")
)
gate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)

REPO = "owner/derivative"
SHA = "1" * 40
WORKFLOW_ID = 21


class MainQualityGateTest(unittest.TestCase):
    def setUp(self):
        self.run = {
            "id": 101,
            "run_number": 3,
            "run_attempt": 2,
            "workflow_id": WORKFLOW_ID,
            "path": gate.WORKFLOW + "@main",
            "head_sha": SHA,
            "head_branch": "main",
            "event": "push",
            "head_repository": {"full_name": REPO},
            "status": "completed",
            "conclusion": "success",
        }
        self.runs = [self.run]
        self.workflow = {"id": WORKFLOW_ID, "path": gate.WORKFLOW}
        self.jobs = [
            {
                "name": name,
                "run_id": self.run["id"],
                "head_sha": SHA,
                "status": "completed",
                "conclusion": "success",
            }
            for name in ("Product profile", "Quality (configured)")
        ]
        self.jobs[1]["steps"] = [
            {"name": name, "status": "completed", "conclusion": "success"}
            for name in ("Backend and manifest quality", "Frontend quality")
        ]

    def get(self, endpoint, **params):
        base = f"repos/{REPO}/actions"
        if endpoint == f"{base}/workflows/release.yaml":
            return self.workflow
        if endpoint == f"{base}/workflows/{WORKFLOW_ID}/runs":
            assert params == {
                "per_page": 100, "page": 1, "head_sha": SHA,
                "branch": "main", "event": "push",
            }, params
            return {"workflow_runs": self.runs, "total_count": len(self.runs)}
        if endpoint == f"{base}/runs/101/attempts/2/jobs":
            assert params == {"per_page": 100, "page": 1}, params
            return {"jobs": self.jobs, "total_count": len(self.jobs)}
        raise AssertionError(endpoint)

    def verify(self):
        return gate.verify(self.get, REPO, SHA)

    def test_exact_main_push_success(self):
        for path in (gate.WORKFLOW, gate.WORKFLOW + "@main", gate.WORKFLOW + "@refs/heads/main"):
            self.run["path"] = path
            self.assertEqual(self.verify(), 101)

    def test_missing_or_wrong_workflow(self):
        self.runs = []
        with self.assertRaises(ValueError):
            self.verify()
        self.runs = [self.run]
        self.workflow["path"] = ".github/workflows/other.yaml"
        with self.assertRaises(ValueError):
            self.verify()

    def test_wrong_run_identity_is_refused(self):
        for key, value in (
            ("head_sha", "2" * 40), ("head_branch", "develop"),
            ("event", "pull_request"), ("event", "workflow_dispatch"),
            ("workflow_id", 22), ("path", ".github/workflows/other.yaml"),
            ("path", gate.WORKFLOW + "@refs/tags/v0.0.1"),
            ("head_repository", {"full_name": "other/derivative"}),
        ):
            with self.subTest(key=key, value=value):
                self.runs = [{**self.run, key: value}]
                with self.assertRaises(ValueError):
                    self.verify()

    def test_latest_in_flight_or_failed_cannot_reuse_older_success(self):
        for status, conclusion in (("in_progress", None), ("queued", None), ("completed", "failure")):
            with self.subTest(status=status, conclusion=conclusion):
                self.runs = [self.run, {**self.run, "run_attempt": 3, "status": status, "conclusion": conclusion}]
                with self.assertRaises(ValueError):
                    self.verify()

    def test_missing_or_wrong_quality_jobs_and_steps(self):
        original = deepcopy(self.jobs)
        self.jobs = [self.jobs[0]]
        with self.assertRaises(ValueError):
            self.verify()
        for field, wrong in (("head_sha", "2" * 40), ("run_id", 9), ("conclusion", "skipped"), ("status", "in_progress")):
            self.jobs = deepcopy(original)
            self.jobs[1][field] = wrong
            with self.assertRaises(ValueError):
                self.verify()
        self.jobs = deepcopy(original)
        self.jobs[1]["steps"][1]["conclusion"] = "skipped"
        with self.assertRaises(ValueError):
            self.verify()


if __name__ == "__main__":
    unittest.main()
