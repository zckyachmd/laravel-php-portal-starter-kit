# Operations

Operate an identified installation with its own private configuration, database, keys and storage. Keep backups recoverable and do not run a data-changing command on an unfamiliar database.

## First administrator

Set these values in the private environment file before the first start. Use an email address you control, a username that follows the configured policy and a unique initial password of at least 8 characters. Quote the password with single quotes to preserve literal dollar signs. Keep the file private and remove the password after installation.

```dotenv
PORTAL_BOOTSTRAP_NAME="Portal Administrator"
PORTAL_BOOTSTRAP_USERNAME=portal-admin
PORTAL_BOOTSTRAP_EMAIL=admin@example.org
PORTAL_BOOTSTRAP_PASSWORD=
```

The administrator identity belongs to Laravel `config/bootstrap.php` (`bootstrap.admin`); the installer reads the initial password directly from its process environment, never from cached configuration. This deliberate process-secret exception avoids exposing the password through `config:show` or persisting it through `config:cache`; for host PHP installations, run `php artisan config:clear` before first install so the private `.env` is loaded. See [Laravel configuration caching](https://laravel.com/php/docs/13.x/configuration#configuration-caching). `app:install` runs migrations, checks the product profile, registers deployment-ready add-on definitions, initializes each requested policy and creates the verified account with its own protected Super Admin role. The initial password follows the normal application password policy (default minimum 8; configured stricter length and complexity remain enforced). A fresh Super Admin is not forced to change that password at first sign-in; normal configured MFA, explicit password-change and expiry requirements still apply. Existing installations keep their configured password policy. The installer uses the existing application permission catalogue and records the designation in the role audit log. Set `PORTAL_BOOTSTRAP_CHAT_ENABLED` and `PORTAL_BOOTSTRAP_ANNOUNCEMENTS_ENABLED` to `true` or `false`; both default to `true` if omitted. These are fresh-install desired defaults only. Each ready add-on registers definitions even when configured OFF, without assigning any grants; registration preserves that initial choice on retries. An add-on whose prerequisites are unavailable remains disabled with a warning (Chat requires a valid deployment key). A fresh enabled and registered add-on grants its exact application permissions to the sole initial protected Super Admin through the audited protected-role mutation; no team membership or scoped role is implied. Disabled or unavailable add-ons assign no grants. Existing installs never change protection or grants automatically: use the exact reviewed `addons:review-protected-permissions` operator command when explicitly authorized. A fresh enabled Chat permits browser push at the application policy level; Chat and Announcements browser categories default ON only without a saved choice, while existing OFF values are preserved. A publisher must still request announcement notifications explicitly. Each recipient still explicitly enrolls an eligible browser device, and actual delivery requires configured Web Push. Existing installations preserve their persisted add-on policy and grants regardless of later bootstrap environment changes. Demo seeders are optional and separate.

Optional initial team (Teams workspace profile only): set `PORTAL_BOOTSTRAP_TEAM_NAME` (1–120 characters) and optionally `PORTAL_BOOTSTRAP_TEAM_DESCRIPTION` (up to 500 characters). Both default to blank, which creates no team or membership. If configured, the fresh installer creates exactly one active team, grants only the initial verified protected administrator its Team Admin membership flag, and records a `team.created` event with installer provenance. When Chat is enabled and available at fresh installation, it also creates a team-local Chat Access role containing only registered Chat permissions, assigns it to that same membership, and records the role and assignment changes with installer provenance. Disabled or unavailable Chat creates no such role or assignment. No unrelated roles or grants are added; later installation or deployment does not reconcile the initial membership. A description without a name, invalid values or nonblank values in the Teams-disabled installation profile fails before any schema is installed. Bootstrap team values are ignored after installation; restarts and deployments never overwrite or recreate a team.

PostgreSQL serializes installers with a transaction-scoped advisory lock. Failed installations roll back. Correct the reported problem and retry against the same database. On an existing supported canonical installation, bootstrap values are ignored. `--check` only verifies readiness. `--deploy` also applies pending migrations with application writers stopped. If the schema or migration lineage is unfamiliar, the installer refuses rather than resetting it. Review the database before proceeding. A fresh, untouched schema and required seeds may be resumed; an altered partial bootstrap is not automatically repaired. Normal provisioning uses the installer alone; do not run the advanced fresh-add-on initialization command first.

Catalog recovery is operator-only from the CLI; there is no Settings page or web API. `php artisan catalog:sync` synchronizes only missing code-owned core permission definitions in an already migrated installation; it does not grant permissions, replace existing keys or values, reset settings/navigation, create teams/accounts, or seed demo data. `php artisan catalog:sync --check` verifies the installed catalog, typed settings, navigation and protected administrator without making changes. Installation and explicit deployment synchronize the definitions, while worker/API startup checks readiness. A conflict or missing protected grant fails closed and requires reviewed repair; pending migrations still require the deployment procedure.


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


### Trusted initial administrator role provisioning

Role names never confer authority. The permission catalogue is code-owned and
installation-mode-aware; installing the catalogue only registers definitions and
does not grant permissions to existing roles or users. For a fresh installation, use [the first administrator installer](#first-administrator). For manual provisioning, establish the intended verified active account and its exact existing single-member web role first. The
starter does not provision an anonymous administrator, default credentials, or
grant console access through public registration.

After reviewing the exact role ID and account ID, an authorized operator may run
the interactive command from the API directory:

`php artisan roles:bootstrap-super-admin <role-id> <user-id>`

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

The local environment examples enable realtime by default. Use the existing first-party database session driver, keep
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
php artisan queue:work database --queue=default,realtime --sleep=1 --timeout=30
```

Realtime invalidations use the separate database queue `realtime` after commit; regular work uses `default`. Both Docker templates consume both queues using one worker and the same database connection. `PORTAL_WORKER_QUEUES` controls their order (default `default,realtime`); both names must remain present. Reversing the order prioritizes realtime but can delay regular work. For sustained contention, run separate supervised workers instead of changing application queue stores. Delivery failure leaves committed writes intact. Require session, CSRF, exact Origin and an opaque session-bound HMAC channel. Recheck API authorization on receipt. Keep debug output off with real traffic.

For production, use a same-origin TLS WebSocket proxy, loopback publish endpoint, supervised worker, resource limits and health monitoring. Horizontal scaling requires shared Redis and consistent session and queue storage. Use ordinary API refresh where supervision is unavailable.

### Optional Redis infrastructure

The normal stack uses database sessions, default cache and queues, and file
presence; it does not run Redis. To enable the shared development Redis
infrastructure, add `redis` to the existing `COMPOSE_PROFILES` list in
the private development environment. Keep `REDIS_HOST=redis`,
`REDIS_SCHEME=tcp`, port 6379 and four distinct logical database numbers.
Fresh environment generation creates a random Redis password. For an
existing environment, generate a new random hexadecimal value locally and
set `REDIS_PASSWORD` without regenerating other credentials. Set
`PORTAL_PRESENCE_STORE=redis` to activate its first consumer, then run
`make dev`. The authenticated Redis container has no host port, uses an
internal project network, and retains data in memory only. Its health check
requires the password and PONG. Verify an admitted user's presence, expiry,
and unavailable state in an isolated test setup. A restart may lose hints
without losing database data.

Use the native Laravel Redis connection or named cache store for new features:
`default` (database 0) is reserved, `redis` cache (1), `redis_ephemeral`
(2) for bounded nonauthoritative feature data, and `locks` (3) for Redis
cache locks. All share the same endpoint, credentials, and installation-specific
namespace derived from the application key. Feature keys must use a unique
purpose prefix and bounded TTL; use atomic native cache operations where
required. Do not store secrets, raw chat text, durable workflow state or
authorization decisions here. Do not flush shared cache databases. Future
rate-limit or Redis queue adoption requires separate outage and correctness
tests; moving the default cache, sessions and queues is not part of this
configuration. Reverb scaling remains off and needs separate transport QA.

To return to file presence, run `make dev-down`, remove the redis profile,
set `PORTAL_PRESENCE_STORE=file`, and run `make dev`.
The isolated deployment contract test is
`python3 docker/tests/test-presence-redis.py`.

### Operations telemetry and export development

Effective analytics collection follows the installed policy. Development templates enable supported features; an existing saved policy is not overwritten by example values. The authorized Settings > Operations toggle controls collection. For isolated synthetic fixtures, explicitly seed the desired analytics policy at installation/cutover or use the authorized settings API and exercise ordinary allowlisted API routes. Aggregates are hourly, p95 uses upper duration-bucket bounds, and adoption is an exact scoped 14-day cohort with suppression below five. No raw request or account identifiers are exposed. Health snapshots require the existing Laravel scheduler (e.g. a dedicated development `php artisan schedule:work` process in the isolated fixture) and queue worker. The six application-level services are API (current response), Database (primary SELECT 1), Queue (one outstanding database-queue heartbeat), Scheduler (successful native probe-event completion; manual probe invocation does not count), Mail and WebSocket (bounded TCP reachability only). Scheduler reports delayed after two minutes and stale after five; other cached checks expire after five minutes. Only the database queue driver supports the heartbeat probe; an overdue pending or reserved heartbeat remains outstanding. If its job has disappeared (including failure), the next probe after five minutes replaces it, and late completion of the previous probe cannot overwrite the new sample. A database outage may also prevent Analytics from responding or persisting a failed sample. Transport probes accept only loopback or exact deployment-managed Compose addresses: dev Mailpit at mailpit:1025 and dev/production Reverb at reverb:8080, resolved to a private bridge address before connecting. Standalone/external services are not actively probed. A reachable transport is not evidence of SMTP delivery, WebSocket authentication or end-to-end message delivery. No endpoints, credentials or raw errors are reported. Set `PORTAL_HEALTH_SCHEDULER_EXPECTED=false` only for an intentionally unscheduled deployment. Disabled, unverified and stale states are not healthy.

Keep the Laravel scheduler operational for expiry of encrypted private exports (24h), aggregate retention (90d) and internal scoped cohort keys (14d). New operation history is visible within 90d Activity / 365d Audit projection windows; do not prune canonical historical event tables. Logs export uses the normal worker queue; restart long-lived workers in a coordinated deployment window after deployment. Review existing grants before assigning new permissions.

### Runtime settings and upgrades

Spatie Laravel Settings stores typed policies in the primary database with caching disabled. Application, authentication and operations have separate revisions. Use authorized settings actions with fresh proof, revision checks and audit. Keep deployment secrets, RP/origin, infrastructure limits and the installation profile in deployment configuration or source. See [runtime authority](PRODUCT.md).

- **Fresh install:** The initial application name comes from `APP_NAME`. Analytics follows the selected bootstrap configuration. Manage uploads, analytics and exports in Settings.
- **Upgrade:** Preserve the existing environment and effective policy. For legacy settings, omitted analytics meant OFF. Confirm existing passkey capability, RP, origin and secret before migration. Stop writers, back up the database and configuration together, verify the migration ledger and install locked dependencies. Run pending migrations once, check the installation profile and restart all processes on matching code.
- **Recovery:** Preserve legacy snapshots and audit history. Restore the matching backup before new writes or repair forward after writes. Check external migration checksums where applicable. Never replay applied migrations or restart older writers against the upgraded schema.

### Presence

`PORTAL_PRESENCE_ENABLED=true` is the default only when the reviewed Reverb endpoint is active. The store defaults to the existing local Laravel `file` cache so ordinary heartbeats do not write application database rows. File-cache expiry is logical: expired opaque entries are discarded on access; no expired record contributes to status. For automatic physical TTL eviction or multi-host workers, use `PORTAL_PRESENCE_STORE=redis` with a shared installation-isolated cache; do not use a per-request memory store. If the configured cache cannot be used, the API returns `unknown`. Presence is a UI hint, never access authority. Connected, admitted tabs send a same-origin CSRF-protected heartbeat every 30 seconds, with debounced focus/visibility changes (60 requests per account/minute); the server expires it after 90 seconds. Native session loading, credential and CSRF validation remain mandatory. An unchanged heartbeat neither writes session last_activity nor renews its cookie; genuine session security changes still persist. Presence viewer refresh and transport maintenance require a visible, focused document, while an already-connected idle tab may continue the non-touching heartbeat. Ordinary foreground API reads retain the existing session lifetime semantics. Any recent focused tab means online, other recent tabs idle, no admitted tab offline. Only opaque HMAC session/tab digests and bounded TTL are cached, not raw IDs, activity history or last sign-in. Existing session eligibility is rechecked; logout/revoked session stops contributing. Authorized viewers receive metadata-only private-channel invalidation for aggregate state edges, coalesced into one delayed notification per account per 3-second window (plus worker delivery time). Rapid trailing focus changes are reflected by the authoritative read after delivery. An API refresh every 30 seconds reconciles abrupt disconnect/expiry or missed broadcasts. Team presence is restricted to effective membership in the exact active team; historical records show unknown. No presence in CSV, audit actor details or telemetry payload.

### Live authorization changes

App role permission changes, assignments/removals, Team membership/role changes and Team archive/restore use the existing `users.access_revision`. After the successful transaction, an encrypted realtime job sends only `portal.invalidate` with `topic: authorization` and the current own revision to affected accounts' active session channels. A just-restricted account can receive this neutral hint on its previously authorized own channel; it receives no private data or new authority. No IDs, role names, membership details or grants are in the event.

The own revision is returned by the ordinary authenticated session boundary and compared with the delivered hint. A newer valid revision immediately hides retained private content and floating dialogs while fresh session and scope are reconciled; older responses cannot satisfy the required revision. A changed revision purges private query caches even if global capabilities happen to be unchanged. All API authorization and mutation CAS checks remain authoritative and independent of realtime. Focused session reconciliation every 30 seconds and normal focus/reconnect reads cover missed/bounded delivery; hidden/idle presence heartbeats do not renew auth inactivity. Direct session deletion continues to be enforced by the existing credential/session checks.

### Installable app and optional browser notifications

The production Vite build emits the manifest, build-owned neutral offline page, versioned public asset worker, and static Starter Kit install artwork (including a separate safe-area maskable SVG). The manifest ID, scope and start URL use the configured portal prefix. In Guide → Use Portal as an app, a native install button appears only when a supporting browser raises `beforeinstallprompt`; other browsers use their own platform instructions. The installed icon and label are build-owned branding, not a duplicate editable application setting. Runtime application identity remains the API-authoritative in-app brand. Development hot reload never registers the production worker.

Environment examples default Web Push to ON. It is operational only with a valid server-owned VAPID pair, mailto: contact, database sessions, the default worker, supported browser and trusted HTTPS origin. Keep the private key in deployment secrets; do not rotate an existing VAPID pair to tidy the environment. Individual devices still require permission and opt-in. A role/access revision pauses browser delivery until the same signed-in browser revalidates its existing native subscription. The original consent expiry stays unchanged; a disabled device, expired subscription, revoked session, changed credentials, authentication policy or VAPID key still requires the ordinary explicit enrollment flow. No test notification or old queued optional alert is generated by revision repair. Verify provider connectivity and actual background delivery.

Test with a synthetic provider. The account test endpoint allows one request per minute for the enrolled session.

Account Preferences allows one endpoint per session, up to five per account for 30 days. Sign-out removes the registration. Recheck consent, session and access before sending. Notifications contain no private account data.

Security alerts are independent of optional preferences. Completed log exports create an inbox notice. Browser delivery requires opt-in. Recheck eligibility and consent before delivery.

### Spreadsheet exports

CSV is the default. XLSX uses OpenSpout. Run `composer check-platform-reqs` to verify PHP and extensions. Renderer availability and export permissions are independent.

Use the requester’s timezone in filenames. Neutralize CSV formulas and use typed XLSX cells. Encrypt private results and enforce ownership and expiry. Each account may run one Operations export across both formats.

### Email Delivery Monitor

Optional announcement email uses the same tracked native mail transport. SMTP configuration, reviewed module email policy, independent per-publication email opt-in, and eligible recipient consent are required; both policy and publication email default Off. The worker rechecks current access, consent and source generation before dispatch; it sends a generic alert linking to the authenticated announcement, not the private title/body. No retroactive sending, blind retry, or generic resend is supported. Browser and in-app delivery remain separate.

All six existing transactional email sources now use the same durable delivery intent, exact recipient-envelope guard and native Laravel acceptance event. The installed catalog defines mail-delivery permissions; definition alone is not a grant. To grant a selected set to the already-designated protected administrator, an authorized operator must explicitly review the existing role/account/revision and run `roles:review-protected-core-permissions --mail-delivery` with exact IDs and named permissions; never use wildcard or automatically grant recipient reveal/BCC/reissue. Review dependency closure and preserve unrelated grants. Do not execute against an active environment without explicit deployment approval.

Drain existing queued mail before deploying the tracker. Old serialized jobs without a durable intent are deliberately blocked, and pre-tracker email history is not invented. SMTP configuration capability is checked without probing the network; an unavailable but configured relay does not hide the monitor. Native SMTP acceptance is not inbox delivery or reading. Unknown outcomes are not automatically retried. Only currently authorized invitation reissue is supported from the monitor: it rotates the source generation with unchanged expiry, and writes an audit reason. Other security emails use their existing source recovery flows. BCC/reveal requires separate authorization and fresh proof; no bulk address export or recipient-behavior tracking.

For development, use a synthetic local transport; never send to real recipients during automated tests. Retention: 30 days for encrypted safe template previews and addresses, 90 days for operational metadata and access audit reasons; scheduler performs bounded cleanup. The preview is rendered from the code-owned Blade HTML/plain-text template and redacts all private links, not the actual MIME message. The browser embeds HTML in an inert sandbox without remote resources.


## Operator commands and scheduler

Run these from the identified API installation. Inspect current status before a write.

| Command | Purpose |
| --- | --- |
| `php artisan app:install` | Bootstrap an empty eligible canonical database, or verify an installed database. |
| `php artisan app:check` | Read-only complete readiness: product identity, profile, schema, migration ledger, catalog and protected administrator. |
| `php artisan app:install --deploy` | Apply supported pending migrations in a maintenance window. |
| `php artisan catalog:sync --check` | Verify catalog completeness and invariants. |
| `php artisan catalog:sync` | Insert missing code-owned definitions; no grant/setting reset. |
| `php artisan schedule:list` | Inspect registered scheduled tasks. |

Use `app:check` for the read-only readiness operation; `app:install` and `app:install --deploy` are installation/deployment operations. The internal development launcher mode `DEV_INSTALL_MODE=--check` selects `app:check` directly.

In a running writable local development installation, `make dev-catalog` synchronizes missing core definitions and checks readiness without a restart or extra container. Managed local startup already does this. Production API/worker/scheduler/Reverb startup only runs `app:check`; reviewed `app:install --deploy` synchronizes missing core definitions and validates the existing installation. No grants, activation or policy overwrites occur during catalog sync.

Protected-role and add-on permission repair are explicit reviewed operator actions, not routine startup steps. See [Add-ons](ADDONS.md).

Keep one normal scheduler running. The native maintenance commands are registered under `maintenance:`:

| Suffix | Schedule |
| --- | --- |
| `prune-recovery-code-rotations` | Every minute |
| `prune-operations-exports` | Hourly |
| `prune-operations-analytics` | Daily |
| `probe-operations-health` | Every minute |
| `prune-expired-browser-push` | Daily |
| `prune-chat-expired-content` | Every minute |
| `publish-scheduled-announcements` | Every minute |
| `recover-mail-delivery-intents` | Every minute, when mail ledger exists |
| `prune-mail-delivery-history` | Hourly, when mail ledger exists |

Use the scheduler normally; do not trigger concurrent manual maintenance merely to clear a backlog. Keep worker queues default and realtime consumed, observe pending age and failures, and investigate the original cause before authorized reissue. A readiness check does not prove external SMTP, device display, or browser connectivity.
