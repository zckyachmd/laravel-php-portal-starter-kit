"""Render both deployment templates with synthetic configuration; never start containers."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]


class WorkerQueuesTest(unittest.TestCase):
    def test_both_queue_names_and_priority(self):
        env = {
            "PATH": os.environ["PATH"],
            "HOME": os.environ["HOME"],
            "PROJECT_NAME": "portal-contract",
            "API_IMAGE": "local/api:test",
            "WEB_IMAGE": "local/web:test",
            "APP_KEY": "synthetic",
            "APP_URL": "https://portal.test",
            "DOMAIN": "portal.test",
            "DB_DATABASE": "portal",
            "DB_USERNAME": "portal",
            "DB_PASSWORD": "synthetic",
            "CHAT_KEY_SOURCE": "/tmp/synthetic-key",
            "POSTGRES_PASSWORD": "synthetic-admin",
            "TRUSTED_PROXY_IP": "192.168.1.2",
            "APP_BIND_IP": "192.168.1.3",
            "APP_PORT": "8081",
        }
        for mode in ("dev", "production"):
            source = ROOT / mode / ".env.example"
            self.assertIn("PORTAL_WORKER_QUEUES=default,realtime", source.read_text())
            with tempfile.TemporaryDirectory() as directory:
                legacy = Path(directory) / ".env"
                legacy.write_text("\n".join(
                    line for line in source.read_text().splitlines()
                    if not line.startswith("PORTAL_WORKER_QUEUES=")
                ) + "\n")
                for file, override, expected in (
                    (source, {}, "default,realtime"),
                    (legacy, {}, "default,realtime"),
                    (source, {"PORTAL_WORKER_QUEUES": "realtime,default"}, "realtime,default"),
                ):
                    with self.subTest(mode=mode, file=file.name, queue=expected):
                        rendered = subprocess.check_output(
                            ["docker", "compose", "--env-file", str(file),
                             "-f", str(ROOT / mode / "compose.yaml"),
                             "--profile", "*", "config", "--format", "json"],
                            env={**env, "DEV_ENV_FILE": str(file), **override},
                        )
                        services = json.loads(rendered)["services"]
                        command = services["worker"]["command"]
                        position = command.index("queue:work")
                        self.assertEqual(command[position + 1], "database")
                        self.assertEqual(command[position + 2], f"--queue={expected}")
                        self.assertNotIn("queue:work", services["reverb"]["command"])


if __name__ == "__main__":
    unittest.main()
