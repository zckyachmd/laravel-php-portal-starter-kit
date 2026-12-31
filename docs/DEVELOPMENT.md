# Development guide

Use the locked dependencies for each application. For Docker, see [Local Compose](#local-compose).

## API

```sh
cd api
composer setup
```

`composer setup` installs the locked PHP dependencies and creates `.env` only if it is missing. It does not generate keys, run migrations, or install/build JavaScript. For a new **local** environment, configure the database in `.env` and generate the app key only if `APP_KEY` is blank. For SQLite's default path, create `database/database.sqlite` if it does not exist. Then run `php artisan migrate` explicitly against the intended local database. Do not reset existing databases or rotate existing keys as a setup shortcut.

```sh
composer dev
```

`composer dev` starts Laravel's loopback HTTP server; it does not call the Node-powered Laravel `artisan dev` runner or start a queue worker. If an API feature needs a worker, start `php artisan queue:work` separately with the intended queue environment.

### Fresh installation: News and Chat defaults

Before creating the first account, after the ordinary single-batch `php artisan migrate` on a truly empty new database, initialize available defaults explicitly:

```sh
php artisan app:addons:initialize-fresh-defaults --confirm
```

News starts enabled when ready. Chat also requires a [protected key file](ADDONS.md#chat-key-provisioning-separate-operator-approval). The command registers permissions without granting them. For existing installations use the module settings.

### Optional management sample data

Only in a local/test database that you explicitly intend to populate, with an already reviewed single protected Super Admin account, run the dedicated seeder from `api/`. The environment value must exactly equal the configured database name/path (the example uses the default SQLite path):

```sh
PORTAL_MANAGEMENT_DEMO_DATABASE="$PWD/database/database.sqlite" php artisan db:seed --class=ManagementDemoSeeder
```

For local PostgreSQL, use the exact database name. Seeders reject production, remote databases and partial or modified fixtures.

### Optional invitation sample data

Enable invitations in Settings and explicitly confirm the intended local database. This independent fixture does not require or modify Management demo samples:

```sh
PORTAL_INVITATION_DEMO_DATABASE="$PWD/database/database.sqlite" php artisan db:seed --class=InvitationDemoSeeder
```

The fixture covers existing and new recipients, invitation states and join codes.

Use a protected administrator with the required assignment, invitation and join-code permissions. Use a separate local database for a clean rerun.

In a separate terminal, from `api/`:

```sh
composer quality       # Pint check → Larastan/PHPStan → Laravel tests
composer format        # Apply the Laravel Pint preset when intentionally formatting
composer format:check  # Check without changing files
composer analyse       # Larastan/PHPStan level 5
php artisan test       # Run the Laravel test suite alone
```

Build the portal from `web/`.

### Configuration ownership

- Branding and profile uploads require typed settings and GD support. Disabling uploads preserves stored images.
- `PORTAL_PASSWORD_EXPIRY_DAYS` seeds expiry at installation. Use 1–36500 days or leave blank to disable. Manage subsequent changes in Settings.
- Browser storage holds presentation hints. The API owns account preferences, policy, permissions and limits.

## Web

```sh
cd web
npm ci
npm run dev
```

Run coordinated UI checks after changes:

```sh
npm run quality        # Prettier, Oxlint, TypeScript, generated contract, and tests
npm run build          # production build remains a separate verification
```

Web formatting is backed by the checked-in Prettier config: two spaces, single quotes, no semicolons, and trailing commas where supported. Use `camelCase` for variables/functions, `PascalCase` for React components and TypeScript types, and `UPPER_SNAKE_CASE` only for stable constants or environment keys. Use `const` by default and `let` only for reassignment; do not use `var`. Generated contract names are exempt. See [DESIGN.md](../web/DESIGN.md#theming-contract) for CSS token names. The check-only script is `npm run format:check`. Use `npm run format` only when intentionally formatting the tree; otherwise target just the touched files with the local formatter. Use [primitive coverage](PRIMITIVE-COVERAGE.md) and the reviewed editable design to plan additions. Query the official registry against `web/components.json`; dry-run and inspect dependencies before updating. When transitive registry files conflict, generate in an isolated staging directory, add only absent approved files, merge intentional changes by hand, and review manifest/lockfile/audit. Never overwrite adapted primitives or replace the token theme. Reuse shared compositions. No unreviewed new primitives in the app.

### Shadcn-first UI development workflow (required)

1. Identify the actual user task, states and component family. Check the local primitive and official shadcn/ui docs/registry for the configured Radix/Nova base; use an existing primitive before creating a new one. Review the design / `PRIMITIVE-COVERAGE.md` gate before adding a family.
2. Adopt official source and preserve behavior (focus trap/restore, keyboard, roving focus, ARIA, controlled/uncontrolled lifecycle, dismissal, event semantics). Adapt the styling via central semantic theme tokens, contextual sizes, spacing, radii and slots; do not fork a framework behavior to imitate a screenshot.
3. Compose at `src/components/shared/` only for an approved cross-feature task (e.g. file-picker, adaptive challenge, time/date range, bulk table). Put business permission/state/API logic in the owning feature, not primitives. If the registry has no suitable behavior, document the gap and use the underlying supported primitive before a custom implementation; explain need and testing.
4. Generate candidate registry files in an isolated folder for review when existing tailored files conflict; only merge approved differences after a dry-run. Review dependencies and security, never mass-overwrite or install unrelated second UI systems.
5. Verify actual behavior in browser (keyboard, focus, responsive, touch geometry, error/empty/disabled), not just screenshot or build; use meaningful regression tests, record evidence in the change review, then request approval/commit as directed.

## API contract and same-origin development

With Laravel listening on its default local port, verify the API directly:

```sh
curl -i http://127.0.0.1:8000/api/v1/health
```

Expect `200`, `application/json`, a `no-store` Cache-Control directive, and exactly `{"status":"ok"}`. This tests liveness, not database readiness. Laravel's own `/up` is still available.

The optional deployment environment variable `PORTAL_URL_PREFIX` defaults to an empty string (the SPA is served at `/`). For a nested SPA such as `/portal`, set **the same value** in the Laravel runtime environment and Vite build environment. Use a canonical lowercase path without trailing slash, query, fragment, or reserved `/api`, `/sanctum`, and `/up` segments at the root. Vite publishes assets at that base and TanStack Router applies it to every SPA route. Production must serve the compiled SPA assets and history fallback at that prefix only; leave `/api/v1/*`, `/sanctum/csrf-cookie` and `/up` at the root. Keep `APP_URL` as the deployment **origin** (no path) and `SESSION_PATH=/` so cookies are available to both SPA and API. Rebuild the SPA and refresh Laravel config together when changing the prefix. Session responses and CSRF initialization carry an authoritative prefix header; the SPA rejects mismatches before authenticating.

Vite dev and preview proxy `/api` and `/sanctum/csrf-cookie` to `http://127.0.0.1:8000` by default. Set `API_PROXY_TARGET` in `web/.env.local` to a loopback HTTP(S) origin and restart Vite. Compose uses `http://api:8000`. Production needs equivalent same-origin routing.

From the repo root, regenerate and verify types after editing [the shared v1 contract](../contracts/openapi/v1.yaml):

```sh
npm --prefix web ci
npm --prefix web run api:generate
npm --prefix web run api:check
npm --prefix web test
(cd api && composer quality)
```

Orval runs as a development dependency in `web/`, using the same npm lockfile and installation as the SPA. It generates only response/model types in `web/src/services/api/generated/`; keep reusable transport and runtime decoders in their own modules. `api:check` reports generated drift without rewriting files. Do not edit generated types by hand.

### Navigation icon catalogue

Navigation icons come from the locked `lucide-react` package. New selections use `lucide:<canonical-name>`; the original unprefixed icons retain their established glyph mapping. Deprecated Lucide aliases are searchable but are not persisted as new keys. The server accepts only generated canonical keys or the original legacy keys.

After an intentional Lucide upgrade, run `npm run icons:sync` and `npm run icons:check` in `web/`. The dedicated tooling script `web/scripts/icons-sync.mjs` reads the locked package's canonical icon metadata from its dynamic import map and generates the PHP allowlist, web JSON manifest (including searchable aliases), and bounded lazy frontend imports (44 icons maximum per batch). Normal web tests verify all artifacts against the installed package. The metadata export is validated and fails closed if its shape changes; canonical keys removed or changed into aliases require an explicit compatibility transition before upgrade. Do not silently rename stored keys, hand-edit generated files, or import the full catalogue eagerly in runtime code.

## Local Compose

Run from the repository root with Docker Compose. `make dev` (also `make dev-up`) creates `docker/dev/.env` with random PostgreSQL and RustFS credentials and starts PostgreSQL, Laravel, Vite and Caddy. Open https://localhost. Set `DEV_HOST`, `DEV_BIND_IP` and `HTTPS_PORT` for the HTTPS origin. Loopback is the default. Use a resolvable hostname and a restricted interface for device tests. Use `DEV_TOOLS=true` to publish local database and optional tool ports on loopback only. Use `make dev-rebuild` after Dockerfile changes and `make dev-down` to stop without deleting volumes.

```sh
dev() { docker compose --env-file docker/dev/.env -f docker/dev/compose.yaml --profile database "$@"; }
dev logs -f
dev exec api sh /usr/local/bin/docker-dev.sh php artisan migrate:status
dev exec api sh /usr/local/bin/docker-dev.sh php artisan migrate
```

Keep existing credentials when upgrading. For an existing RustFS volume, explicitly set its previous access and secret keys in the dev file. The first API startup migrates a fresh PostgreSQL volume. If it fails, fix the reported error and retry `make dev`. After success, run migrations explicitly. PostgreSQL, the CA and package directories use named volumes. Mailpit and RustFS keep data under `.local/docker/`. Keep the application key in `.local/docker/keys/app.key` with your backups. Use a distinct project name and key per checkout.

Use `make dev PROFILES="mail storage queue scheduler"` for optional services. Set `MAIL_MAILER=smtp` for Mailpit. Find ports with `dev ps`. Use `FILESYSTEM_DISK=s3` and create the configured bucket before testing uploads. For external PostgreSQL use `DEV_DATABASE=external` and set the database endpoint and credentials. Run migrations explicitly on a dedicated development database. Development containers map host.docker.internal to the host gateway. Use the same options for shutdown. For multiple checkouts use separate project names, keys and ports.

### PWA and Web Push

Vite development intentionally skips Service Worker registration. Use `make dev DEV_PWA=true PROFILES=queue` to build and preview the production SPA behind the same HTTPS Caddy endpoint. Set the VAPID values and verify the effective push setting before testing. Check the worker's scope, subscribe an authenticated device and confirm delivery with the tab closed. Use a separate hostname for PWA tests to avoid stale workers intercepting HMR. Use `make dev-down DEV_PWA=true PROFILES=queue` before switching back.

### Local HTTPS

Caddy stores its local CA in a named volume. Export the public root only and inspect its fingerprint before trusting it.

```sh
dev cp caddy:/data/caddy/pki/authorities/local/root.crt .local/docker/root.crt
openssl x509 -in .local/docker/root.crt -noout -fingerprint -sha256
```

On macOS, import the root into the login keychain using Keychain Access and trust it for SSL. Remove that certificate from the keychain to revoke trust. On Debian or Ubuntu copy it to `/usr/local/share/ca-certificates/portal-dev.crt` and run `sudo update-ca-certificates`. Remove that file and repeat the command to revoke trust. For browsers with their own trust store, import and remove the root under certificate authorities. Keep the CA private key inside the volume.

### Host PHP and Node

Run `make dev-down` first. For a new checkout, initialize the database and key with `make dev` before switching modes. Start only the proxy and database.

```sh
API_UPSTREAM=host.docker.internal:8000 VITE_UPSTREAM=host.docker.internal:5173 \
  dev -f docker/dev/tools/compose.yaml up -d postgres caddy
```

Install the locked dependencies in each application. In `api/.env` set `DB_CONNECTION=pgsql`, `DB_HOST=127.0.0.1`, `DB_PORT=5432`, and the database name, username and password from the dev settings. Use the same app key as Docker, `APP_URL=https://localhost`, `SESSION_SECURE_COOKIE=true` and `SANCTUM_STATEFUL_DOMAINS=localhost`. Include the port in the origin and stateful domain for a custom HTTPS port. Run `php artisan serve --host=0.0.0.0 --port=8000` in api and `npm run dev -- --host 0.0.0.0 --port 5173 --strictPort` in web. Vite must be reachable from Docker through host.docker.internal. Restrict ports 8000 and 5173 to trusted interfaces with the host firewall. Stop both processes before switching back.

### Standalone Zot on Mac

Run a local OCI registry independently of the application. Use a dedicated volume and loopback port.

```sh
docker run -d --name portal-zot -p "127.0.0.1:${ZOT_PORT:?}:5000" \
  -v portal-zot:/var/lib/registry ghcr.io/project-zot/zot:v2.1.24-nonroot
curl -fsS "http://localhost:$ZOT_PORT/v2/"
```

Check that the selected Buildx builder can reach the registry. A container builder has its own loopback. For multi-platform builds use a builder with both platforms and a registry endpoint accessible to it. Keep insecure HTTP confined to isolated local testing. Use the production build script with IMAGE_BASE pointing to Zot. Install the package in a separate QA directory, pull by digest, upgrade, then restore the previous pair. Verify database records and stored files after each step.

### Moving from .docker

Before starting the new stack, stop writers and take a logical dump using the old running PostgreSQL container. Substitute the old project, user and database names. Keep the old directory until you verify the restore.

```sh
umask 077
mkdir -p .local/docker/keys
docker exec portal-dev-postgres pg_dump -U portal -Fc portal > .local/docker/old.dump
docker stop portal-dev-postgres
cp -n .docker/keys/app.key .local/docker/keys/app.key
```

Stop and remove the remaining old containers after checking their names. Copy optional Mailpit and RustFS data into the corresponding directories under `.local/docker/`. Transfer relevant settings from `docker/.env` to the new dev file. Start **only** PostgreSQL in a fresh volume using `dev up -d --wait postgres`. Restore into the empty database and mark initialization complete.

```sh
dev exec -T postgres pg_restore --exit-on-error -U portal -d portal < .local/docker/old.dump
dev exec postgres psql -U portal -d portal -c 'UPDATE portal_dev_initialization SET pending = false'
make dev
```

Check migration status and verify the restored data before applying pending migrations. For production see [Deployment](DEPLOYMENT.md).

## QA and troubleshooting

- Use the dev server URLs printed in the individual terminals. Check the failing layer first: Laravel routing/config for PHP responses; Vite build or browser network/console for SPA issues. A successful build does not prove browser navigation or accessibility.
- Test the affected feature at its real entry point. For auth and permissions, cover allowed, denied, and direct-request cases; for UI, include responsive layout, empty/loading/error states, and keyboard flow as applicable.
- Validate visual work in the actual target app. When the dev Docker stack is available, use it for Chrome visual QA per [DESIGN.md](../web/DESIGN.md). A Docker setup is not required to run the commands above, and this guide does not claim a Compose stack is already present.
- Open the development-only `/preview/components` gallery and select a category to exercise actual shared controls, including command navigation, date/time and ranges, checkbox bulk selection, file previews, table pagination and async-loading specimens. Do not treat fixture actions as server mutations. For current measurements and native file chooser limitation
- Use isolated synthetic test data. Document what was not run and why rather than equating a unit test with end-to-end verification.

- Apply the [portal performance standard](PERFORMANCE.md) to substantive UI/API changes. Compare production asset payloads and fixed representative route/traffic scenarios; do not claim authenticated performance from the scaffold or dev-only component gallery.

### Real application versus preview

Use the [route inventory](ARCHITECTURE.md#url-route-ownership-foundation) to test actual sessions, restricted access, account settings and workspace permissions. Check the authentication settings tabs independently and verify that `/settings/access-registration` redirects to the registration tab. Test `/health` independently of sign-in.

In development, exercise `/preview/components`, `/preview/components/registry?family=forms` and `/preview/pages?state=403&context=public`. Preview states are synthetic.

QA direct URLs, reload/back/forward, valid and invalid search parameters, native-width layout, actual component actions and real API result/error. Use only the app's own routes and the safe return from unmatched paths. On a built production SPA, `/preview/*` and old registry paths must display Page not found, not previews. `npm run build` includes a post-build artifact boundary test; route entry/chunk budgets see [PERFORMANCE.md](PERFORMANCE.md). Check the JSON health response independently of the preview HTML fallback. Verify production API connectivity through the reverse proxy.

### Trusted initial administrator role provisioning

Role names never confer authority. The permission catalogue is code-owned and
installation-mode-aware; installing the catalogue only registers definitions and
does not grant permissions to existing roles or users. For a fresh installation,
first follow the trusted deployment/operator procedure to establish the intended
verified active account and its exact existing single-member web role. The
starter does not provision an anonymous administrator, default credentials, or
grant console access through public registration.

After reviewing the exact role ID and account ID, an authorized operator may run
the interactive command from the API directory:

`php artisan app:roles:bootstrap-super-admin <role-id> <user-id>`

The command requires interactive confirmation, refuses a different protected
designation and unrelated or unsupported assignments, verifies the existing
single-member role/account relationship and current eligibility, and reconciles
only code-owned available application permissions. It records an installer
metadata audit event without attributing it to the target account. Existing
same-name roles are not automatically protected. Reconciliation is explicit;
rerun only for the same verified designation after reviewing a catalogue change.
Do not use this process to bypass protected or last-administrator safeguards.
For an existing installation, review a private consistent backup, exact current
grants, installed mode and migration state before any designation. Team roles and
Team Admin flags remain separate, and team-only workspace admission is not implied
by an application role or an active membership.

### Optional Reverb realtime foundation

Reverb sends only `portal.invalidate` with topic and version. Recheck verified session, exact topic permission and proof-complete App Console access before delivery. Presence uses its own audience. Process 32 sessions per batch, up to 512 per pass. Log exhaustion without private data and recover missed signals through authorized API refresh.

Load `pusher-js` after private channel discovery. Subscribe to one session channel and disconnect on identity, context or logout changes. Coalesce bursts, ignore stale revisions and reconnect with 1–30s backoff. Refresh on subscription, reconnection and every 30s for visible policy forms. Recheck discovery every 60s. Preserve dirty drafts and require conflict resolution or retry after failed refresh.

Team-only accounts cannot use the policy channel. The inbox refreshes on focus and every 30s while visible. Review new audiences separately.

For local opt-in, use the existing first-party database session driver, set
`PORTAL_REALTIME_ENABLED=true`, `BROADCAST_CONNECTION=reverb`, and provision a
unique app ID, public app key and random server-only app secret in the local
environment. Keep `APP_URL` equal to the exact browser origin (scheme, host,
port). Keep credentials on the server.
The discovery response exposes only the public application key, host, port,
scheme and optional path prefix. For local use, loopback hosts and the same
HTTP(S) scheme as `APP_URL` are permitted; the dedicated WS port may differ.
For a non-loopback installation, the reviewed public WS endpoint must use
HTTPS and the exact application host and port. Optional `REVERB_PUBLIC_HOST`,
`REVERB_PUBLIC_PORT`, `REVERB_PUBLIC_SCHEME` and `REVERB_PUBLIC_PATH` override
the backend publish endpoint only for browser discovery; configure the reverse
proxy separately. An unrelated host, invalid path, mismatched scheme or absent
public configuration fails closed to API refresh. Never expose the server-only
secret or app ID, and do not persist the opaque session channel in browser storage.
With the loopback host/port defaults, run separate long-lived processes:

```sh
cd api
php artisan reverb:start --host=127.0.0.1 --port=8080
php artisan queue:work database --queue=realtime --sleep=1 --tries=2 --timeout=5
```

Use a separate realtime queue after commit. Delivery failure leaves committed writes intact. Require session, CSRF, exact Origin and an opaque session-bound HMAC channel. Recheck API authorization on receipt. Keep debug output off with real traffic.

For production, use a same-origin TLS WebSocket proxy, loopback publish endpoint, supervised worker, resource limits and health monitoring. Horizontal scaling requires shared Redis and consistent session and queue storage. Use ordinary API refresh where supervision is unavailable.

### Operations telemetry and export development

Fresh installations start with local aggregate analytics disabled; upgrades preserve the prior effective policy. The authorized Settings > Operations toggle controls collection. For isolated synthetic fixtures, explicitly seed the desired analytics policy at installation/cutover or use the authorized settings API and exercise ordinary allowlisted API routes. Aggregates are hourly, p95 uses upper duration-bucket bounds, and adoption is an exact scoped 14-day cohort with suppression below five. No raw request or account identifiers are exposed. Health snapshots require the existing Laravel scheduler (e.g. a dedicated development `php artisan schedule:work` process in the isolated fixture) and queue worker. The queue heartbeat uses one outstanding database-queue probe; local-only TCP reachability cannot certify SMTP delivery or WebSocket authentication. Unknown/stale/non-local status remains unavailable.

Keep the Laravel scheduler operational for expiry of encrypted private exports (24h), aggregate retention (90d) and internal scoped cohort keys (14d). New operation history is visible within 90d Activity / 365d Audit projection windows; do not prune canonical historical event tables. Logs export uses the normal worker queue; restart long-lived workers in a coordinated deployment window after deployment. Review existing grants before assigning new permissions.

### Runtime settings and upgrades

Spatie Laravel Settings stores typed policies in the primary database with caching disabled. Application, authentication and operations have separate revisions. Use authorized settings actions with fresh proof, revision checks and audit. Keep deployment secrets, RP/origin, infrastructure limits and the installation profile in deployment configuration or source. See [runtime authority](PRODUCT.md#runtime-product-settings-authority).

- **Fresh install:** The initial application name comes from `APP_NAME`. Analytics starts disabled. Manage uploads, analytics and exports in Settings.
- **Upgrade:** Preserve the existing environment and effective policy. For legacy settings, omitted analytics meant OFF. Confirm existing passkey capability, RP, origin and secret before migration. Stop writers, back up the database and configuration together, verify the migration ledger and install locked dependencies. Run pending migrations once, check the installation profile and restart all processes on matching code.
- **Recovery:** Preserve legacy snapshots and audit history. Restore the matching backup before new writes or repair forward after writes. Check external migration checksums where applicable. Never replay applied migrations or restart older writers against the upgraded schema.

### Presence

`PORTAL_PRESENCE_ENABLED=true` is the default only when the reviewed Reverb endpoint is active. The store defaults to the existing local Laravel `file` cache so ordinary heartbeats do not write application database rows. File-cache expiry is logical: expired opaque entries are discarded on access; no expired record contributes to status. For automatic physical TTL eviction or multi-host workers, use `PORTAL_PRESENCE_STORE=redis` with a shared installation-isolated cache; do not use a per-request memory store. If the configured cache cannot be used, the API returns `unknown`. Presence is a UI hint, never access authority. Connected, admitted tabs send a same-origin CSRF-protected heartbeat every 30 seconds, with debounced focus/visibility changes (60 requests per account/minute); the server expires it after 90 seconds. Native session loading, credential and CSRF validation remain mandatory. An unchanged heartbeat neither writes session last_activity nor renews its cookie; genuine session security changes still persist. Presence viewer refresh and transport maintenance require a visible, focused document, while an already-connected idle tab may continue the non-touching heartbeat. Ordinary foreground API reads retain the existing session lifetime semantics. Any recent focused tab means online, other recent tabs idle, no admitted tab offline. Only opaque HMAC session/tab digests and bounded TTL are cached, not raw IDs, activity history or last sign-in. Existing session eligibility is rechecked; logout/revoked session stops contributing. Authorized viewers receive metadata-only private-channel invalidation for aggregate state edges, coalesced into one delayed notification per account per 3-second window (plus worker delivery time). Rapid trailing focus changes are reflected by the authoritative read after delivery. An API refresh every 30 seconds reconciles abrupt disconnect/expiry or missed broadcasts. Team presence is restricted to effective membership in the exact active team; historical records show unknown. No presence in CSV, audit actor details or telemetry payload.

### Live authorization changes

App role permission changes, assignments/removals, Team membership/role changes and Team archive/restore use the existing `users.access_revision`. After the successful transaction, an encrypted realtime job sends only `portal.invalidate` with `topic: authorization` and the current own revision to affected accounts' active session channels. A just-restricted account can receive this neutral hint on its previously authorized own channel; it receives no private data or new authority. No IDs, role names, membership details or grants are in the event.

The own revision is returned by the ordinary authenticated session boundary and compared with the delivered hint. A newer valid revision immediately hides retained private content and floating dialogs while fresh session and scope are reconciled; older responses cannot satisfy the required revision. A changed revision purges private query caches even if global capabilities happen to be unchanged. All API authorization and mutation CAS checks remain authoritative and independent of realtime. Focused session reconciliation every 30 seconds and normal focus/reconnect reads cover missed/bounded delivery; hidden/idle presence heartbeats do not renew auth inactivity. Direct session deletion continues to be enforced by the existing credential/session checks.

### Installable app and optional browser notifications

The production Vite build emits the manifest, build-owned neutral offline page, versioned public asset worker, and static Starter Kit install artwork (including a separate safe-area maskable SVG). The manifest ID, scope and start URL use the configured portal prefix. In Guide → Use Portal as an app, a native install button appears only when a supporting browser raises `beforeinstallprompt`; other browsers use their own platform instructions. The installed icon and label are build-owned branding, not a duplicate editable application setting. Runtime application identity remains the API-authoritative in-app brand. Development hot reload never registers the production worker.

Web Push defaults to OFF. Configure a server-owned VAPID pair and mail contact, enable `PORTAL_WEB_PUSH_ENABLED` and restart the application and default worker. Keep the private key in deployment secrets. Verify HTTPS provider connectivity and browser support.

Test with a synthetic provider. The account test endpoint allows one request per minute for the enrolled session.

Account Preferences allows one endpoint per session, up to five per account for 30 days. Sign-out removes the registration. Recheck consent, session and access before sending. Notifications contain no private account data.

Security alerts are independent of optional preferences. Completed log exports create an inbox notice. Browser delivery requires opt-in. Recheck eligibility and consent before delivery.

### Spreadsheet exports

CSV is the default. XLSX uses OpenSpout. Run `composer check-platform-reqs` to verify PHP and extensions. Renderer availability and export permissions are independent.

Use the requester’s timezone in filenames. Neutralize CSV formulas and use typed XLSX cells. Encrypt private results and enforce ownership and expiry. Each account may run one Operations export across both formats.
