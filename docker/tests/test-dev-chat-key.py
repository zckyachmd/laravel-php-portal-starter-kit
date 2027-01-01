"""Exercise the local key lifecycle in isolated synthetic checkouts; never start Docker."""
import base64
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile
import unittest

SOURCE = Path(__file__).resolve().parents[1] / "dev" / "provision-chat-key.py"


class FreshDevChatKeyTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        self.script = self.root / "docker" / "dev" / SOURCE.name
        self.script.parent.mkdir(parents=True)
        shutil.copyfile(SOURCE, self.script)
        self.dev = self.root / ".docker" / "dev"
        self.chat = self.dev / "chat"
        self.ring = self.chat / "keys.json"
        self.compose = self.root / "fake-compose"
        # Only checks the delegated probe shape; no connection or actual container.
        self.compose.write_text(
            '#!/bin/sh\n[ "$1" = exec ] && [ "$2" = -T ] && [ "$3" = api ] && '
            '[ "$4" = php ] && [ "$5" = -r ] && [ -n "$6" ] || exit 7\n'
            'case "$7" in existing|missing) ;; *) exit 8 ;; esac\n'
            'exit "${FAKE_PROBE_EXIT:-0}"\n'
        )
        self.compose.chmod(0o700)

    def invoke(self, command, **override):
        env = {**os.environ, "DEV_DATABASE": "local", **override}
        args = [sys.executable, str(self.script), command]
        if command == "provision":
            args.append(str(self.compose))
        return subprocess.run(args, env=env, capture_output=True, text=True, check=False)

    def prepare(self):
        result = self.invoke("prepare")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertFalse(self.ring.exists())
        self.assertEqual(stat.S_IMODE(self.chat.stat().st_mode), 0o700)

    def publish(self):
        result = self.invoke("provision")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(stat.S_IMODE(self.ring.stat().st_mode), 0o600)
        content = json.loads(self.ring.read_bytes())
        self.assertEqual(set(content), {"namespace", "active_key_version", "keys"})
        self.assertEqual(len(base64.b64decode(content["keys"]["v1"], validate=True)), 32)
        for forbidden in [content["namespace"], content["keys"]["v1"]]:
            self.assertNotIn(forbidden, result.stdout + result.stderr)
        return self.ring.read_bytes()

    def test_fresh_and_idempotent(self):
        self.prepare()
        secret = self.publish()
        # An established application key does not permit rotation; existing valid ring retained.
        (self.dev / "keys").mkdir(exist_ok=True)
        (self.dev / "keys" / "app.key").write_text("synthetic-existing-app-key")
        first = self.ring.stat()
        self.assertEqual(self.invoke("prepare").returncode, 0)
        self.assertEqual(self.invoke("provision").returncode, 0)
        self.assertEqual(self.ring.read_bytes(), secret)
        self.assertEqual(self.ring.stat().st_ino, first.st_ino)
        self.assertEqual(self.ring.stat().st_mtime_ns, first.st_mtime_ns)

    def test_external_is_refused(self):
        for override in ({"DEV_DATABASE": "external"},):
            self.assertNotEqual(self.invoke("prepare", **override).returncode, 0)
            self.assertFalse(self.dev.exists())

    def test_probe_failure_preserves_missing_state(self):
        self.prepare()
        result = self.invoke("provision", FAKE_PROBE_EXIT="1")
        self.assertNotEqual(result.returncode, 0)
        self.assertFalse(self.ring.exists())
        self.assertEqual(list(self.chat.iterdir()), [])

    def test_existing_application_key_requires_restore(self):
        (self.dev / "keys").mkdir(parents=True)
        active = self.dev / "keys" / "app.key"
        active.write_text("synthetic-existing-app-key")
        self.assertNotEqual(self.invoke("prepare").returncode, 0)
        self.assertFalse(self.chat.exists())
        self.assertEqual(active.read_text(), "synthetic-existing-app-key")

    def test_existing_application_key_appears_between_prepare_and_provision(self):
        self.prepare()
        (self.dev / "keys").mkdir(exist_ok=True)
        (self.dev / "keys" / "app.key").write_text("synthetic")
        self.assertNotEqual(self.invoke("provision").returncode, 0)
        self.assertFalse(self.ring.exists())

    def test_invalid_existing_ring_is_untouched(self):
        self.prepare()
        self.ring.write_text('{"synthetic":"invalid"}')
        self.ring.chmod(0o600)
        initial = self.ring.read_bytes()
        self.assertNotEqual(self.invoke("prepare").returncode, 0)
        self.assertNotEqual(self.invoke("provision").returncode, 0)
        self.assertEqual(self.ring.read_bytes(), initial)

    def test_unsafe_mode_and_symlinks_refused(self):
        self.prepare()
        victim = self.root / "untouched"
        victim.write_text("synthetic")
        self.ring.symlink_to(victim)
        self.assertNotEqual(self.invoke("prepare").returncode, 0)
        self.assertEqual(victim.read_text(), "synthetic")
        self.ring.unlink()
        self.chat.chmod(0o755)
        self.assertNotEqual(self.invoke("prepare").returncode, 0)
        self.assertFalse(self.ring.exists())

    def test_unreviewed_directory_contents_refused(self):
        self.prepare()
        (self.chat / "partial-key").write_text("synthetic")
        self.assertNotEqual(self.invoke("provision").returncode, 0)
        self.assertFalse(self.ring.exists())

    def test_unsafe_existing_key_mode_refused_without_overwrite(self):
        self.prepare()
        old = self.publish()
        self.ring.chmod(0o644)
        self.assertNotEqual(self.invoke("provision").returncode, 0)
        self.assertEqual(self.ring.read_bytes(), old)
        self.assertEqual(stat.S_IMODE(self.ring.stat().st_mode), 0o644)


class ManageLifecycleTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        self.dev = self.root / "docker" / "dev"
        self.dev.mkdir(parents=True)
        shutil.copyfile(SOURCE, self.dev / SOURCE.name)
        shutil.copyfile(SOURCE.parent / "manage.sh", self.dev / "manage.sh")
        production = self.dev.parent / "production"
        production.mkdir()
        (production / "bootstrap-exec.sh").write_text(
            'portal_bootstrap_exec() { printf "%s\\n" installer >> "$FAKE_LOG"; }\n')
        self.compose = self.root / "fake-compose"
        self.log = self.root / "calls"
        self.envfile = self.dev / ".env"
        self.envfile.touch()
        self.compose.write_text(
            '#!/bin/sh\ncase "$1 $2" in\n'
            '  "config --environment") printf "%s\\n" "PORTAL_BOOTSTRAP_CHAT_ENABLED=${FAKE_DESIRED:-true}" "PORTAL_CHAT_KEY_FILE=${FAKE_CHAT_PATH-/run/portal-chat/keys.json}";;\n'
            '  "exec -T") printf "%s\\n" probe >> "$FAKE_LOG"; exit "${FAKE_PROBE_EXIT:-0}";;\n'
            '  *) printf "%s\\n" "$*" >> "$FAKE_LOG";;\n'
            'esac\n')
        self.compose.chmod(0o700)
        self.ring = self.root / ".docker" / "dev" / "chat" / "keys.json"

    def invoke(self, mode="", **override):
        env = {**os.environ, "DEV_ENV_FILE": str(self.envfile), "FAKE_LOG": str(self.log),
               "DEV_DATABASE": "local", **override}
        return subprocess.run(["sh", str(self.dev / "manage.sh"), "dev", mode, str(self.compose)],
                              env=env, capture_output=True, text=True, check=False)

    def test_fresh_probe_precedes_installer(self):
        result = self.invoke()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertTrue(self.ring.exists())
        calls = self.log.read_text().splitlines()
        self.assertLess(calls.index("up -d --no-deps --force-recreate api"), calls.index("probe"))
        self.assertLess(calls.index("probe"), calls.index("installer"))
        self.assertNotIn(json.loads(self.ring.read_bytes())["keys"]["v1"], result.stdout + result.stderr)

    def test_existing_blank_path_does_not_provision(self):
        result = self.invoke(FAKE_CHAT_PATH="")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertFalse(self.ring.exists())
        self.assertNotIn("probe", self.log.read_text().splitlines())

    def test_disabled_chat_external_and_check_skip_provision(self):
        for mode, override in (("", {"FAKE_DESIRED": "false"}),
                               ("", {"DEV_DATABASE": "external"}), ("--check", {}), ("--deploy", {}),
                               ("", {"FAKE_CHAT_PATH": "/other/path"})):
            self.assertEqual(self.invoke(mode, **override).returncode, 0)
            self.assertFalse(self.ring.exists())
            self.assertNotIn("probe", self.log.read_text().splitlines())

    def test_unverified_database_stops_gated_api_before_installer(self):
        result = self.invoke(FAKE_PROBE_EXIT="1")
        self.assertNotEqual(result.returncode, 0)
        calls = self.log.read_text().splitlines()
        self.assertIn("probe", calls)
        self.assertIn("stop api", calls)
        self.assertNotIn("installer", calls)
        self.assertFalse(self.ring.exists())


if __name__ == "__main__":
    unittest.main()
