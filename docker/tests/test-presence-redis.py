"""Render optional Redis deployment contracts without touching running services."""
import json
import os
from pathlib import Path
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]


def render(mode, extra=None, profiles=None):
    sample = ROOT / mode / ".env.example"
    env = {
        "PATH": os.environ["PATH"],
        "HOME": os.environ["HOME"],
        "PROJECT_NAME": "portal-presence-contract",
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
        "DEV_ENV_FILE": str(sample),
        **(extra or {}),
    }
    args = ["docker", "compose", "--env-file", str(sample),
            "-f", str(ROOT / mode / "compose.yaml")]
    for profile in profiles or []:
        args += ["--profile", profile]
    args += ["config", "--format", "json"]
    return json.loads(subprocess.check_output(args, env=env))


class PresenceRedisTest(unittest.TestCase):
    def assert_database_defaults(self, services):
        for name in ("api", "worker", "scheduler", "reverb"):
            env = services[name]["environment"]
            self.assertEqual(env["SESSION_DRIVER"], "database")
            self.assertEqual(env["CACHE_STORE"], "database")
            self.assertEqual(env["QUEUE_CONNECTION"], "database")
            self.assertEqual(len({env[name] for name in (
                "REDIS_DB", "REDIS_CACHE_DB", "REDIS_EPHEMERAL_DB", "REDIS_LOCK_DB"
            )}), 4)
        self.assertIn("--queue=default,realtime", services["worker"]["command"])

    def test_development_default_and_opt_in(self):
        default = render("dev", profiles=["database", "queue", "scheduler", "realtime", "mail", "storage"])
        self.assertNotIn("redis", default["services"])
        self.assertEqual(default["services"]["api"]["environment"]["PORTAL_PRESENCE_STORE"], "file")
        self.assert_database_defaults(default["services"])
        enabled = render("dev", {"PORTAL_PRESENCE_STORE": "redis",
                                  "REDIS_PASSWORD": "synthetic-redis"},
                         profiles=["database", "queue", "scheduler", "realtime", "mail", "storage", "redis"])
        services = enabled["services"]
        self.assert_database_defaults(services)
        redis = services["redis"]
        self.assertNotIn("ports", redis)
        self.assertEqual(set(redis["networks"]), {"redis"})
        self.assertTrue(enabled["networks"]["redis"]["internal"])
        self.assertIn("synthetic-redis", redis["command"])
        self.assertIn("noeviction", redis["command"])
        self.assertIn("redis-cli ping", redis["healthcheck"]["test"][1])
        for name in ("api", "worker", "scheduler", "reverb"):
            env = services[name]["environment"]
            self.assertIn("redis", services[name]["networks"])
            self.assertEqual(env["PORTAL_PRESENCE_STORE"], "redis")
            self.assertEqual(env["REDIS_HOST"], "redis")
            self.assertEqual(env["REDIS_PASSWORD"], "synthetic-redis")
        for name in ("caddy", "web", "postgres", "mailpit", "rustfs"):
            self.assertNotIn("redis", services[name]["networks"])

    def test_web_modes_preserve_redis_and_worker_contract(self):
        profiles = ["database", "queue", "scheduler", "realtime", "mail", "storage", "redis"]
        for mode in ("hmr", "preview"):
            with self.subTest(mode=mode):
                services = render("dev", {"PORTAL_PRESENCE_STORE": "redis",
                                          "REDIS_PASSWORD": "synthetic-redis",
                                          "DEV_WEB_MODE": mode}, profiles=profiles)["services"]
                self.assertEqual(services["web"]["environment"]["DEV_WEB_MODE"], mode)
                self.assertNotIn("redis", services["web"]["networks"])
                self.assertIn("redis", services["api"]["networks"])
                self.assert_database_defaults(services)

    def test_production_external_store_is_optional(self):
        default = render("production")
        self.assertNotIn("redis", default["services"])
        self.assertEqual(default["services"]["api"]["environment"]["PORTAL_PRESENCE_STORE"], "file")
        self.assert_database_defaults(default["services"])
        enabled = render("production", {"PORTAL_PRESENCE_STORE": "redis",
                                        "REDIS_HOST": "redis.private.test",
                                        "REDIS_PASSWORD": "synthetic-redis"})
        self.assertNotIn("redis", enabled["services"])
        self.assert_database_defaults(enabled["services"])
        for name in ("api", "worker", "scheduler", "reverb"):
            env = enabled["services"][name]["environment"]
            self.assertEqual(env["PORTAL_PRESENCE_STORE"], "redis")
            self.assertEqual(env["REDIS_SCHEME"], "tls")
            self.assertEqual(env["REDIS_HOST"], "redis.private.test")
            self.assertEqual(env["REDIS_PASSWORD"], "synthetic-redis")
            self.assertEqual(env["REDIS_CLIENT"], "predis")


if __name__ == "__main__":
    unittest.main()
