import base64
import json
import re
import subprocess
import sys

services = json.load(sys.stdin)["services"]
api = services["api"]
env = api["environment"]
domain = env["SANCTUM_STATEFUL_DOMAINS"]
if env["APP_URL"] != "https://" + domain or not re.fullmatch(r"[a-zA-Z0-9.-]+", domain):
    sys.exit("Set DOMAIN and matching HTTPS APP_URL")
key = env["APP_KEY"]
if not re.fullmatch(r"base64:[A-Za-z0-9+/]{43}=", key) or not any(
    base64.b64decode(key[7:])
):
    sys.exit("Set a Laravel AES-256 application key")
if ("postgres" in services) != (env["DB_HOST"] == "postgres"):
    sys.exit("Use DB_HOST=postgres only with DATABASE=local")
if "postgres" in services and env["DB_SSLMODE"] != "disable":
    sys.exit("Local PostgreSQL requires DB_SSLMODE=disable")
if "postgres" not in services and env["DB_SSLMODE"] not in {"require", "verify-ca", "verify-full"}:
    sys.exit("External PostgreSQL requires TLS")
for name in ("api", "web"):
    service = services[name]
    image = service["image"]
    if not re.search(r":v\d+\.\d+\.\d+$", image):
        sys.exit("Set RELEASE_VERSION=v1.2.3")
    if sys.argv[1] == "prod" and "/" not in image:
        sys.exit("Set IMAGE_REGISTRY with a trailing slash")
    if sys.argv[1] == "deploy":
        labels = json.loads(subprocess.check_output(
            ["docker", "image", "inspect", "--format", "{{json .Config.Labels}}", image]
        ))
        digest = env.get(name.upper() + "_DIGEST")
        if digest:
            references = json.loads(subprocess.check_output(
                ["docker", "image", "inspect", "--format", "{{json .RepoDigests}}", image]
            ))
            if image.rsplit(":", 1)[0] + "@" + digest not in (references or []):
                sys.exit(f"{name} image digest differs from release record")
        if name == "web" and (labels or {}).get("portal.url-prefix") != env["PORTAL_URL_PREFIX"]:
            sys.exit("Web image prefix differs from Laravel configuration")
