# Deployment

> **Server template.** Confirm the hosting environment, release commands, migration order, smoke tests and rollback procedure before the first deployment.

## Production requirements

- **API:** Serve Laravel from `api/public`. Set `APP_ENV=production`, `APP_DEBUG=false` and `SESSION_SECURE_COOKIE=true`. Preserve the application key and store credentials securely.
- **Web:** Build with `npm ci` and `npm run build` in `web/`. Serve `web/dist` with SPA fallback. Use the same `PORTAL_URL_PREFIX` in the build and Laravel.
- **Routing:** Use HTTPS and one origin. Route `/api/*`, `/sanctum/csrf-cookie` and `/up` to Laravel before SPA fallback. Set `APP_URL` to the origin, configure `SANCTUM_STATEFUL_DOMAINS` and keep `SESSION_PATH=/`.
- **Services:** Run the default queue worker and Laravel scheduler. Configure persistent storage, database backups and mail. Review [optional services](DEVELOPMENT.md#optional-reverb-realtime-foundation) and [add-ons](ADDONS.md) before enabling them.

## Release checks

1. Run the [quality checks](CONTRIBUTING.md#quality-checks). Verify PHP extensions with `composer check-platform-reqs`.
2. Follow the [upgrade procedure](DEVELOPMENT.md#runtime-settings-and-upgrades). Verify backups, apply pending migrations and restart long-running processes on the same release.
3. Check `/api/v1/health`, sign-in, session cookies, authorized and denied access, queues and scheduled tasks. Verify enabled integrations separately.
4. Confirm recovery with a matching database and configuration backup. After new writes, review forward recovery before changing the schema.

## Production Docker

Use Docker Compose 2.24.4 or newer and Python 3 on Linux. The release package runs without a checkout. The external reverse proxy terminates TLS on a separate server. Caddy serves the SPA, sends API, CSRF and health requests directly to PHP-FPM and proxies WebSocket upgrades to Reverb. Only Caddy publishes a port. Services use a project-scoped bridge with automatic address allocation.

### Network and trust

Set APP_BIND_IP to the Docker host's private LAN IPv4 address and APP_PORT to a free application port other than 80 or 443. Use a distinct PROJECT_NAME, port, origin, database, credentials and storage per installation. Configure the firewall **before activation** to allow only the external proxy to the published TCP port. Enforce this on the network firewall or in the Docker forwarding path. Verify from an unrelated LAN host that the connection fails. A host INPUT rule alone may miss Docker-published traffic.

At the edge, redirect HTTP to HTTPS, allow only DOMAIN, preserve Host, support WebSocket upgrades and set an appropriate idle timeout. Send HTTP to APP_BIND_IP:APP_PORT. Strip all client-supplied Forwarded, X-Forwarded-* and X-Real-IP headers. Set X-Forwarded-Proto to https and X-Forwarded-For to one verified client IP. Set TRUSTED_PROXY_IP to the single IPv4 peer Caddy actually sees. If NAT collapses distinct sources into that address, fix the network path first. Caddy rejects unexpected peers, hostnames and missing or malformed forwarding metadata. It passes normalized HTTPS and client address parameters to FastCGI. Laravel needs no wildcard proxy trust.

For encrypted upstream traffic, terminate HTTPS at a private TLS listener on the Docker host, verify its certificate and hostname at the external proxy, and forward locally to Caddy. Restrict the listener to the external proxy and the Caddy port to that listener. Configure TRUSTED_PROXY_IP for the final peer and repeat the negative tests. Keep Caddy HTTP-only. See [Docker firewall guidance](https://docs.docker.com/engine/network/packet-filtering-firewalls/) and [Caddy reverse proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy).

### Build and promotion

The tag workflow builds Linux amd64 and arm64 images and uploads portal-release. For a separate registry use a Buildx builder supporting both platforms, authenticate first and run from the checkout root.

```sh
IMAGE_BASE="$REGISTRY/$NAMESPACE/portal" VERSION="$VERSION" sh docker/production/release/build.sh
```

Use a new output directory for each build. Test the two index digests in images.env on both platforms. Promote the same manifest and blobs to production, checking both digests after copying. Keep the previous package. PORTAL_URL_PREFIX is fixed for the release because it affects SPA asset paths, the manifest and Service Worker scope. Keep it identical in Laravel. Other site settings are injected at runtime.

### Installation

Unpack portal-release. Copy .env.example to a private file outside this directory with mode 0600. Fill in API_IMAGE, WEB_IMAGE and PORTAL_URL_PREFIX from images.env. Set DOMAIN and APP_URL to the matching public HTTPS hostname and origin. Generate a Laravel key once and preserve it. Supply credentials from the operator's secret store at runtime. Docker administrators can inspect container environment values. Avoid shell overrides and never publish rendered Compose output.

PostgreSQL 17 always runs on the internal database bridge. The database has no published port and Caddy has no route to it. Laravel uses the same database for sessions, cache and queues. Set DB_DATABASE, DB_USERNAME and DB_PASSWORD for the application. Set POSTGRES_PASSWORD to a separate administrator password. On first startup the bundled SQL creates the application role and database. Only the PostgreSQL container receives the administrator password.

Keep the project name and existing volume for upgrades. Initialization runs only on an empty volume. For a previous local installation, check the existing role and database owner before switching. If the application role is a superuser, provision a separate administrator and remove excess privileges in a tested maintenance window. For a previous external database, restore a verified backup into the new internal database before activation. Never point a live instance at a fresh empty database.

Set FILESYSTEM_DISK=s3 with AWS_BUCKET, AWS_DEFAULT_REGION and credentials. For compatible storage configure AWS_ENDPOINT and AWS_USE_PATH_STYLE_ENDPOINT. For SMTP set MAIL_MAILER=smtp, MAIL_HOST, MAIL_PORT, MAIL_SCHEME and credentials. For Reverb set REALTIME=true, BROADCAST_CONNECTION=reverb, PORTAL_REALTIME_ENABLED=true and the three REVERB_APP_* values. The public endpoint uses the HTTPS origin and /app/*, while publishing stays internal. For push provide PORTAL_WEB_PUSH_SUBJECT and the public and private key pair. Verify effective database-backed settings after upgrades.

```sh
export ENV_FILE=/absolute/path/to/production.env
prod() { sh manage.sh compose "$@"; }
sh manage.sh prod
sh manage.sh migrate
sh manage.sh deploy
prod ps
```

Keep the same options for each invocation. For upgrades, block traffic, stop all writers including Reverb when enabled, back up data and configuration, then migrate once. Reopen traffic only after verifying the public health endpoint, SPA assets, sign-in, secure cookies, generated URLs, WebAuthn and enabled integrations. Test forwarded-header spoofing and WebSocket delivery through the external HTTPS origin. Verify persistence across restart and rehearse recovery on a separate instance.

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
