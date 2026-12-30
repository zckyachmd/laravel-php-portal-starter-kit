# Development guide

Run the PHP and browser apps separately from this repository. Read manifests and lockfiles for supported versions. The initial local baseline uses PHP 8.6.1, Composer, Node 26.15.1, and npm 11.21.3. Use project-local tooling; do not replace package managers or refresh lockfiles as a setup shortcut.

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

News initializes ON if its reviewed runtime is ready; Chat initializes ON only with the independently supplied owner-only `PORTAL_CHAT_KEY_FILE` and verified runtime. If Chat is unavailable, the command reports failure for that add-on and leaves it OFF; News initialization is independent. Retry after provisioning the reviewed key, before introducing accounts. The command registers only exact supported permission definitions, never assigns role/account grants or unlocks push, email, channels or oversight. It is intentionally not part of ordinary upgrades, generic `composer setup`, migration replay or protected role bootstrap. It rejects populated/upgraded installations and changed policy versions, preserving existing choices; use the normal reviewed settings switch for an installed system.

### Optional management sample data

Only in a local/test database that you explicitly intend to populate, with an already reviewed single protected Super Admin account, run the dedicated seeder from `api/`. The environment value must exactly equal the configured database name/path (the example uses the default SQLite path):

```sh
PORTAL_MANAGEMENT_DEMO_DATABASE="$PWD/database/database.sqlite" php artisan db:seed --class=ManagementDemoSeeder
```

For a loopback PostgreSQL demo database, use its exact configured database name instead. The seeder refuses production, other database providers, remote PostgreSQL, unconfirmed targets, or missing protected management capabilities. It creates seven synthetic `@example.test` accounts (including unverified/deactivated variants), ordinary read-only roles (assigned/unassigned/archived), and, only in Teams mode, three isolated sample teams with six memberships. No extra protected role, no real messages, no invitation codes, no usable shared password. Existing sample credentials are randomly generated and not shown; the existing administrator can inspect the screens. This is not called by `DatabaseSeeder` or migration.

Repeat the same invocation to verify the exact unchanged sample fixture; it performs no application-data mutation. Changed or partial fixtures and reserved-name collisions are refused without overwriting records. To start over, use a separate fresh local fixture database and bootstrap its protected administrator independently. Never reset a database containing data you need.

### Optional invitation sample data

Enable invitations in Settings and explicitly confirm the intended local database. This independent fixture does not require or modify Management demo samples:

```sh
PORTAL_INVITATION_DEMO_DATABASE="$PWD/database/database.sqlite" php artisan db:seed --class=InvitationDemoSeeder
```

The independent v2 fixture creates four synthetic `invitation-demo-* @example.test` identities with undisclosed random password hashes, one ordinary marked **Invitation Demo Viewer** role (App entry and Modules view) assigned only to Nadia, and in Teams ON a dedicated marked **Invitation Demo Operations** team. Raka is admin only for that new team; Ayu and Nadia each receive the ordinary **Invitation Demo Participant** role (`team.members.view`); Dimas has no grants. No existing account, membership or role is modified. There is no extra protected/global administrator.

It includes pending, accepted, revoked and expired personal offers, a pending App offer to the **not yet registered** synthetic address `invitation-demo-new@example.test`, and (Teams ON only) active, exhausted, revoked and expired team join codes with synthetic history. Historical accepted/redemption rows reference the newly created ordinary demo grants. No email or raw code is emitted. Initial active digests are deliberately unclaimable until the authorized administrator chooses **Rotate** in the normal UI; use the resulting one-time receipt. Join-code eligibility is restricted to exact synthetic addresses, and its audit events are confined to the new demo team.

Not automatic: a single existing eligible protected administrator must have the exact fixture creation, assignment, invitation and join-code authorities. The seeder refuses production/remote/unconfirmed targets, reserved collisions and incomplete/progressed fixtures instead of recreating or overwriting them. An unchanged repeat performs no mutation. Use a separate fresh local database for a clean rerun; never reset a database containing data you need. Never populate production with synthetic fixtures.

In a separate terminal, from `api/`:

```sh
composer quality       # Pint check → Larastan/PHPStan → Laravel tests
composer format        # Apply the Laravel Pint preset when intentionally formatting
composer format:check  # Check without changing files
composer analyse       # Larastan/PHPStan level 5
php artisan test       # Run the Laravel test suite alone
```

The checked-in Pint preset is `laravel`. API formatting uses four spaces and LF, with YAML indented two spaces (Compose follows its existing four-space rule). Pint checks formatting; Larastan/PHPStan checks types and framework usage; Pest exercises behavior through Laravel, including the shared-contract feature tests. Static analysis covers `app/`, first-party bootstrap entry points, and `routes/` without a baseline or ignored errors. All three tools are installed as API development dependencies and run from `composer quality`.

The original Laravel welcome page and its Vite files stay available as optional scaffold. Do not run its npm scripts for normal API setup, testing, or deployment. The actual portal builds only from `web/`.

### Configuration ownership

- `api/config/app.php`: application branding and account-profile image upload capabilities (`app.branding.upload_enabled`, `app.profile.cover_upload_enabled`). The legacy switches `PORTAL_BRANDING_UPLOAD_ENABLED` and `PORTAL_PROFILE_COVER_UPLOAD_ENABLED` are migration inputs defaulting true; runtime product policy is stored in typed Settings, and the server also requires the relevant GD functions. The API returns effective `upload_available`; disabling uploads does not remove already stored images or disable profile templates.
- `api/config/auth.php`: bootstrap-only password expiry (`auth.password_lifecycle.expiry_days`, environment `PORTAL_PASSWORD_EXPIRY_DAYS`). Valid initial values are 1–36500 days; blank or invalid values disable initial expiry. Migration 000012 stores the initial policy, which migration34 transfers to the typed settings database. Existing installations use the persisted value; editing the environment does not silently change password expiry. Rebuild cached configuration as part of the normal deployment when changing runtime switches.
- Browser UI presentation: the existing `portal-appearance`, `portal-default-appearance`, `portal-account-appearance` and `portal-language` browser storage entries are presentation hints; they do not authorize anything. Keep theme bootstrap parity between `web/index.html` (synchronous prepaint) and `web/src/app/theme-provider.tsx`; `auth-language.tsx` resolves language against actual API policy. Account preferences and application defaults/locks remain API-authoritative. `use-access-list.ts` owns the shared search debounce; the icon picker owns its own display page size. Keep server upload/export limits, permissions and effective capabilities at the API boundary rather than introducing a second web environment flag. `web/.env.example` is transport/deployment configuration (`API_PROXY_TARGET`, `PORTAL_URL_PREFIX`), not a second policy store.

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
5. Verify actual behavior in browser (keyboard, focus, responsive, touch geometry, error/empty/disabled), not just screenshot or build; use meaningful regression tests, add evidence to Phase log, then request approval/commit as directed.

## API contract and same-origin development

With Laravel listening on its default local port, verify the API directly:

```sh
curl -i http://127.0.0.1:8000/api/v1/health
```

Expect `200`, `application/json`, a `no-store` Cache-Control directive, and exactly `{"status":"ok"}`. This tests liveness, not database readiness. Laravel's own `/up` is still available.

The optional deployment environment variable `PORTAL_URL_PREFIX` defaults to an empty string (the SPA is served at `/`). For a nested SPA such as `/portal`, set **the same value** in the Laravel runtime environment and Vite build environment. Use a canonical lowercase path without trailing slash, query, fragment, or reserved `/api`, `/sanctum`, and `/up` segments at the root. Vite publishes assets at that base and TanStack Router applies it to every SPA route. Production must serve the compiled SPA assets and history fallback at that prefix only; leave `/api/v1/*`, `/sanctum/csrf-cookie` and `/up` at the root. Keep `APP_URL` as the deployment **origin** (no path) and `SESSION_PATH=/` so cookies are available to both SPA and API. Rebuild the SPA and refresh Laravel config together when changing the prefix. Session responses and CSRF initialization carry an authoritative prefix header; the SPA rejects mismatches before authenticating.

The web calls the same-origin path `/api/v1/health`. Vite proxies `/api` to `http://127.0.0.1:8000` during development. If Laravel runs on another local port, set `API_PROXY_TARGET` to its loopback HTTP(S) origin in `web/.env.local` and restart Vite. For other deployments, route `/api` and the exact Sanctum CSRF initialization path `/sanctum/csrf-cookie` to Laravel at the serving origin; the Vite dev proxy is not a production reverse proxy. Phase 02 uses the same-origin cookie/session transport described in [Phase 02](PHASE-02-AUTHENTICATION.md).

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

## One-command local development (optional)

After installing the locked PHP and frontend dependencies, configuring a **local**
`api/.env`, explicitly creating the intended local database, and applying the
reviewed migrations, use the repository launcher from the repository root:

```sh
./scripts/dev --check --realtime --mailpit --scheduler  # preflight only; starts nothing
./scripts/dev --realtime --mailpit --scheduler  # API + SPA + both queue workers + scheduler + Reverb, reusable Mailpit
```

`./scripts/dev` starts only the Laravel API and Vite. Use `--queue` for the
normal database worker; `--realtime` adds the dedicated realtime queue and Reverb;
`--mailpit` reuses the independently managed catch-only
Docker container `mailpit` and starts the normal queue. Use `--scheduler` for one project-local Laravel scheduler plus normal queue; it refuses a duplicate scheduler for this exact source root and uses a local process lock against concurrent launches. Cleanup stops only its own child groups. This flag performs scheduled recovery, private export expiry, analytics retention and policy-controlled health sampling. Use the scheduler whenever analytics collection is enabled so retention and health sampling remain operational. Before Runtime Settings migration34, the legacy process flag `PORTAL_ANALYTICS_ENABLED=true` opts the local launcher into collection; after migration34, the DB policy in Settings > Operations is authoritative and the process flag is only a bootstrap/cutover input. No .env is rewritten. The launcher
checks the official cached `ghcr.io/axllent/mailpit:v1.33.1` image identity,
dedicated shared/local-test labels, exact loopback ports and reviewed catch-only
settings (`MP_MAX_MESSAGES=500`, no relay/forwarding, no custom arguments or
mounts). It requires a running shared instance; it never starts, stops, removes
or pulls Mailpit. Without the flag, the launcher uses the array mailer and does
not deliver email. Only test mail should be sent to this shared instance.

Create the shared service once, separately from any application launcher. The
command requires the already cached official image; it never pulls implicitly.
If the container name is already in use, inspect it rather than replacing it.

```sh
docker run -d --pull=never --name mailpit --restart unless-stopped \
  --label com.zckyachmd.local.shared=mailpit \
  --label com.zckyachmd.local.purpose=local-test-mail-only \
  -e MP_MAX_MESSAGES=500 \
  -p 127.0.0.1:1025:1025 -p 127.0.0.1:8025:8025 \
  ghcr.io/axllent/mailpit:v1.33.1
```

For other host-native local Laravel applications, configure their **local**
environment with the SMTP transport; do not change production settings:

```dotenv
MAIL_MAILER=smtp
MAIL_HOST=127.0.0.1
MAIL_PORT=1025
MAIL_SCHEME=smtp
MAIL_USERNAME=null
MAIL_PASSWORD=null
MAIL_FROM_ADDRESS=local-dev@example.invalid
```

A Docker-based local application may use `host.docker.internal` instead of
`127.0.0.1` only if its Docker host supports that address and the loopback-bound
SMTP service is actually reachable from the container. Verify reachability
locally before enabling SMTP. Do not publish Mailpit on a public or LAN
interface to make it reachable. There is no persistent mail volume or SMTP
relay; treat messages as temporary test data, not a backup.


Open `http://localhost:5173/` (or the configured SPA prefix) and Mailpit at
`http://127.0.0.1:8025/`. API listens on `127.0.0.1:8000`, Reverb on
`127.0.0.1:8080`, Mailpit SMTP on `127.0.0.1:1025`. All listeners and Docker
published ports bind loopback only. Use `PORTAL_DEV_BROWSER_HOST=127.0.0.1`
if you intend to use that exact browser origin instead of localhost; avoid
mixing origins. Optional port environment overrides:
`PORTAL_DEV_API_PORT`, `PORTAL_DEV_WEB_PORT`, `PORTAL_DEV_REVERB_PORT`. Shared
Mailpit uses fixed 1025 and 8025; a port conflict is
reported rather than choosing a new port or stopping another process.

The launcher reads Laravel configuration and the local migration ledger; it
never installs dependencies, changes `.env`, rotates APP_KEY, initializes a
database, executes migrations, refreshes schema, or modifies users/roles. It
requires local APP_ENV, uncached configuration, a configured existing SQLite
file or loopback database, valid session/queue tables and database session driver.
Review any pending migration manually. Environment overrides apply to this
launch only: APP_URL, Vite API proxy and exact deployment prefix agree, SMTP
is local or array-only, and optional Reverb uses random app ID/key/secret shared
by its launched child processes. Those ephemeral Reverb credentials are not
printed, written to `.env` or committed; a restart generates new dev credentials.
The SPA connects admitted sessions when the reviewed Reverb endpoint is active, independently of optional presence. Policy invalidation remains permission-scoped; own authorization revisions are neutral exact-session recheck hints. Other surfaces retain ordinary API refresh. Security-complete accounts without admission do not discover or authorize a realtime channel; they recheck their own session no more than every 30 seconds while visible and focused, and on normal focus/reconnect. Background session checks preserve credential invalidation but do not slide unchanged database session activity or its cookie.

The launcher starts no WFI or other project services, and will never stop
someone else's listener. Ctrl-C stops only the application processes launched by that command. Shared
Mailpit continues running independently and must not be used for production delivery.

If separate terminals are preferred, run the same ordinary local API and web
commands described above, after verifying local env and matching origin:

```sh
(cd api && php artisan serve --host=127.0.0.1 --port=8000 --no-reload)
(cd web && npm run dev -- --host 127.0.0.1 --port 5173 --strictPort)
(cd api && php artisan queue:work database --queue=default --sleep=1 --timeout=30)
```

For optional Reverb and Mailpit, prefer the coordinated launcher so the exact
loopback origin, safe local mailer, ephemeral credentials and dedicated queue
configuration are consistent. The production deployment guidance below is
separate; this launcher is not a production supervisor.

## QA and troubleshooting

- Use the dev server URLs printed in the individual terminals. Check the failing layer first: Laravel routing/config for PHP responses; Vite build or browser network/console for SPA issues. A successful build does not prove browser navigation or accessibility.
- Test the affected feature at its real entry point. For auth and permissions, cover allowed, denied, and direct-request cases; for UI, include responsive layout, empty/loading/error states, and keyboard flow as applicable.
- Validate visual work in the actual target app. When the dev Docker stack is available, use it for Chrome visual QA per [DESIGN.md](../web/DESIGN.md). A Docker setup is not required to run the commands above, and this guide does not claim a Compose stack is already present.
- Open the development-only `/preview/components` gallery and select a category to exercise actual shared controls, including command navigation, date/time and ranges, checkbox bulk selection, file previews, table pagination and async-loading specimens. Do not treat fixture actions as server mutations. For current measurements and native file chooser limitation, see [Phase 01](PHASE-01-FOUNDATION.md).
- Use isolated synthetic test data. Document what was not run and why rather than equating a unit test with end-to-end verification.

- Apply the [portal performance standard](PERFORMANCE.md) to substantive UI/API changes. Compare production asset payloads and fixed representative route/traffic scenarios; do not claim authenticated performance from the scaffold or dev-only component gallery.

### Real application versus preview

Start the existing Vite dev server and Laravel API separately. Phase 02 replaces the starter entry at `/` with the server-authoritative destination resolver. Representative actual application routes include `/login`, `/register`, `/forgot-password`, `/reset-password`, `/two-factor-challenge`, `/verify-email`, `/passkey-challenge`, `/required-password`, `/mfa-enrollment`, `/mfa-recovery`, `/access-required` and `/dashboard` (see the [auth phase log](PHASE-02-AUTHENTICATION.md)). App Console access management uses `/roles`, `/users`, `/modules`, `/teams` and the exact team detail route where permitted; `/access-request` is subject to the implemented admission rules. My Account and authorized application settings also have real routes. Authentication settings use `/settings/authentication?tab=mfa`, `?tab=registration`, or `?tab=recovery`; the old `/settings/access-registration` route is a redirect alias compatible with existing bookmarks. The single navigation destination uses either existing settings view permission, while each underlying API and tab retains its original authorization; navigation visibility never grants permissions. Apply the reviewed installation/navigation migrations before using the new UI on existing installations, and preserve the migration audit and exact grants. The server enforces capability and installation scope independently. See the [installation and admission ADR](ADR-installation-profile.md) for the unavailable Team-only and invitation slices. Public `/health` independently calls `GET /api/v1/health` and shows checking, available JSON or unavailable. Preview entry `/preview` is development-only; Components categories have bookmarkable `section` query values (all, forms, overlays, feedback, tables, shell). Registry lives within Components at `/preview/components/registry?family=forms` (other supported families: navigation, feedback, media, communication); legacy registry and preferences paths redirect only in dev. Shell and reduced-motion preferences are local preview state in the Shell & navigation category, never real user/tenant settings. Page previews under `/preview/pages?state=403&context=public` are local visual examples of error/recovery states; they do not set actual status codes, sessions or permissions.

QA direct URLs, reload/back/forward, valid and invalid search parameters, native-width layout, actual component actions and real API result/error. Use only the app's own routes and the safe return from unmatched paths. On a built production SPA, `/preview/*` and old registry paths must display Page not found, not previews. `npm run build` includes a post-build artifact boundary test; route entry/chunk budgets see [PERFORMANCE.md](PERFORMANCE.md). Vite's built preview deliberately has no dev API proxy, and its static HTML fallback is not proof of API health. Verify production API connectivity through the intended reverse proxy when infrastructure is implemented.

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

The API remains authoritative and usable without a WebSocket daemon. Optional
Reverb transports only `portal.invalidate` with `topic` and `version`. Policy
topics reach current authorized App Console viewers with exact topic view
permission; the separate presence topic follows the scoped audience below.
No policy values, identity IDs, presence states, emails, credentials or access
tokens are sent. Delivery rechecks current
account eligibility, topic permission and proof-complete App Console session
in stable session-ID pages/batches of 32, with a best-effort 512-session work
budget. Budget exhaustion is logged without private details; missed signals
are recovered by ordinary authorized API re-fetch, not a larger broadcast.

The SPA lazily loads the pinned official `pusher-js` client only after eligible
private channel discovery. No cloud Pusher service, telemetry or HTTP fallback
is enabled. It subscribes to one exact session channel, disconnects on known
identity/context/logout changes, ignores duplicate/older policy revisions,
coalesces bursts, uses bounded reconnect backoff (1–30s), refreshes authorized
policy data on subscription/reconnect and while visible every 30s for mounted
policy forms, and rechecks the descriptor every 60s to detect rotation/disablement.
Clean forms show fresh data; dirty drafts retain their edits and the existing
CAS conflict/reload behavior. Failed refresh leaves the draft inert with retry,
not a success or disconnected badge. Team-only and ungranted App accounts
cannot discover or authorize the policy channel.

This phase intentionally does not enroll own-account notifications or Team-only
sessions into the policy channel. The existing inbox remains on its 30s visible
poll and focus refresh. Later realtime candidates require separate, scoped
review: exact-recipient invitations/access-request state, exact current member
permission/navigation invalidation, session revocation/identity transition and
aggregate operations metrics. No general event bus, private records or cross-team
payloads are admitted by a policy channel.

For local opt-in, use the existing first-party database session driver, set
`PORTAL_REALTIME_ENABLED=true`, `BROADCAST_CONNECTION=reverb`, and provision a
unique app ID, public app key and random server-only app secret in the local
environment. Keep `APP_URL` equal to the exact browser origin (scheme, host,
port). Do not expose the app secret to the SPA or commit any credentials.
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

The existing normal queue worker remains separate. The dedicated database queue
dispatches after commit; rollback never enqueues. Disable realtime or stop its
daemon without preventing normal API operation. Delivery failure is bounded
and cannot roll back committed policy writes. Do not enable Reverb debug output
with real traffic. Channel authorization uses the existing session/CSRF stack,
same exact Origin, and one opaque HMAC session-bound private channel. Current
active, verified session and view permission are rechecked before delivery.
A session logout or permission loss prevents future eligible deliveries; an
already-in-flight generic notice cannot authorize data access. Always recheck
the ordinary API on receipt. Channel signatures are never data-access tokens.

For production, deploy behind a TLS WebSocket reverse proxy with matching
origin and loopback Reverb publish endpoint, dedicated supervised queue worker,
resource limits, restart/reload and health monitoring. Horizontally scaled
Reverb requires shared Redis and consistent session/queue storage; scale testing
and proxy configuration are deployment-specific and not certified here. Hostings
that cannot run supervised long-lived processes should leave this feature off
and use ordinary API refresh. No public Reverb service or third-party broker is
configured by default.

### Operations telemetry and export development

Fresh installations using the reviewed bootstrap enable local aggregate analytics by default; upgrades preserve the prior effective policy. The authorized Settings > Operations toggle controls collection after migration34. For isolated synthetic fixtures, explicitly seed the desired analytics policy at installation/cutover or use the authorized settings API and exercise ordinary allowlisted API routes. Aggregates are hourly, p95 uses upper duration-bucket bounds, and adoption is an exact scoped 14-day cohort with suppression below five. No raw request or account identifiers are exposed. Health snapshots require the existing Laravel scheduler (e.g. a dedicated development `php artisan schedule:work` process in the isolated fixture) and queue worker. The queue heartbeat uses one outstanding database-queue probe; local-only TCP reachability cannot certify SMTP delivery or WebSocket authentication. Unknown/stale/non-local status remains unavailable.

Keep the Laravel scheduler operational for expiry of encrypted private exports (24h), aggregate retention (90d) and internal scoped cohort keys (14d). New operation history is visible within 90d Activity / 365d Audit projection windows; do not prune canonical historical event tables. Logs export uses the normal worker queue; restart long-lived workers in a coordinated deployment window after the migration and code change. Verify prior navigation/catalogue history, exact account grants and existing event data before enabling new permissions; migration defines but does not assign the five new global permissions.

### Runtime settings installation and cutover

Runtime product settings use Spatie Laravel Settings in the primary database, with a strict typed repository and separate application/authentication/operations revision clocks. Settings cache is deliberately off; old `portal_application_settings_legacy` and `portal_authentication_settings_legacy` records remain prior-cutover snapshots, transactionally renamed only after verified migration and an inbound-FK preflight; old writer code fails closed and new runtime services never read/write the archives. Account preferences, MFA target rules, roles, membership, media and navigation are relational domain data. Do not edit settings rows or legacy tables directly.

For a new installation, `composer setup` creates `.env` from `.env.example` only if absent. The versioned new-install marker `PORTAL_INSTALLATION_BOOTSTRAP_VERSION=settings-v1` and `PORTAL_BOOTSTRAP_APPLICATION_NAME="Portal Starter Kit"` seed the new application name only on an untouched fresh installation; existing installations retain their name exactly. The reviewed bootstrap default `PORTAL_ANALYTICS_ENABLED=true` enables only local aggregate telemetry after migration; if this flag is omitted, migration34 defaults to ON only for the verified untouched new-install marker. An explicit false remains OFF. The administrator can turn collection off in Settings > Operations. A no-env installation must explicitly choose the installation bootstrap values before first migrate. For an existing installation, preserve the old **effective** `PORTAL_*` product policy inputs when migrating: omitted historical analytics meant off, explicit off remains off, and explicit on remains on. Never replace an existing `.env` with the new example. If legacy passkeys are enabled, first confirm `PORTAL_PASSKEYS_CAPABLE=true` with the unchanged trusted RP/origin/secret; migration refuses an unconfirmed capability transition. The deployment flag is not the runtime product switch. Existing account credentials and policy epochs must survive migration unchanged.

Migration33 is the prior passkey-purpose migration; verify its intent and preserved legacy factor semantics before settings cutover. Before migration34: stop writers (web, queue workers, scheduler), back up DB and deployment config coherently, install the locked dependency, and verify the exact previous navigation/permission ledger. Migrate once against the intended database, then restart all runtime processes on the same new code. The old settings snapshots are not a fallback and must not be used by an old concurrent writer. After migration, legacy policy env keys are installation/cutover inputs only; changing them does not override runtime DB policy. Application/Branding/Profile, Authentication/Admission and Operations mutations require their dedicated permission, fresh identity proof, shared-domain version and append-only audit. HTTP writers acquire the shared access mutation lock before user row and revision locks, serializing SQLite writes and PostgreSQL contention consistently. WS invalidation sends only authorized topic/revision after commit; stale/offline clients use API refresh and CAS. Public descriptor exposes safe branding and effective sign-in options only. Keep APP_URL/RP, infrastructure, queue, cache, mail/Reverb credentials, safety ceilings and Teams installation profile out of runtime settings. No secrets/config editor.

Migration34 is forward-recovery only: restore the coherent pre-cutover backup before accepting new writes, or repair forward with reviewed translation after new writes. Do not drop old snapshots, rewrite old audit, replay stale recovery/invitation epochs, or roll back by restarting old code against the new database. Settings operations permissions are defined but never granted by migration; explicitly reconcile only a separately approved protected admin. Authentication Security owns username edit/sign-in, fixed standard/alphanumeric/underscore/hyphen/custom separator presets and length 3–32, min <= max, plus password expiry and password criteria (minimum 12–64 chars, hard 72-byte maximum, optional uppercase/lowercase/digit/symbol). Existing hashes and usernames are grandfathered; email sign-in always supported, generated neutral usernames are reserved. Only new/reset/changed passwords use the current criteria. No arbitrary regex and no duplicate Profile username authority. Existing media remains readable when uploads are disabled; disabling passkeys is blocked if an active account relies on them without an eligible alternative.

Migration46 adds one nullable `application.support_phone` property to the existing Spatie settings group; no grants, route changes, or relational schema changes. Existing application settings, revisions, and audit are preserved. Migration34 has a one-key fresh-bootstrap amendment because it immediately hydrates the current typed ApplicationSettings class before later migrations can run. This preserves the exact strict runtime property validation rather than introducing a missing-property exception or a misleading fallback at boot. Already applied migration34 is not replayed by Laravel’s filename/batch ledger; migration46 alone adds the missing key on existing installations (and validates the complete group), while fresh installations initialize null during migration34 and migration46 performs no overwrite. Historical migration34 source content changed only for that added null field; original SHA-256 `45d1f23cb75549d6ec8157d7d8d877074555d9b7bb643e381a80101900f02123`, revised `3cd1bd8f4c90d92a89d578bc633a5006075e962140d57bf1f255dc468a857b1f`. Check external checksum-based migration controls if used; do not rerun or edit the existing migration ledger. Coordinate code/migration rollout with writers stopped because older code expects the previous exact typed group and newer code requires the new property. The optional public contact is normalized international phone only, independent from support email; an omitted PATCH phone preserves its existing value, explicitly null clears it. All mutations retain the existing authorization, proof, version and audit boundary.

**Presence (when Reverb is enabled):** `PORTAL_PRESENCE_ENABLED=true` is the default only when the reviewed Reverb endpoint is active. The store defaults to the existing local Laravel `file` cache so ordinary heartbeats do not write application database rows. File-cache expiry is logical: expired opaque entries are discarded on access; no expired record contributes to status. For automatic physical TTL eviction or multi-host workers, use `PORTAL_PRESENCE_STORE=redis` with a shared installation-isolated cache; do not use a per-request memory store. If the configured cache cannot be used, the API returns `unknown`. Presence is a UI hint, never access authority. Connected, admitted tabs send a same-origin CSRF-protected heartbeat every 30 seconds, with debounced focus/visibility changes (60 requests per account/minute); the server expires it after 90 seconds. Native session loading, credential and CSRF validation remain mandatory. An unchanged heartbeat neither writes session last_activity nor renews its cookie; genuine session security changes still persist. Presence viewer refresh and transport maintenance require a visible, focused document, while an already-connected idle tab may continue the non-touching heartbeat. Ordinary foreground API reads retain the existing session lifetime semantics. Any recent focused tab means online, other recent tabs idle, no admitted tab offline. Only opaque HMAC session/tab digests and bounded TTL are cached, not raw IDs, activity history or last sign-in. Existing session eligibility is rechecked; logout/revoked session stops contributing. Authorized viewers receive metadata-only private-channel invalidation for aggregate state edges, coalesced into one delayed notification per account per 3-second window (plus worker delivery time). Rapid trailing focus changes are reflected by the authoritative read after delivery. An API refresh every 30 seconds reconciles abrupt disconnect/expiry or missed broadcasts. Team presence is restricted to effective membership in the exact active team; historical records show unknown. No presence in CSV, audit actor details or telemetry payload.


### Live authorization changes

App role permission changes, assignments/removals, Team membership/role changes and Team archive/restore use the existing `users.access_revision`. After the successful transaction, an encrypted realtime job sends only `portal.invalidate` with `topic: authorization` and the current own revision to affected accounts' active session channels. A just-restricted account can receive this neutral hint on its previously authorized own channel; it receives no private data or new authority. No IDs, role names, membership details or grants are in the event.

The own revision is returned by the ordinary authenticated session boundary and compared with the delivered hint. A newer valid revision immediately hides retained private content and floating dialogs while fresh session and scope are reconciled; older responses cannot satisfy the required revision. A changed revision purges private query caches even if global capabilities happen to be unchanged. All API authorization and mutation CAS checks remain authoritative and independent of realtime. Focused session reconciliation every 30 seconds and normal focus/reconnect reads cover missed/bounded delivery; hidden/idle presence heartbeats do not renew auth inactivity. Direct session deletion continues to be enforced by the existing credential/session checks.


### Installable app and optional browser notifications

The production Vite build emits the manifest, build-owned neutral offline page, versioned public asset worker, and static Starter Kit install artwork (including a separate safe-area maskable SVG). The manifest ID, scope and start URL use the configured portal prefix. In Guide → Use Portal as an app, a native install button appears only when a supporting browser raises `beforeinstallprompt`; other browsers use their own platform instructions. The installed icon and label are build-owned branding, not a duplicate editable application setting. Runtime application identity remains the API-authoritative in-app brand. Development hot reload never registers the production worker.

Web Push is separate from Reverb and remains disabled by default. Deployment owners must install the locked Composer dependencies, run the additive subscription migration, provide a valid server-owned VAPID pair and `mailto:` contact, enable `PORTAL_WEB_PUSH_ENABLED`, and reload application/default queue worker configuration. Keep the private key in the deployment secret store; never put it in web code, Settings, logs or source. Only the public key is exposed to admitted accounts. Do not enable until the provider's verified outbound HTTPS policy, public DNS resolution and credential-pair validation are confirmed; the transport accepts recognized vendor-operated push endpoints, pins a globally routable IPv4 address to the TLS host, and disallows redirects/proxies. Browser/vendor endpoint formats not explicitly supported are rejected.

The own-account test API allows an enrolled browser session to request a test notification; its Account Preferences control is a separate UI rollout. The request is limited to one per minute per account, atomically creates an inbox test record and an encrypted database queue job for the exact current registration, and does not claim transport delivery. The database queue must share the application database for this test. No custom recipient, endpoint or message is accepted; expired or revoked registrations are ignored. Test with synthetic transport in CI, never a real recipient.

An explicit action in Account Preferences registers one browser endpoint per admitted database session (at most five per account, 30-day maximum). Account sign-out removes that exact registration; a missing/revoked/expired session, changed authorization revision, credential proof or authentication policy prevents future sends. A subsequent login requires opt-in again. A browser permission change can also be managed locally. Stale rows are removed on re-enrollment, delivery rejection and scheduled expiry. A neutral provider signal may already be in flight when a session ends; the notification never contains account data, and its click only focuses/opens the same Portal prefix. In-app inbox notices remain authoritative; only current unread, recent durable account notices trigger neutral after-commit encrypted-queue fanout. No claim of actual vendor delivery is made from subscription registration. Existing export/invitation state flows are not silently added as notifications. No credentials, endpoints, provider payloads or response bodies may be logged. No offline API caching, background mutations or automatic subscription renewal are introduced.

Verification baseline: mock Push delivery and synthetic browser subscription only in isolated fixtures; actual browser installability and service-worker control may be checked with production assets and a local secure context. Real iOS Home Screen and provider delivery validation remain separate owner-approved deployment checks. References: https://developer.mozilla.org/en-US/docs/Web/API/PushManager/subscribe ; https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers ; https://github.com/web-push-libs/web-push-php .

Notification delivery preferences are account-owned and use a CAS version. Security inbox notices and their existing browser delivery (explicit enrolled browser only) remain independent of optional category preferences; transactional security, verification, invitation and recovery emails are unaffected. The only optional category currently implemented is completed log exports: a generic in-app ready notice for the exact authorized requestor, with browser delivery **OFF by default**. No optional email adapter or unavailable feature category is advertised. A previously enabled export preference remains visible as unavailable solely to allow opt-out if export permission/capability or browser provider availability is lost. Source links carry the consent, actor access, and operations policy versions, so an old queued notification cannot revive through re-enrollment or off/on consent or authorization/policy version changes. Delivery uses a short-lived database-backed endpoint claim and fresh eligibility/consent/source checks; revocation after external provider hand-off cannot be atomic, and no network operation holds database locks. Migration 42 adds account preference and private export source link tables; no backfill, grant or provider enablement.

### Spreadsheet exports

CSV remains the default. XLSX uses the locked OpenSpout package (5.20.2, MIT); the locked version needs PHP 8.4–8.6 and DOM, filter, libxml, XMLReader and ZIP. The current PHP 8.6.1 host passes `composer check-platform-reqs`; any deployment must recheck its own extensions. This is an effective runtime floor for the locked export implementation, not a claim of PHP 8.3 compatibility. The server advertises renderer availability for admitted sessions, separately from each feature's existing export permission and policy.

Shared export filenames use the fixed module-feature prefix and captured effective user timezone (`YYYYMMDD-HHmmss±HHMM`); async downloads reuse the request filename and format. CSV keeps formula neutralization, and XLSX uses explicit inert text and typed numeric/date cells. The workbook header uses the Portal navigation accent with a high-contrast white foreground, freezes the header row, and exposes a filter over only exported columns/rows. Work files are owner-only temporary files, and async results are stored encrypted with unchanged ownership, authorization and expiry rules. Migration 45 adds format, filename and XLSX payload fields plus durable format metadata on export events without altering existing CSV bytes; do not activate before migration and dependency rollout are reviewed. One active Operations export per account applies across both formats.
