"""Test development catalog lifecycle using fake commands and private gate files."""
import os
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class DevCatalogTest(unittest.TestCase):
    def setUp(self):
        self.scratch = tempfile.TemporaryDirectory()
        self.directory = Path(self.scratch.name)
        self.log = self.directory / "commands.log"
        self.gate = self.directory / "portal-ready"
        self.key = self.directory / "app.key"
        self.key.write_text("synthetic-key\n")
        self.manifest = self.directory / "product.json"
        self.manifest.write_text('{"manifest_version":1,"product_id":"018f0000-0000-7000-8000-000000000008","teams_mode":"team_workspace","schema_contract":5}\n')
        script_text = (ROOT / "docker/images/api/dev.sh").read_text()
        self.script = self.directory / "docker-dev.sh"
        self.script.write_text(
            script_text.replace("key_file=/run/portal/app.key", f"key_file={self.key}")
            .replace("gate=/tmp/portal-install-ready", f"gate={self.gate}")
        )
        self.bin = self.directory / "bin"
        self.bin.mkdir()
        self.stub("php", '''printf '%s\\n' "$*" >> "$COMMAND_LOG"
case "$*" in
    'artisan catalog:sync'*) exit "${CATALOG_EXIT:-0}" ;;
    'artisan app:check'*) exit "${CHECK_EXIT:-0}" ;;
esac
exit 0
''')
        self.stub("composer", 'printf "composer %s\\n" "$*" >> "$COMMAND_LOG"\n')
        self.stub("sleep", "exit 1\n")
        self.env = {
            **os.environ,
            "PATH": f"{self.bin}:{os.environ['PATH']}",
            "COMMAND_LOG": str(self.log),
            "APP_KEY": "",
            "APP_URL": "https://localhost:443",
            "PORTAL_DEV_DATABASE": "local",
            "DB_HOST": "postgres",
            "DB_PORT": "5432",
        }

    def tearDown(self):
        self.scratch.cleanup()

    def stub(self, name, body):
        target = self.bin / name
        target.write_text("#!/bin/sh\nset -eu\n" + body)
        target.chmod(0o700)

    def run_dev(self, *args, **overrides):
        if self.log.exists():
            self.log.unlink()
        result = subprocess.run(
            ["sh", str(self.script), *args],
            env={**self.env, **overrides},
            cwd=self.directory,
            capture_output=True,
            text=True,
            timeout=5,
        )
        calls = self.log.read_text().splitlines() if self.log.exists() else []
        return result.returncode, calls

    def test_missing_product_profile_stops_before_runtime_commands(self):
        self.manifest.unlink()
        self.gate.write_text("local-catalog-sync\n")
        for args in ((), ("install",), ("catalog",), ("php", "artisan", "queue:work")):
            self.assertEqual(self.run_dev(*args), (1, []))

    def test_startup_gate_records_effective_mode(self):
        cases = [
            ((), {}, "local-catalog-sync", "artisan app:install --no-interaction"),
            (("--deploy",), {}, "local-catalog-sync", "artisan app:install --deploy --no-interaction"),
            (("--check",), {}, "read-only", "artisan app:check --no-interaction"),
            ((), {"PORTAL_DEV_DATABASE": "external"}, "read-only", "artisan app:check --no-interaction"),
            (("--deploy",), {"PORTAL_DEV_DATABASE": "external"}, "read-only", "artisan app:install --deploy --no-interaction"),
        ]
        for args, overrides, marker, expected in cases:
            with self.subTest(args=args, overrides=overrides):
                self.gate.unlink(missing_ok=True)
                code, calls = self.run_dev("install", *args, **overrides)
                self.assertEqual(code, 0)
                self.assertEqual(self.gate.read_text().strip(), marker)
                self.assertIn(expected, calls)

    def test_ordinary_local_api_restart_checks_after_single_sync(self):
        self.gate.write_text("local-catalog-sync\n")
        code, calls = self.run_dev()
        self.assertEqual(code, 0)
        self.assertEqual(calls, [
            "artisan catalog:sync --no-interaction",
            "artisan app:check --no-interaction",
            "artisan serve --no-reload --host=0.0.0.0 --port=8000",
        ])

    def test_explicit_check_external_and_old_gate_never_sync(self):
        for marker, overrides in [
            ("read-only", {}),
            ("local-catalog-sync", {"PORTAL_DEV_DATABASE": "external"}),
            ("local-catalog-sync", {"DB_HOST": "external"}),
            ("local-catalog-sync", {"DB_PORT": "5433"}),
            ("", {}),
        ]:
            with self.subTest(marker=marker, overrides=overrides):
                self.gate.write_text(marker)
                code, calls = self.run_dev(**overrides)
                self.assertEqual(code, 0)
                self.assertEqual(calls, [
                    "artisan app:check --no-interaction",
                    "artisan serve --no-reload --host=0.0.0.0 --port=8000",
                ])

    def test_catalog_failure_and_failed_readiness_do_not_serve(self):
        self.gate.write_text("local-catalog-sync\n")
        code, calls = self.run_dev(CATALOG_EXIT="1", CHECK_EXIT="1")
        self.assertNotEqual(code, 0)
        self.assertEqual(calls, [
            "artisan catalog:sync --no-interaction", "artisan app:check --no-interaction"
        ])

    def test_worker_scheduler_reverb_remain_read_only(self):
        self.gate.write_text("local-catalog-sync\n")
        for command in ("queue:work", "schedule:work", "reverb:start"):
            with self.subTest(command=command):
                code, calls = self.run_dev("php", "artisan", command)
                self.assertEqual(code, 0)
                self.assertEqual(calls, ["artisan app:check --no-interaction", f"artisan {command}"])

    def test_manual_catalog_requires_writable_local_gate(self):
        self.gate.write_text("local-catalog-sync\n")
        code, calls = self.run_dev("catalog")
        self.assertEqual(code, 0)
        self.assertEqual(calls, ["artisan catalog:sync --no-interaction", "artisan app:check --no-interaction"])
        self.gate.write_text("read-only\n")
        self.assertEqual(self.run_dev("catalog"), (1, []))
        self.gate.write_text("local-catalog-sync\n")
        self.assertEqual(self.run_dev("catalog", PORTAL_DEV_DATABASE="external"), (1, []))
        self.gate.unlink()
        self.assertEqual(self.run_dev("catalog"), (1, []))

    def test_manage_catalog_uses_only_existing_api_and_refuses_readonly_or_external(self):
        self.stub("fake-compose", """printf '%s\\n' "$*" >> "$COMMAND_LOG"
case "$*" in
    'ps --status running --services') printf '%s\\n' "${RUNNING_SERVICES:-api}" ;;
esac
""")
        env_file = self.directory / ".env"
        env_file.touch()
        base_env = {**self.env, "DEV_ENV_FILE": str(env_file), "DEV_DATABASE": "local"}

        def manage(mode="", **overrides):
            self.log.unlink(missing_ok=True)
            result = subprocess.run(
                ["sh", str(ROOT / "docker/dev/manage.sh"), "dev-catalog", mode, "fake-compose"],
                env={**base_env, **overrides}, capture_output=True, text=True, timeout=5,
            )
            return result.returncode, self.log.read_text().splitlines() if self.log.exists() else []

        self.assertEqual(manage(), (0, [
            "ps --status running --services",
            "exec -T api sh /usr/local/bin/docker-dev.sh catalog",
        ]))
        self.assertEqual(manage("--check"), (1, []))
        self.assertEqual(manage(DEV_DATABASE="external"), (1, []))
        self.assertEqual(manage(RUNNING_SERVICES="web"), (1, ["ps --status running --services"]))
        self.assertFalse(Path(str(env_file) + ".lifecycle.lock").exists())

    def test_make_target_uses_existing_api_and_production_is_check_only(self):
        manage = (ROOT / "docker/dev/manage.sh").read_text()
        branch = manage.split("    dev-catalog)", 1)[1].split("    dev-runtime)", 1)[0]
        self.assertIn('ps --status running --services', branch)
        self.assertIn('exec -T api sh /usr/local/bin/docker-dev.sh catalog', branch)
        self.assertNotIn(" up ", branch)
        self.assertNotIn(" run ", branch)
        production = (ROOT / "docker/images/api/production.sh").read_text()
        self.assertNotIn("catalog:sync", production)
        self.assertIn("app:install --deploy", production)
        self.assertIn("app:check --no-interaction", production)


if __name__ == "__main__":
    unittest.main()
