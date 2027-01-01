#!/usr/bin/env python3
"""Fresh local Docker development only. Never replace an existing Chat key."""
import base64
import json
import os
from pathlib import Path
import re
import secrets
import stat
import subprocess
import sys
import uuid

ROOT = Path(__file__).resolve().parents[2]
DIR_FLAGS = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
FILE_FLAGS = os.O_RDONLY | os.O_NOFOLLOW
RING_NAME = "keys.json"
VERSION = re.compile(r"[a-z][a-z0-9_-]{0,63}\Z")
MAX_BYTES = 16384

# The exact API connection is checked inside the existing gated API container.
# No tables, views, sequences or foreign tables in any non-system schema.
PROBE = r'''
try {
    if (getenv("APP_ENV") !== "local"
        || getenv("PORTAL_DEV_DATABASE") !== "local"
        || getenv("DB_HOST") !== "postgres" || getenv("DB_PORT") !== "5432"
        || getenv("PORTAL_CHAT_KEY_FILE") !== "/run/portal-chat/keys.json"
    ) exit(1);
    if ($argv[1] === "existing") exit(0);
    $db = getenv("DB_DATABASE");
    $user = getenv("DB_USERNAME");
    if (!preg_match("/^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/D", $db)
        || !preg_match("/^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/D", $user)) exit(1);
    $ssl = getenv("DB_SSLMODE") ?: "prefer";
    if (!in_array($ssl, ["disable","allow","prefer","require","verify-ca","verify-full"], true)) exit(1);
    $pdo = new PDO("pgsql:host=postgres;port=5432;dbname=".$db.";sslmode=".$ssl,
        $user, getenv("DB_PASSWORD"), [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    $count = $pdo->query("SELECT count(*) FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n
        ON n.oid=c.relnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema')
        AND left(n.nspname,3) <> 'pg_' AND c.relkind IN ('r','p','v','m','S','f')")->fetchColumn();
    exit((int)$count === 0 ? 0 : 1);
} catch (Throwable) { exit(1); }
'''


class Refused(Exception):
    pass


def open_dir(parent, name, create=False, private=False):
    if create:
        try:
            os.mkdir(name, 0o700, dir_fd=parent)
        except FileExistsError:
            pass
    fd = os.open(name, DIR_FLAGS, dir_fd=parent)
    info = os.fstat(fd)
    if info.st_uid != os.getuid() or (private and stat.S_IMODE(info.st_mode) != 0o700):
        os.close(fd)
        raise Refused("Unsafe development key directory; review ownership and permissions.")
    return fd


def read_ring(chat):
    try:
        before = os.stat(RING_NAME, dir_fd=chat, follow_symlinks=False)
    except FileNotFoundError:
        return False
    if (not stat.S_ISREG(before.st_mode) or before.st_uid != os.getuid()
            or stat.S_IMODE(before.st_mode) not in (0o400, 0o600)
            or not 0 < before.st_size <= MAX_BYTES):
        raise Refused("Existing Chat key is unsafe; restore the reviewed key, do not replace it.")
    fd = os.open(RING_NAME, FILE_FLAGS, dir_fd=chat)
    try:
        opened = os.fstat(fd)
        if (opened.st_ino, opened.st_dev, opened.st_mode, opened.st_uid) != (
                before.st_ino, before.st_dev, before.st_mode, before.st_uid):
            raise Refused("Chat key changed during inspection; review before retrying.")
        with os.fdopen(fd, "rb", closefd=False) as stream:
            data = stream.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES:
            raise ValueError
        def unique(pairs):
            result = {}
            for key, value in pairs:
                if key in result:
                    raise ValueError
                result[key] = value
            return result
        ring = json.loads(data, object_pairs_hook=unique)
        if (not isinstance(ring, dict) or set(ring) != {"namespace", "active_key_version", "keys"}
                or str(uuid.UUID(ring["namespace"])) != ring["namespace"].lower()
                or not VERSION.fullmatch(ring["active_key_version"])
                or not isinstance(ring["keys"], dict) or not 1 <= len(ring["keys"]) <= 64
                or ring["active_key_version"] not in ring["keys"]):
            raise ValueError
        decoded = set()
        for version, encoded in ring["keys"].items():
            if not VERSION.fullmatch(version) or not isinstance(encoded, str) or len(encoded) != 44:
                raise ValueError
            raw = base64.b64decode(encoded, validate=True)
            if len(raw) != 32 or base64.b64encode(raw).decode() != encoded or raw in decoded:
                raise ValueError
            decoded.add(raw)
    except (ValueError, TypeError, AttributeError, KeyError, RecursionError):
        raise Refused("Existing Chat key is invalid; restore the reviewed key, do not replace it.") from None
    finally:
        os.close(fd)
    return True


def no_application_key(dev):
    try:
        keys = open_dir(dev, "keys")
    except FileNotFoundError:
        return
    try:
        try:
            os.stat("app.key", dir_fd=keys, follow_symlinks=False)
        except FileNotFoundError:
            return
        raise Refused("Application key already exists; restore the original Chat key instead.")
    finally:
        os.close(keys)


def verify_compose(compose, existing):
    try:
        result = subprocess.run(
            [*compose, "exec", "-T", "api", "php", "-r", PROBE, "existing" if existing else "missing"],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=30, check=False)
    except (OSError, subprocess.TimeoutExpired):
        raise Refused("Cannot verify the gated local API database and key path; no key created.") from None
    if result.returncode != 0:
        raise Refused("Local database/key path is not verified for this operation; no key created.")


def publish(chat):
    # The independent namespace/key never travels through argv/env/stdout.
    payload = json.dumps({
        "namespace": str(uuid.uuid4()),
        "active_key_version": "v1",
        "keys": {"v1": base64.b64encode(secrets.token_bytes(32)).decode()},
    }, separators=(",", ":")).encode() + b"\n"
    name = ".key-" + secrets.token_hex(16)
    fd = os.open(name, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600, dir_fd=chat)
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(payload)
            stream.flush()
            os.fsync(stream.fileno())
        try:
            os.link(name, RING_NAME, src_dir_fd=chat, dst_dir_fd=chat, follow_symlinks=False)
        except FileExistsError:
            # First writer wins. Read and validate the winner; never overwrite.
            if not read_ring(chat):
                raise Refused("Concurrent Chat key publication could not be verified.")
        os.fsync(chat)
    finally:
        os.unlink(name, dir_fd=chat)


def run(command, compose):
    if os.environ.get("DEV_DATABASE", "local") != "local":
        raise Refused("Fresh key provisioning is limited to Compose-local development.")
    if command not in ("prepare", "provision") or (command == "provision" and not compose):
        raise Refused("Unsupported development key operation.")
    os.umask(0o077)
    root = os.open(ROOT, DIR_FLAGS)
    try:
        docker = open_dir(root, ".docker", create=True)
        try:
            dev = open_dir(docker, "dev", create=True)
            try:
                # Refuse missing keys for known established local key state before creating a directory.
                try:
                    chat = open_dir(dev, "chat", private=True)
                except FileNotFoundError:
                    no_application_key(dev)
                    if command != "prepare":
                        raise Refused("Protected Chat directory missing; no key created.")
                    chat = open_dir(dev, "chat", create=True, private=True)
                try:
                    existing = read_ring(chat)
                    if not existing:
                        no_application_key(dev)
                        if os.listdir(chat):
                            raise Refused("Chat directory contains unreviewed state; no key created.")
                    if command == "prepare":
                        # Create the missing host mount before Compose can create it as root.
                        # Never change an existing directory's mode or owner.
                        if not existing:
                            keys = open_dir(dev, "keys", create=True)
                            os.close(keys)
                        return
                    verify_compose(compose, existing)
                    if existing:
                        print("Existing protected development Chat key retained.")
                        return
                    # Recheck after the database probe and before first publication.
                    no_application_key(dev)
                    if read_ring(chat):
                        print("Existing protected development Chat key retained.")
                        return
                    if os.listdir(chat):
                        raise Refused("Chat directory changed during inspection; no key created.")
                    publish(chat)
                    if not read_ring(chat):
                        raise Refused("Could not verify published development Chat key.")
                    print("Protected fresh development Chat key provisioned; keep its backup with the database.")
                finally:
                    os.close(chat)
            finally:
                os.close(dev)
        finally:
            os.close(docker)
    finally:
        os.close(root)


if __name__ == "__main__":
    try:
        run(sys.argv[1] if len(sys.argv) > 1 else "", sys.argv[2:])
    except Refused as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
    except (OSError, ValueError, TypeError, RecursionError):
        # Don't leak path, key, JSON contents, or exception details.
        print("Development Chat key operation refused; review the protected key state.", file=sys.stderr)
        sys.exit(1)
