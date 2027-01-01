# Deployment

Confirm the target environment, release identity, maintenance window and recovery procedure before activation.

## Production requirements

- **API:** Serve Laravel from `api/public`. Set `APP_ENV=production`, `APP_DEBUG=false` and `SESSION_SECURE_COOKIE=true`. Preserve the application key and store credentials securely.
- **Web:** Build with `npm ci` and `npm run build` in `web/`. Serve `web/dist` with SPA fallback. Use the same `PORTAL_URL_PREFIX` in the build and Laravel.
- **Routing:** Use HTTPS and one origin. Route `/api/*`, `/sanctum/csrf-cookie` and `/up` to Laravel before SPA fallback. Set `APP_URL` to the origin, configure `SANCTUM_STATEFUL_DOMAINS` and keep `SESSION_PATH=/`.
- **Services:** Run the database queue worker for both default and realtime queues and Laravel scheduler. Configure persistent storage, database backups and mail. Review [optional services](OPERATIONS.md#optional-reverb-realtime-foundation) and [add-ons](ADDONS.md) before enabling them.

## Release checks

1. Run the [quality checks](DEVELOPMENT.md#quality-checks). Verify PHP extensions with `composer check-platform-reqs`.
2. Follow the [upgrade procedure](OPERATIONS.md#runtime-settings-and-upgrades). Verify backups, apply pending migrations and restart long-running processes on the same release.
3. Check `/api/v1/health`, sign-in, session cookies, authorized and denied access, queues and scheduled tasks. Verify enabled integrations separately.
4. Confirm recovery with a matching database and configuration backup. After new writes, review forward recovery before changing the schema.

## Production Docker

Use Docker Compose 2.24.4 or newer and Python 3 on Linux. The release package runs without a checkout. The external reverse proxy terminates TLS on a separate server. Caddy serves the SPA, sends API, CSRF and health requests directly to PHP-FPM and proxies WebSocket upgrades to Reverb. Only Caddy publishes a port. Services use a project-scoped bridge with automatic address allocation.

### Network and trust

Set APP_BIND_IP to the Docker host's private LAN IPv4 address and APP_PORT to a free application port other than 80 or 443. Use a distinct PROJECT_NAME, port, origin, database, credentials and storage per installation. Configure the firewall **before activation** to allow only the external proxy to the published TCP port. Enforce this on the network firewall or in the Docker forwarding path. Verify from an unrelated LAN host that the connection fails. A host INPUT rule alone may miss Docker-published traffic.

At the edge, redirect HTTP to HTTPS, allow only DOMAIN, preserve Host, support WebSocket upgrades and set an appropriate idle timeout. Send HTTP to APP_BIND_IP:APP_PORT. Strip all client-supplied Forwarded, X-Forwarded-* and X-Real-IP headers. Set X-Forwarded-Proto to https and X-Forwarded-For to one verified client IP. Set TRUSTED_PROXY_IP to the single IPv4 peer Caddy actually sees. If NAT collapses distinct sources into that address, fix the network path first. Caddy rejects unexpected peers, hostnames and missing or malformed forwarding metadata. It passes normalized HTTPS and client address parameters to FastCGI. Laravel needs no wildcard proxy trust.

For encrypted upstream traffic, terminate HTTPS at a private TLS listener on the Docker host, verify its certificate and hostname at the external proxy, and forward locally to Caddy. Restrict the listener to the external proxy and the Caddy port to that listener. Configure TRUSTED_PROXY_IP for the final peer and repeat the negative tests. Keep Caddy HTTP-only. See [Docker firewall guidance](https://docs.docker.com/engine/network/packet-filtering-firewalls/) and [Caddy reverse proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy).

### Build and promotion

Main-branch pushes and pull requests run the quality checks. The Starter Kit tests both workspace modes; a derivative tests the configured product profile, including frontend checks. A Starter Kit tag without a tracked product manifest runs only the lightweight profile preflight; it does not repeat full quality checks or publish product images. A derivative stable version tag requires the latest successful main-push quality run for the exact tagged commit and configured profile before building Linux amd64 and arm64 images and uploading portal-release. If the matching main run is missing, incomplete or unsuccessful, publishing fails closed; rerun the tag workflow after the matching main run succeeds. For a separate registry use a Buildx builder supporting both platforms, authenticate first and run from the checkout root.

```sh
IMAGE_BASE="$REGISTRY/$NAMESPACE/portal" VERSION="$VERSION" sh docker/production/release/build.sh
```

Use a new output directory for each build. Test the two index digests in images.env on both platforms. Promote the same manifest and blobs to production, checking both digests after copying. Keep the previous package. PORTAL_URL_PREFIX is fixed for the release because it affects SPA asset paths, the manifest and Service Worker scope. Keep it identical in Laravel. Other site settings are injected at runtime.

### Installation

Unpack portal-release. Copy .env.example to a private file outside this directory with mode 0600. Fill in API_IMAGE, WEB_IMAGE and PORTAL_URL_PREFIX from images.env. Set DOMAIN and APP_URL to the matching public HTTPS hostname and origin. Generate a Laravel key once and preserve it. Supply credentials from the operator's secret store at runtime. Docker administrators can inspect container environment values. Avoid shell overrides and never publish rendered Compose output.

PostgreSQL 17 always runs on the internal database bridge. The database has no published port and Caddy has no route to it. Laravel uses the same database for sessions, cache and queues. Set DB_DATABASE, DB_USERNAME and DB_PASSWORD for the application. Set POSTGRES_PASSWORD to a separate administrator password. On first startup the bundled SQL creates the application role and database. Only the PostgreSQL container receives the administrator password.

Keep the project name and existing volume for upgrades. Initialization runs only on an empty volume. For a previous local installation, check the existing role and database owner before switching. If the application role is a superuser, provision a separate administrator and remove excess privileges in a tested maintenance window. For a previous external database, restore a verified backup into the new internal database before activation. Never point a live instance at a fresh empty database.

Set FILESYSTEM_DISK=s3 with AWS_BUCKET, AWS_DEFAULT_REGION and credentials. For compatible storage configure AWS_ENDPOINT and AWS_USE_PATH_STYLE_ENDPOINT. Production requires bounded SMTP: set MAIL_MAILER=smtp, MAIL_HOST, MAIL_PORT (587 STARTTLS or 465 implicit TLS), MAIL_SCHEME (smtp or smtps), MAIL_FROM_ADDRESS, MAIL_FROM_NAME, any required credentials and MAIL_TIMEOUT (1–10 seconds). TLS is required and the peer certificate must validate; log/array/failover are not production transports. The transactional capability rejects unsafe configuration before issuing new verification/reset/invitation/email-change requests, and the native mail-send boundary rechecks the selected transport just before delivery. A transport configuration check is not delivery proof; verify using a designated test recipient, inspect delivery status without exposing mail bodies, signed links or credentials. Existing account sign-in and already-issued verification/reset links do not require new SMTP delivery. The default COMPOSE_PROFILES=realtime starts Reverb. Supply the three REVERB_APP_* values. The public endpoint uses the HTTPS origin and /app/*, while publishing stays internal. For push provide PORTAL_WEB_PUSH_SUBJECT and the public and private key pair. Set CHAT_KEY_SOURCE to the absolute canonical path of an owner-only key ring outside the source and release directories, readable by UID 33. See [Chat key provisioning](ADDONS.md#chat-key-provisioning-separate-operator-approval). Verify effective database-backed settings after upgrades. Feature flags in the environment example default to ON, but enablement never bypasses permissions, deployment capability, device consent or operator policy. Populate all necessary integration values before deployment; public templates deliberately contain no secrets.

```sh
export ENV_FILE=/absolute/path/to/production.env
prod() { sh manage.sh compose "$@"; }
sh manage.sh prod
sh manage.sh deploy
prod ps
```

For a fresh database, set PORTAL_BOOTSTRAP_NAME, PORTAL_BOOTSTRAP_USERNAME, PORTAL_BOOTSTRAP_EMAIL and a unique PORTAL_BOOTSTRAP_PASSWORD of at least 8 characters in the private environment file before deployment. Use an email address you control. Only the one-off installer receives the initial password directly through its process environment; `config/bootstrap.php` stores the administrator identity, never the password. Remove it from the file after successful installation. The verified protected administrator uses the regular application password policy (default minimum 8; configured stricter length and complexity apply). Fresh bootstrap does not force a first-login password change; normal MFA and explicit password-change or expiry requirements remain.

Optionally set `PORTAL_BOOTSTRAP_TEAM_NAME` and `PORTAL_BOOTSTRAP_TEAM_DESCRIPTION` (blank by default) for a new Teams workspace installation only. Exactly one team is created with the initial verified protected administrator as its Team Admin; no business role or demo data is created. Nonblank team settings are invalid in the Teams-disabled profile, and existing deployments ignore them.

### Version rollout

A derivative stable version tag publishes release artifacts only after CI succeeds; it does not deploy to a production server. A Starter Kit source tag does not publish product images. Select the reviewed API and web image digests from the same release, retain the matching previous release and a verified backup, and update the private production configuration deliberately. Use `sh manage.sh prod` to pull the chosen images, then `sh manage.sh deploy` in the approved maintenance window.

The deploy command acquires the installation lifecycle lock, stops application writers and the web/runtime services, recreates the existing gated API from the selected image, and invokes `app:install --deploy` once for that managed rollout. The installer applies supported pending migrations, inserts missing code-owned core permission definitions only, and verifies identity, schema, settings, catalog and protected administrator. There is no additional initialization container or automatic grant/overwrite. The runtime resumes only after the managed installer succeeds and `app:check` confirms readiness. A same-version ordinary API/worker/scheduler/Reverb restart runs only the read-only check; it does not discover a new release, migrate, synchronize catalog or change configuration. A failed deployment keeps the new API stopped for operator review and recovery. Do not run automatic tag-to-production upgrades.

### Deployment maintenance

Verify backups and the installed canonical lineage before changing the release. Existing historical lineages are not supported by the new fresh canonical baseline. Do not reset or manipulate migration history to bypass this check. Stop writers for a reviewed schema change, retain matching release/keys/storage/configuration and verify readiness before reopening traffic. See [Database](DATABASE.md) and [Operations](OPERATIONS.md).

### Backup and recovery

Use a private backup directory and unique filenames. Run from the release directory using absolute backup destinations.

```sh
umask 077
prod exec -T postgres sh -c 'pg_dump -U "$DB_USERNAME" -Fc "$DB_DATABASE"' > /secure/backup/portal.dump
prod exec -T postgres pg_restore -l < /secure/backup/portal.dump
prod run --rm --no-deps --pull never api tar -C storage/app -cf - . > /secure/backup/storage.tar
```

Test restores on an isolated instance with a fresh database. Restore matching application storage and configuration before testing recovery.

```sh
prod exec -T postgres sh -c 'createdb -U postgres -O "$DB_USERNAME" restore_check'
prod exec -T postgres sh -c 'pg_restore --exit-on-error -U "$DB_USERNAME" -d restore_check' < /secure/backup/portal.dump
```

For a compatible schema, block traffic and stop the application as above. Restore the previous release settings, prepare the matching images if missing and run sh manage.sh deploy without rerunning migrations. For incompatible changes, assess writes since the backup before choosing a forward fix or restoring the matching database and storage snapshot. Preserve the failed release's data for reconciliation.


### Optional external Redis infrastructure

Production does not bundle Redis. The default database-backed services and
single-instance file presence work without it. For shared optional Redis
infrastructure, configure the private external standalone endpoint with
`REDIS_HOST`, `REDIS_PORT`, `REDIS_SCHEME`, `REDIS_USERNAME` (if required),
`REDIS_PASSWORD` and distinct logical database numbers for the four native
connections. Use this single endpoint rather than per-feature credentials or
a database-bearing URL that can collapse the logical database separation.
The template uses Predis and TLS by default with peer and hostname
verification; use TCP only within an explicitly trusted isolated network.
Never publish Redis directly to the internet.

The installation namespace is derived from the application key; preserve the
key across upgrades and use distinct keys for separate installations.
Database 0 is reserved for future explicit Redis use, database 1 holds
ordinary Redis cache, database 2 ephemeral feature data, and database 3
native cache locks. If sharing a Redis server, allocate exclusive logical
databases to each installation or use a dedicated instance; Redis cache
flush ignores prefixes. Give each installation a restricted credential,
avoid destructive cache flush operations, and do not enable eviction for
locks. Redis Pub/Sub does not isolate by database, so Reverb scaling remains
disabled and uses a distinct installation-specific channel if enabled by a
future reviewed deployment. TLS and scaling connectivity need separate
validation before any such rollout.

Set `PORTAL_PRESENCE_STORE=redis` to use the shared ephemeral cache for
presence. Other existing default stores remain database-backed. New
ephemeral features may reuse the named Laravel store with separate keys,
bounded TTL and explicit unavailable behavior. Durable authorization,
access locks, transactional queues, delivery receipts and business records
must remain database-backed unless an independently reviewed migration
preserves their invariants.

Preflight from the application network: verify DNS, certificate trust and
hostname, authentication and all four selected databases. Use a separate
test installation to verify a scoped heartbeat across instances, expiry,
and unavailable-state behavior. Redis outage is not an authentication or
API readiness failure: presence returns unknown without switching stores.
Database backup and restore procedures remain unchanged.
