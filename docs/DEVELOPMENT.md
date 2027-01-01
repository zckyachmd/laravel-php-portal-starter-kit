# Development guide

Use locked dependencies and a private local environment. See [Operations](OPERATIONS.md) for installed-system procedures.

## Starter Kit source versus installed products

The Starter Kit repository tracks the reusable code and `api/product.example.json` only. For a fresh local Starter Kit development checkout, install Composer dependencies first and configure the local product profile before creating an environment file, database, key or storage:

```sh
cd api
composer install
php artisan product:configure
```

Choose the desired workspace mode and confirm. The generated local `api/product.json` is ignored by Git in the Starter Kit. Do not commit or push your local product UUID/identity, environment, keys or database to the upstream starter. Reusable code, canonical migrations, defaults, contract, tests and documentation belong upstream. Run synthetic Team Workspace and Single Workspace QA with independent disposable identities and databases; never switch a live installation's profile to test the other mode.

A product derivative is different: configure one fresh identity in its separate checkout before its first install, deliberately commit its own manifest there, then keep that identity on upstream merges and reviewed version updates. See [Deriving a product](DERIVING-A-PRODUCT.md) for the first-install and identity-preserving upgrade workflow.

## API

After configuring the product manifest:

```sh
cd api
composer setup
```

`composer setup` installs the locked PHP dependencies and creates `.env` only if it is missing. It does not generate keys, run migrations, or install/build JavaScript. For a new **local** environment, configure the database in `.env` and generate the app key only if `APP_KEY` is blank. For SQLite's default path, create `database/database.sqlite` if it does not exist. For a new empty database, configure the [first administrator](OPERATIONS.md#first-administrator) in `api/.env` and run `php artisan app:install --no-interaction`. For an existing database, use `php artisan app:check` to verify readiness. Do not reset existing databases or rotate existing keys as a setup shortcut.

```sh
composer dev
```

`composer dev` starts Laravel's loopback HTTP server; it does not call the Node-powered Laravel `artisan dev` runner or start a queue worker. If an API feature needs a worker, start `php artisan queue:work database --queue=default,realtime --sleep=1 --timeout=30` separately.

## Web

Use Node.js 24 (the release quality workflow uses 24.24.0) or a compatible runtime supported by the locked Vite version.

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

Web formatting is backed by the checked-in Prettier config: two spaces, single quotes, no semicolons, and trailing commas where supported. Use `camelCase` for variables/functions, `PascalCase` for React components and TypeScript types, and `UPPER_SNAKE_CASE` only for stable constants or environment keys. Use `const` by default and `let` only for reassignment; do not use `var`. Generated contract names are exempt. See [DESIGN.md](../web/DESIGN.md#theming-contract) for CSS token names. The check-only script is `npm run format:check`. Use `npm run format` only when intentionally formatting the tree; otherwise target just the touched files with the local formatter. Use [primitive coverage](WEB-STANDARDS.md) and the reviewed editable design to plan additions. Query the official registry against `web/components.json`; dry-run and inspect dependencies before updating. When transitive registry files conflict, generate in an isolated staging directory, add only absent approved files, merge intentional changes by hand, and review manifest/lockfile/audit. Never overwrite adapted primitives or replace the token theme. Reuse shared compositions. No unreviewed new primitives in the app.

### Shadcn-first UI development workflow (required)

1. Identify the actual user task, states and component family. Check the local primitive and official shadcn/ui docs/registry for the configured Radix/Nova base; use an existing primitive before creating a new one. Review the design / `WEB-STANDARDS.md` gate before adding a family.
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

From the repo root, regenerate and verify types after editing [the shared v1 contract](../api/contracts/openapi/v1.yaml):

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

On a fresh Starter Kit checkout, first run `cd api && composer install && php artisan product:configure --derive --teams-mode=team_workspace` (or `single_workspace`), confirm once, and return to the repository root. Do this before `.env`, keys, database or services exist. Run `make dev-env` from the repository root to create `docker/dev/.env` with unique random PostgreSQL, RustFS and local Reverb credentials.

For a genuinely empty local installation with Chat enabled, the approved `make dev` first startup automatically provisions an independent Chat key. The fresh template already points to the protected ring, so no manual key value, path edit or additional flag is needed. This path needs Python 3 on the host. The existing gated API verifies that its exact Compose-local PostgreSQL database is empty and no application key exists before the host atomically publishes an independent owner-only key. The runtime mount remains read-only. Existing valid keys are retained; a missing or invalid established key requires restoration, not replacement. External databases, check/deploy modes, and disabled Chat are ineligible; existing .env and data are never rewritten. Keep the protected ring backed up with the corresponding installation before real encryption use. This command never updates an existing configuration or rotates credentials.

Fill in the [first administrator](OPERATIONS.md#first-administrator) fields before running `make dev` (also `make dev-up`). Provision VAPID credentials before testing Web Push (see below).

`make dev` starts PostgreSQL and recreates the existing API container in a gated state with no HTTP listener, then executes the installer inside that same container. It installs Composer dependencies, creates the development key only for an empty local database, and verifies or installs the database. On success, a container-local readiness marker releases the API, which performs a fresh read-only readiness check before listening. Other runtime services then start. No additional installer container is created, and bootstrap credentials are passed only through the transient execution environment, not the container configuration.

Clear the initial password from the private environment file after installation. Routine same-container restarts only verify readiness; recreation requires the managed lifecycle command.

Open https://localhost. Set `DEV_HOST`, `DEV_BIND_IP` and `HTTPS_PORT` for the HTTPS origin. Loopback is the default. Use a resolvable hostname and a restricted interface for device tests.

Use `DEV_TOOLS=true` to publish only the PostgreSQL client port, Mailpit dashboard and RustFS console on loopback. SMTP, RustFS S3 API, Vite, Laravel HTTP and Reverb stay inside the Compose network; the Portal is accessed through its HTTPS Caddy port. The local-only dashboards use stable ports: Mailpit `http://127.0.0.1:18025` and RustFS Console `http://127.0.0.1:19001/rustfs/console/`; PostgreSQL uses the existing `DB_HOST_PORT` option. Use `make dev-rebuild` after Dockerfile changes and `make dev-down` to stop without deleting volumes.

```sh
dev() { docker compose --env-file docker/dev/.env -f docker/dev/compose.yaml --profile database "$@"; }
dev logs -f
dev exec api sh /usr/local/bin/docker-dev.sh php artisan app:check
```

Keep existing credentials when upgrading. For an existing RustFS volume, explicitly set its previous access and secret keys in the dev file. For pending migrations, confirm the maintenance window and run the explicit deployment mode from the repository root. It stops dependent services, recreates only the API service, installs inside it and resumes the same runtime only after successful checks.

```sh
make dev DEV_INSTALL_MODE=--deploy
```

If the API readiness check fails after a restart, the listener remains closed and the container stays unhealthy. The operator receives one diagnostic and the API retries only the read-only check; it never migrates or grants access automatically. Run `make dev` to reconcile an updated catalogue, or use the explicit deployment mode for approved migrations. Caddy returns a neutral, non-cacheable 503 for unavailable proxy upstreams. During a managed installation, Caddy is stopped so traffic cannot reach an incomplete application.

Concurrent lifecycle operations using the same environment file are rejected. If an operation was interrupted, check the previous process and containers before clearing its adjacent `.lifecycle.lock` directory.

PostgreSQL, the CA and package directories use named volumes. Mailpit and RustFS keep data under `.docker/dev/`. Keep the application key in `.docker/dev/keys/app.key` with your backups. Use a distinct project name and key per checkout.

The default local profile list starts Mailpit, storage, queue, scheduler and Reverb. For other local profiles, set `COMPOSE_PROFILES` in the private dev environment and provide matching application configuration. Mailpit uses `MAIL_MAILER=smtp` (SMTP 1025 inside the Compose network, dashboard only on loopback 18025). The transactional mail capability deliberately rejects log transport, including local host development; use Mailpit for delivery or the explicit array transport in the test environment. Verify each transactional workflow with synthetic addresses in Mailpit; a healthy container or TCP probe does not demonstrate message acceptance. Avoid external recipients and do not copy signed links, mail contents or credentials into screenshots or logs. The default project-local Mailpit and RustFS endpoints are `mailpit` and `rustfs`. Keep these dependencies within this Compose stack for ordinary development; unrelated standalone tools running on the host are not part of the stack.

Only if intentionally configuring an external SMTP service, omit `mail` and select its host and port (for a host-published endpoint, use `host.docker.internal`). Keep the project-local storage profile unless a dedicated external bucket and scoped credentials are explicitly provisioned. Find ports with `dev ps`. Use `FILESYSTEM_DISK=s3` and create the configured bucket before testing uploads.

For external PostgreSQL use `DEV_DATABASE=external` and set the database endpoint and credentials. External database startup defaults to a read-only readiness check and omits local PostgreSQL. With an approved dedicated external database and matching key, use `make dev DEV_DATABASE=external DEV_INSTALL_MODE=--deploy` for explicit deployment. If the database already has tables, restore the existing application key rather than generating a replacement. Development containers map host.docker.internal to the host gateway. Use the same options for shutdown.

For multiple checkouts use separate project names, keys and ports. To preserve a prior local installation while performing a fresh install, stop the old stack, archive its ignored `.docker/dev/` directory and keep its named volumes, then choose a distinct `PROJECT_NAME`. All dev bind mounts are project-relative under `.docker/dev/`.

An explicitly provisioned independent Chat key ring (manual operator procedure or the approved fresh-local startup above) lives at `.docker/dev/chat/keys.json` in an ignored owner-only directory, mounted read-only outside the application. Do not share application keys, database or object storage between installations. Trust the new Caddy development CA for the same origin before browser secure-context tests.

### Catalog changes during development

Managed local `make dev`, `make dev-up` and `make dev-rebuild` already synchronize missing core permission definitions inside the installer. An ordinary restart of an initialized writable local API also synchronizes once before checking readiness. Source changes while the API is running may be reconciled with `make dev-catalog`; this runs the existing `catalog:sync` command in the running API and verifies readiness. It does not create a new container or generate a missing environment file.

Explicit `DEV_INSTALL_MODE=--check` and external-database startup remain read-only. Workers, scheduler and Reverb only check readiness. Catalog sync inserts missing code-owned core definitions, never grants, revokes, deletes, overrides settings or activates an add-on. Add a derivative's core permission definitions to the source catalog; add-on registration, typed settings and navigation changes require their reviewed lifecycle. A conflict, unsupported identity or pending migration is a failure, not an invitation to repair data automatically.

### PWA and Web Push

Docker development defaults to `DEV_WEB_MODE=hmr`. The existing HTTPS Caddy origin proxies Vite HTTP and its HMR WebSocket, while Reverb keeps its separate `/app/*` route. Edit React/TypeScript/CSS source and let Vite refresh it without rebuilding or restarting the stack. The developer-only service worker delivers the same neutral Web Push messages at the same scope and script URL, but has no fetch handler, offline cache or install manifest. It never intercepts Vite modules or API traffic. Test desktop Web Push after provisioning VAPID and granting this device permission; use production-artifact preview for PWA install/offline and update-life-cycle certification (including standalone-only mobile browsers).

Switch modes without reinstalling the API or recreating PostgreSQL:

```sh
make dev-web DEV_WEB_MODE=hmr      # normal editing + Web Push
make dev-web DEV_WEB_MODE=preview  # actual production build and PWA certification
```

`DEV_WEB_MODE` replaces the former `DEV_PWA` option. Put the preferred mode in the private dev environment or override it on `make dev-web`. Mode switching recreates only the web service, preserves origin/path/worker registration and does not unregister or resubscribe devices; when an existing worker is waiting, save your drafts, keep one Portal tab open and confirm the normal reload prompt. A fresh checkout can use `make dev` as before. If source changes do not reach Vite on your Docker filesystem, set `DEV_WATCH_POLLING=true` in the private dev environment and switch/recreate web once; polling consumes more CPU, so it is off by default.

PHP HTTP requests load bind-mounted application source anew; editing controllers, services or route code normally requires only refreshing the browser. Long-lived workers or the realtime process retain their loaded classes. Restart only the running affected services after code changes, allowing current queue jobs to finish (not a schema migration or stack restart):

```sh
make dev-runtime DEV_RUNTIME_SERVICES="worker reverb"  # or scheduler when needed
```

A new Composer dependency/autoload mapping, environment or Dockerfile change, or schema/catalog change still uses the managed lifecycle (`make dev`, `make dev-rebuild`, or approved `make dev DEV_INSTALL_MODE=--deploy`). No source watcher automatically applies migrations, grants access or restarts the database.

The environment examples enable Portal features by default, including registration, recovery, invitations, passkeys, uploads, analytics, exports, realtime, presence and Web Push. This does not override existing database-backed settings, grant permissions, force MFA, bypass HTTPS or silently subscribe devices. Reverb and Web Push require valid runtime credentials, and the default local Compose profiles provide Mailpit, storage, worker, scheduler and Reverb. The automatically generated Reverb values are for local development only; preserve them across restarts. For an existing environment with missing Reverb credentials, provision the three values explicitly rather than regenerating the environment. The standalone PHP host mode still requires its own matching services and HTTPS origin.

For a new local checkout without VAPID keys, after the normal `make dev` startup has installed the locked PHP dependencies, generate a pair using the project's Web Push library. This does not start a second application or install separate tooling, and never prints the keys to the terminal:

```sh
(umask 077; set -C; dev exec -T api php -r 'require "vendor/autoload.php"; $keys = Minishlink\WebPush\VAPID::createVapidKeys(); printf("PORTAL_WEB_PUSH_PUBLIC_KEY=%s\nPORTAL_WEB_PUSH_PRIVATE_KEY=%s\n", $keys["publicKey"], $keys["privateKey"]);' > .docker/dev/vapid.env)
```

Copy the two values securely from this owner-only file into the empty corresponding fields in `docker/dev/.env`; set `PORTAL_WEB_PUSH_SUBJECT` to a valid `mailto:` or HTTPS operator contact, then delete the redundant temporary file and restart with `make dev`. Do not run the command for an existing VAPID pair or reuse local credentials in production; rotating VAPID invalidates existing subscriptions. Until the keys and contact are configured, Web Push is unavailable despite its enabled policy.

Passkeys require a trusted HTTPS origin, a browser that supports WebAuthn, `PORTAL_PASSKEYS_ENABLED=true` and `PORTAL_PASSKEYS_CAPABLE=true`. The relying party is the hostname of `APP_URL`; allowed origins use the exact URL including a non-default HTTPS port. Keep this hostname/origin and the application key stable, and preserve `PASSKEYS_USER_HANDLE_SECRET` explicitly before any key rotation.

### Local HTTPS

Caddy stores its local CA in a named volume. Export the public root only and inspect its fingerprint before trusting it.

```sh
dev cp caddy:/data/caddy/pki/authorities/local/root.crt .docker/dev/root.crt
openssl x509 -in .docker/dev/root.crt -noout -fingerprint -sha256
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

### Local data and upgrades

Keep the active development files under `.docker/dev/`. Earlier installations may have data directly under `.docker/`. Keep each installation's application key paired with its own database. For a checkout using the former `.local/docker/` layout, stop the stack and move that directory to `.docker/dev/` only when the destination is absent. Keep the named database, CA and Chat key volumes. Start with the same project name and verify migration status before using the portal.


## Code standards

- **API:** Follow Laravel conventions. Keep controllers focused on HTTP, validate substantial input with Form Requests and enforce authorization with policies. Use API Resources for reusable response mappings. Keep business rules out of routes.
- **Web:** Keep product logic in its feature. Separate transport, generated types, shared UI and registry primitives. Reuse shadcn behavior and follow the [design standard](../web/DESIGN.md).
- **Contracts:** Update OpenAPI and Laravel together. Regenerate web types from the contract. Keep Composer and npm dependencies separate.
- **Formatting:** Use Pint for PHP and Prettier for web files. Fix the cause of lint and type errors before submission.

### Naming and file placement

Use the same product vocabulary across API, web, Guide and documentation. Choose a name for the responsibility, not the implementation phase or ticket. A semantic contract is not a cosmetic naming target: keep framework/vendor conventions, registered routes, persisted keys and serialized class identities until their contract is explicitly reviewed.

| Surface | Convention and example |
| --- | --- |
| PHP and folders | PSR-4: PascalCase class/file and namespace segments match exactly, one primary class per file. Use Laravel's native responsibility roots and feature subfolders where useful; for example `Services/Announcements`. |
| Controllers | Singular resource or explicit use case + `Controller`; e.g. `InvitationController`, `UserController`. Aggregate/singleton names may reflect their actual purpose, such as `OperationsController` and `ApplicationSettingsController`. |
| Requests and resources | Use operation-specific `...Request` for HTTP validation and resource + `Resource` for reusable response transformation. Input values/DTOs are not Form Requests; distinguish them with names such as `ScheduleInput`. |
| Models | Singular entity name, e.g. `Announcement`, `TeamMembership`. Use native Eloquent casts, relations and scopes. |
| Actions | Verb + object, e.g. `UpdateRegistrationDefaultAccess`. One meaningful business operation; avoid adding pass-through action wrappers. |
| Queries | Result or read purpose + `Query`, e.g. `UserDirectoryQuery`. Explicitly named projections/read models or export adapters may retain their role name instead of a misleading suffix. |
| Services | Capability or integration name, e.g. `TeamMembershipService` or `InstallationCatalog`. Do not add a suffix or layer simply for uniformity. Enums, exceptions and deterministic values belong in their own responsibility folders. |
| Jobs and notifications | Jobs describe an asynchronous operation (`SendRealtimeInvalidation`); actual Laravel notifications describe the event. Their class names may be serialized; do not rename without a reviewed queue migration or drain. |
| Artisan | Custom keys are exactly `domain:verb[-object]`, lowercase kebab-case with one colon; e.g. `app:install`, `catalog:sync`, `maintenance:publish-scheduled-announcements`. Classes/files are verb-first PascalCase in `Console/Commands`. Framework and vendor commands keep their native keys. |
| Routes and contracts | Lowercase resource paths (normally plural), explicit semantic version in `/api/v1` and its route/controller namespaces. Feature route files use lowercase kebab-case; version labels are for API contracts, not new file revisions. The OpenAPI document and generated client remain synchronized with the actual wire contract. |
| Database | Laravel chronological migration filename with clear table/action, e.g. `2027_01_01_000001_create_users_table.php`; plural snake_case tables and snake_case columns. Preserve existing migration IDs, schema keys and native vendor conventions. Seeder classes use purpose + `Seeder`; required installation defaults are separate from opt-in demo data. |
| Web | Handwritten files/folders are lowercase kebab-case (`announcement-feed-page.tsx`); component/type names PascalCase, variables/functions/hooks camelCase. Use feature folders for owned screens, components, hooks and API code. Generated Orval filenames, framework entrypoints and standard config names follow their generator/framework, not manual renames. |

Do not introduce dated or numbered variants such as `foo-v2`, `temp`, or `final` into runtime source. Use Git history for revisions, not parallel copies. Before a rename, identify imports, route registration, scheduler and shell callers, Composer discovery, documentation, tests and serialized or persisted references. Keep the behavior unchanged, update every caller atomically, and verify build, discovery, routes and relevant workflow tests. A new contract, stored key or installation lineage requires a distinct reviewed change.

## Quality checks

| Area | Required checks |
| --- | --- |
| API | Run `composer quality` in `api/`. |
| Web | Run `npm run quality` and `npm run build` in `web/`. |
| API contract | [Regenerate types](DEVELOPMENT.md#api-contract-and-same-origin-development) and run both sets of checks. |
| UI | Follow the [design standard](../web/DESIGN.md) and [primitive review](WEB-STANDARDS.md). Verify real workflows at relevant screen sizes. |
| Shared features | Check [performance targets](PERFORMANCE.md) and update affected [Guide topics](WEB-STANDARDS.md#guide-content). |

Review the staged changes and run `git diff --cached --check`. Exclude secrets, local databases, caches and build output. Preserve unrelated work.

## When to write a test

- **Bug fixes:** reproduce the failure and verify the fix with a focused regression test.
- **API and data:** use Pest feature tests for validation, allowed and denied access, scope isolation and persistent effects.
- **Web:** test meaningful interactions, state transitions, response decoding and errors. Use a browser for critical end-to-end paths.
- **Visual or copy changes:** check layout, text fit, keyboard focus and responsive behavior in the browser.

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) with a scope. Write a short lowercase imperative summary without a trailing period.

```text
fix(api): reject cross-team role updates
feat(web): add workspace switching
docs(repo): document deployment prerequisites
```

Choose the type by intent (`feat`, `fix`, `refactor`, `test`, `docs`, `build`, `ci`, `perf` or `chore`). Use `repo` for changes across applications. Explain migration requirements in the body. Mark breaking changes with `!` and a `BREAKING CHANGE:` footer describing the required action.


## Troubleshooting

Check the actual application (not a development-only visual specimen), the reported HTTPS origin, service readiness and browser console. Confirm API response/authorization before changing UI. For PWA and push, distinguish HMR from production preview; never bypass TLS trust or enroll a device without consent. See [Operations](OPERATIONS.md).
