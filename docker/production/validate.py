import base64
import json
import ipaddress
import re
import subprocess
import sys

services = json.load(sys.stdin)["services"]
api = services["api"]
env = api["environment"]
domain = env["SANCTUM_STATEFUL_DOMAINS"]
if env["APP_URL"] != "https://" + domain or len(domain) > 253 or not all(
    re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", label)
    for label in domain.split(".")
):
    sys.exit("Set DOMAIN and matching HTTPS APP_URL")
key = env["APP_KEY"]
if not re.fullmatch(r"base64:[A-Za-z0-9+/]{43}=", key) or not any(
    base64.b64decode(key[7:])
):
    sys.exit("Set a Laravel AES-256 application key")
if env["DB_USERNAME"] in {"postgres", "public"} or env["DB_USERNAME"].startswith("pg_"):
    sys.exit("Use a dedicated application database role")
if env["DB_DATABASE"] in {"postgres", "template0", "template1"}:
    sys.exit("Use a dedicated application database")
if env["DB_PASSWORD"] == services["postgres"]["environment"]["POSTGRES_PASSWORD"]:
    sys.exit("Use separate PostgreSQL administrator and application passwords")
port = services["web"]["ports"][0]
try:
    bind = ipaddress.IPv4Address(port["host_ip"])
    proxy = ipaddress.ip_address(services["web"]["environment"]["TRUSTED_PROXY_IP"])
except ValueError:
    sys.exit("Set APP_BIND_IP and a single TRUSTED_PROXY_IP")
if not any(bind in ipaddress.ip_network(cidr) for cidr in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")):
    sys.exit("APP_BIND_IP must be a private LAN IPv4 address")
if proxy.version != 4 or proxy.is_unspecified or proxy.is_multicast or proxy.is_loopback or proxy == bind:
    sys.exit("Use the distinct address of the external proxy")
if not 1 <= int(port["published"]) <= 65535 or int(port["published"]) in (80, 443):
    sys.exit("Invalid APP_PORT")
if env["PORTAL_WEB_PUSH_ENABLED"] == "true" and not all(
    env["PORTAL_WEB_PUSH_" + field] for field in ("SUBJECT", "PUBLIC_KEY", "PRIVATE_KEY")
):
    sys.exit("Web Push requires a subject and VAPID key pair")
if env["FILESYSTEM_DISK"] == "s3" and not env["AWS_BUCKET"]:
    sys.exit("S3 requires AWS_BUCKET")
if env["MAIL_MAILER"] == "smtp" and not env["MAIL_HOST"]:
    sys.exit("SMTP requires MAIL_HOST")
if ("reverb" in services) != (env["BROADCAST_CONNECTION"] == "reverb"):
    sys.exit("Enable REALTIME=true and BROADCAST_CONNECTION=reverb together")
if env["PORTAL_REALTIME_ENABLED"] == "true" and "reverb" not in services:
    sys.exit("Realtime requires the Reverb service")
if "reverb" in services and not all(env["REVERB_APP_" + field] for field in ("ID", "KEY", "SECRET")):
    sys.exit("Set Reverb credentials")
for name, service in services.items():
    image = service["image"]
    if not re.fullmatch(r"[^@\s]+@sha256:[0-9a-f]{64}", image):
        sys.exit(f"{name} requires an immutable image reference")
    if sys.argv[1] == "deploy":
        labels = json.loads(subprocess.check_output(
            ["docker", "image", "inspect", "--format", "{{json .Config.Labels}}", image]
        ))
        if name == "web" and (labels or {}).get("portal.url-prefix") != env["PORTAL_URL_PREFIX"]:
            sys.exit("Web image prefix differs from Laravel configuration")
