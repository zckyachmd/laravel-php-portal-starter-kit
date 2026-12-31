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

## Single-server Docker template

Use Linux with Docker Compose 2.24.4 or newer, Make and Python 3. Adapt DNS, firewall, storage, mail and database access to the server. The release process allows a maintenance window. Blue-green deployment is a later option once schema compatibility and traffic switching have been tested.

### Configuration

Copy `docker/production/.env.example` to a private file outside the checkout, for example `/etc/portal/production.env`, with mode 0600. Set `DOMAIN` to the public hostname and `APP_URL` to its HTTPS origin. Generate a new key once with `php artisan key:generate --show` from an isolated API setup. Keep it across upgrades. Compose environment values are accessible to Docker administrators. Use a clean shell because exported variables override the file.

Choose the database and proxy independently.

| Database | HTTPS | Make options | Compose additions |
| --- | --- | --- | --- |
| External | Existing proxy | Default | None |
| External | Caddy | `PROXY=caddy` | `caddy.yaml` |
| Local | Existing proxy | `DATABASE=local` | `postgres.yaml` |
| Local | Caddy | `DATABASE=local PROXY=caddy` | Both |

For external PostgreSQL, use TLS and the server's connection settings. For local PostgreSQL use `DB_HOST=postgres`, `DB_SSLMODE=disable` on the private Compose network and a unique password. The database has no published port. With an existing proxy, forward the entire origin to `http://127.0.0.1:8080` and preserve the Host header. With Caddy, point DNS at the server, allow ports 80 and 443 and reserve them for Caddy. It handles certificate issuance and renewal. Nginx forwards API traffic to PHP-FPM and serves the SPA.

### Publishing

On a clean checkout of the latest `origin/main`, run `make release VERSION=v1.2.3`. This pushes an annotated tag and triggers GitHub Actions. The workflow checks both applications before publishing. If publication fails, inspect the run and retry the same workflow. Use only a completed pair and retain its digest artifact. Set `IMAGE_REGISTRY=ghcr.io/owner/` in the server file, replacing owner with the lowercase repository owner. Authenticate for private packages. To use another registry, configure Actions variables `IMAGE_REGISTRY` (hostname), `REGISTRY_USERNAME` and secret `REGISTRY_TOKEN`. Match `PROJECT_NAME` on both sides.

The web image defaults to the root path. For a subpath, set `PORTAL_URL_PREFIX=/portal` in Actions variables before tagging or in the server file before a local build. Match it in Laravel. Use a new version for a different build.

### Preparing and activating a release

This example uses both optional services. Adjust the exports and Compose files together for other combinations.

```sh
export ENV_FILE=/etc/portal/production.env DATABASE=local PROXY=caddy
prod() {
  docker compose --env-file "$ENV_FILE" --profile production \
    -f docker/production/compose.yaml -f docker/production/postgres.yaml \
    -f docker/production/caddy.yaml "$@"
}
make prod
```

Set `RELEASE_VERSION` in the file before preparing images. For registry releases copy the SHA-256 values from the artifact into `API_DIGEST` and `WEB_DIGEST` including the `sha256:` prefix. For a local build, check out the intended release, leave both digest fields empty and run `make prod-build` instead. Keep the previous configuration and image pair. A failed pull stops preparation.

1. For a new local database run `prod up -d --wait postgres`. For upgrades block public traffic, stop Caddy if used, then run `prod stop web worker scheduler api`. Stop any other writers.
2. Back up the database, storage volume and private configuration. Verify the backup before proceeding. For the local database use the commands below.
3. Run `prod run --rm --no-deps --pull never api php artisan migrate --force` once. If it fails, keep traffic blocked and inspect migration status.
4. Run `make deploy`. It checks local image availability, configured digests and the web prefix, then starts the application with pulling and building disabled. Check `prod ps`, logs and the health endpoint. With Caddy stopped, use `prod exec web wget -qO- http://127.0.0.1:8080/api/v1/health`. With an external proxy use the loopback port.
5. Start Caddy with `prod up -d caddy` or reopen the existing proxy. Confirm HTTPS, portal assets, sign-in, queue and scheduler behavior.

### Backup and recovery

Use a private backup directory and unique filenames. Run from the repository root using absolute backup destinations.

```sh
umask 077
prod exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > /secure/backup/portal.dump
prod exec -T postgres pg_restore -l < /secure/backup/portal.dump
prod run --rm --no-deps --pull never api tar -C storage/app -cf - . > /secure/backup/storage.tar
```

Test restores in an isolated database. Create a fresh empty database named `restore_check` first, then run the following command. Restore matching application storage and configuration before testing recovery.

```sh
prod exec -T postgres sh -c 'pg_restore --exit-on-error -U "$POSTGRES_USER" -d restore_check' < /secure/backup/portal.dump
```

For a compatible schema, block traffic and stop the application as above. Restore the previous release settings, prepare the matching images if missing and repeat activation from step 4. For incompatible changes, assess writes since the backup before choosing a forward fix or restoring the matching database and storage snapshot. Preserve the failed release's data for reconciliation.
