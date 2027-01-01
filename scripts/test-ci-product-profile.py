"""Exercise the source/derivative release preflight with disposable Git indexes."""

import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts/ci-product-profile.sh"
AUTOLOAD = ROOT / "api/vendor/autoload.php"


class ProductReleaseGateTest(unittest.TestCase):
    def setUp(self):
        self.scratch = tempfile.TemporaryDirectory()
        self.root = Path(self.scratch.name)
        self.manifest = self.root / "api/product.json"
        self.manifest.parent.mkdir()
        self.output = self.root / "output"
        subprocess.run(["git", "init", "-q"], cwd=self.root, check=True)

    def tearDown(self):
        self.scratch.cleanup()

    def gate(self, ref_type="tag", ref_name="v0.0.1"):
        self.output.unlink(missing_ok=True)
        result = subprocess.run(
            ["sh", str(SCRIPT)],
            cwd=self.root,
            env={**os.environ, "GITHUB_REF_TYPE": ref_type, "GITHUB_REF_NAME": ref_name, "GITHUB_OUTPUT": str(self.output)},
            capture_output=True,
            text=True,
        )
        outputs = dict(line.split("=", 1) for line in self.output.read_text().splitlines()) if self.output.exists() else {}
        return result.returncode, outputs

    def track(self, value):
        self.manifest.write_text(json.dumps(value))
        subprocess.run(["git", "add", "api/product.json"], cwd=self.root, check=True)

    def validate(self):
        # Same application-owned guard as the quality step; no Laravel runtime/database needed.
        return subprocess.run(
            ["php", "-r", 'require $argv[1]; echo App\\Support\\Installation\\ProductProfile::readConfigured($argv[2])["teams_mode"];', str(AUTOLOAD), str(self.manifest)],
            capture_output=True,
            text=True,
        )

    def test_template_quality_has_two_profiles_never_publish(self):
        for ref in (("branch", "main"), ("tag", "v0.0.1")):
            code, output = self.gate(*ref)
            self.assertEqual(code, 0)
            self.assertEqual(output["publish"], "false")
            matrix = json.loads(output["matrix"])["include"]
            self.assertEqual([row["profile"] for row in matrix], ["team_workspace", "single_workspace"])
            self.assertEqual(len({row["product_id"] for row in matrix}), 2)
            self.assertEqual([row["frontend"] for row in matrix], [True, False])

    def test_tracked_derivative_both_profiles_quality_and_stable_tag_gate(self):
        for mode in ("team_workspace", "single_workspace"):
            self.track({"manifest_version": 1, "product_id": "018f0000-0000-7000-8000-000000000103", "teams_mode": mode, "schema_contract": 5})
            for ref, publish in [(("tag", "v0.0.1"), "true"), (("branch", "main"), "false"), (("tag", "v0.0.1-rc.1"), "false"), (("tag", "v00.0.1"), "false")]:
                code, output = self.gate(*ref)
                self.assertEqual(code, 0)
                self.assertEqual(output["publish"], publish)
                self.assertEqual(json.loads(output["matrix"])["include"], [{"profile": "configured", "product_id": "", "frontend": True}])
            guard = self.validate()
            self.assertEqual(guard.returncode, 0, guard.stderr)
            self.assertEqual(guard.stdout, mode)

    def test_tracked_malformed_or_reserved_manifest_fails_quality_not_template(self):
        for value in (
            {},
            {"manifest_version": 1, "product_id": "5962789d-82f3-4db8-b78a-4c15e04ff2d6", "teams_mode": "team_workspace", "schema_contract": 5},
            {"manifest_version": 1, "product_id": "018f0000-0000-7000-8000-000000000103", "teams_mode": "single_workspace", "schema_contract": 6},
        ):
            self.track(value)
            code, output = self.gate()
            self.assertEqual(code, 0)
            self.assertEqual(json.loads(output["matrix"])["include"][0]["profile"], "configured")
            self.assertNotEqual(self.validate().returncode, 0)
        self.manifest.write_text("")
        self.assertNotEqual(self.gate()[0], 0)

    def test_untracked_manifest_is_not_a_derivative(self):
        self.manifest.write_text("{}")
        self.assertNotEqual(self.gate()[0], 0)


if __name__ == "__main__":
    unittest.main()
