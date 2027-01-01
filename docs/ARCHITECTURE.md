# Architecture

## Container layout

The two Docker image definitions in `docker/images/` use separate development and production targets. Each environment owns one Compose file and its Caddy routing. Development has one optional overlay for loopback tool ports. The production release ships only runtime configuration, database initialization, operator scripts and immutable image references. PostgreSQL is isolated on its own bridge. The API, scheduler, worker and optional Reverb share an image and reach PostgreSQL over that network. Caddy only joins the application bridge. See [Development](DEVELOPMENT.md#local-compose) and [Deployment](DEPLOYMENT.md#production-docker).

## Application boundaries

| Boundary | Stack and responsibility |
| --- | --- |
| `api/` | Laravel application and Composer lockfile. Owns routes, data, security policies, and server behavior. No Laravel welcome UI is exposed; Laravel’s native `/up` remains separate from the versioned contract. |
| `web/` | Independent React + TypeScript client, Vite, TanStack Router, TanStack Query, and a local npm lockfile. The web entry point is a SPA; shadcn/ui is the shared primitive system. |
| Repository root | Shared development and design rules plus `api/contracts/openapi/v1.yaml`. No root JS workspace manager or shared runtime package is necessary for one SPA and one PHP API. |

Either application may be built and verified independently. API dependency installation and HTTP serving are PHP/Composer-only; Node/npm belongs to the Web SPA. Any retained Laravel-generated tooling is not a product UI or an API build step. Do not add cross-directory runtime imports, an implicit dependency on the other app's build output, Inertia, or server-side rendering.

## Product API standard

- Register new product endpoints under `/api/v1`. Public health remains stateless; browser auth and session-authorized endpoints use Laravel’s native cookie, session and CSRF middleware in an explicit `api.session` group. All versioned route declarations are registered through `routes/api.php`; health remains stateless while the auth and account route files are mounted under that group. Fortify retains the stateful `web` guard, not HTML routes. Keep UI routes out of the API router; framework CSRF initialization at `/sanctum/csrf-cookie` and native operational `/up` are infrastructure exceptions.
- Route ownership and orchestration live in Laravel. Validate input and enforce policies at the server boundary; serialize explicitly rather than returning arbitrary model attributes. Success, validation, authorization, and failure responses must be intentional and covered by tests.
- Keep users, roles, workspaces, and protected mutations server-authoritative. Client-side route guards and hidden buttons improve UX only. Recheck effective permissions on direct requests; do not share cached responses across users or team contexts.
- Treat [the shared OpenAPI 3.1 contract](../api/contracts/openapi/v1.yaml) as the integration source of truth. Implement the route in Laravel and regenerate web types with every contract change. Verify the server response against the same document; do not add a second contract or hand-maintained payload type.
- Define session strategy, CORS, and CSRF together before making authenticated calls. Prefer same-origin routing when practical; do not hardcode local hosts or credentials into source and never put secrets in Vite-exposed environment variables.
- Persist changes through reviewed migrations, using the appropriate constraints and transactions for business invariants. Keep fixtures synthetic and environment-scoped.

### Laravel-first code

- Start with Laravel’s own routing, dependency injection, Form Requests, policies/gates, Eloquent/query builder, migrations, API Resources, and built-in testing helpers when they fit. Apply the installed Boost guidance in [api/AGENTS.md](../api/AGENTS.md) and confirm the actual package version.
- Keep controllers focused on HTTP and nontrivial decisions independently testable. Extract an action/service if it encapsulates meaningful business behavior or has real reuse; avoid one-method wrappers that merely rename Eloquent or framework calls. A small endpoint can return a typed `JsonResponse` directly.
- Use explicit return types and describe non-obvious payload and collection shapes where the type system needs them. Follow existing conventions; do not normalize analyzer issues by adding a baseline, broad ignores, or misleading annotations.

#### API ownership and placement

Use the existing feature vocabulary under `api/app`. Obtain approval before adding a top-level folder or a new HTTP resource folder. Use the matching Artisan generator with `--no-interaction`.

| Responsibility | Owner |
| --- | --- |
| HTTP orchestration, status and headers | `Http/Controllers/Api/V1` by resource. Group substantial input validation and normalization in `Http/Requests/Api/V1/{Feature}`. Use `Http/Resources/Api/V1/{Feature}` for reusable response mappings. Keep cross-cutting boundaries and framework adapters in `Http/Middleware` and `Http/Responses`. |
| Business operation | `Actions/{Feature}` with a verb name and one main public `execute()` method. Keep existing invokable and Fortify contracts. |
| Scoped reads, filters, pagination, aggregates and projections | `Queries/{Feature}` with a result name ending in `Query`. Apply access scope before reading. Use Eloquent directly for simple lookups. Keep queries free of mutations, including hidden session changes. |
| Shared capabilities and integrations | `Services/{Feature}` named for the capability. Use Eloquent or the query builder for ordinary persistence. Require a concrete integration need for repositories such as `Services/Settings/PrimarySettingsRepository`. |
| Domain data | `Models` owns relationships, casts, local scopes and single-model invariants. Keep enums and value objects near the invariant they protect. Use typed array shapes for small payloads. Use `Support` for deterministic feature values and shared utilities. |
| Security | `Services/Auth/PortalSession` owns the portal session boundary. `Services/Auth` owns authentication lifecycle. `Services/Access` owns the permission catalog, shared decisions and invariants. Use policies for shared resource decisions, gates for model-free abilities and built-in validation before introducing reusable `Rules`. |
| Configuration | `Settings` owns typed data and group identities. `Services/Settings` owns runtime reads, policy, revisions and writes. Distinguish new managers with a Service suffix and alias conflicting legacy imports. `Installation` owns profiles, modes and schema contracts. `Services/Installation` owns reusable bootstrap operations. `Services/Modules` owns registration, navigation and add-on policy. Keep registration, readiness, activation and grants separate. |
| Feature contracts | Use `Enums/{Feature}`, `Exceptions/{Feature}` and `Support/{Feature}` for domain values and deterministic rules; use `Actions`, `Queries` and `Services` for runtime behavior. Retain specialized contracts only where the runtime lifecycle or stored format justifies it. |
| Framework entry points | `Console/Commands` owns CLI input, output and exit codes. Use command discovery. `Jobs` owns queue payloads, retry and timeout. `Notifications` owns message representation and channels. `Services/Mail` owns delivery and ledger. `Providers` owns bindings and conditional boot order. |

HTTP, CLI and jobs call actions or queries. Actions may use queries, services, models and adapters. Lower layers must avoid controller dependencies and callbacks into their calling operation. Call directly when a wrapper would only forward a call. Document framework, integration and compatibility exceptions.

Use promoted private readonly constructor dependencies for shared collaborators and method injection for individual endpoints or job handlers. Let Laravel resolve concrete classes and bind interfaces in providers. Keep request state out of singletons and queue payloads. Pass the actor, target and validated input explicitly. Pass the request when session proof requires it.

Review constructor side effects and dependency cycles before replacing lazy resolution. The owning feature must document the reason and revisit it when changing that integration. For example, `PortalSession` resolves prospective admission checks conditionally. Preserve guest and add-on OFF paths and the timing of configuration and database reads.

#### Transactions and runtime compatibility

Map authorization, validation, locks, rechecks, writes, audit, dispatch, commit and response before extraction. Form Requests run before controller bodies. Preserve failure precedence, strict types, extra-field rejection, error bags, headers and exact JSON shapes.

Give each mutation one transaction owner. Preserve connection, lock order, retries, rollback and version checks. Call locked operations inside the transaction with their required locks held. Recheck mutable authorization under lock. Preserve the timing and count of audit, notifications, realtime invalidation, session changes and after-commit work.

For example, account session revocation belongs in `Actions/Account`. The session boundary locks the user, refreshes the actor and checks state and credential proof. Security operations acquire their access lock first. Session state evaluation can invalidate stale proof. Keep the device list in the controller while its projection serves one endpoint.

The owning feature must preserve supported migration semantics and the code references required by installed releases. Keep serialized job and notification identities, constructor data, enum values, morph types, activity subjects, settings groups, permission and module keys, cache keys, events, topics and stored class names stable. Check route actions, middleware aliases, Fortify, discovery, scheduler, configuration and caches. Keep the existing contract owner when moving internals. Require a separate compatibility plan for data or queue format changes.

Characterize each operation through its entry point before moving it. Compare routes, response contracts, query counts, timing and side effects. Verify fresh installation and upgrade where relevant, old payloads with new workers and PostgreSQL contention with independent connections. Record exceptions and their owners in the review.

## Installation profile and admission

Choose the product before its first installation using the committed [starter template](../api/product.example.json). The fresh starter has no configured `product.json`; its example selects `team_workspace`. To derive a new app: clone the starter into a fresh source checkout, run `composer install` from `api/` (not `composer setup`, which creates `.env`), then `php artisan product:configure` to choose the workspace mode and explicitly confirm (or use the explicit `--derive --teams-mode=team_workspace` flags). The command generates a stable product UUID v4 (or supply a canonical v4/v7 via `--product-id`) once, only from the shipped starter template. Keep the generated `product.json` with this product source (commit explicitly in a derivative) before creating `.env`, local database/key/storage artifacts or starting services. Derivation is offline and performs no database calls; local artifacts, cached config, missing source Git metadata and an already-derived identity are rejected. It cannot prove a remote database is empty; later installation validates database attestation and refuses wrong product/profile. Do not run derivation concurrently with environment setup or installation. A missing/invalid manifest must be restored from reviewed source. Environment and runtime settings cannot alter product identity. The immutable `installation_identity` row binds the intended product UUID, mode and normalized fingerprint; schema contract evolves only through reviewed native release migrations. Restore the matching product/keys or install a new empty database, not automatic re-attestation. Check complete installation readiness, including identity, schema, migration ledger, catalog and protected administrator, with `php artisan app:check`. A mismatch blocks versioned application routes while public liveness remains available when the app can boot.

- **SingleWorkspace** has no Team tables. **TeamWorkspace** stores UUIDv7 teams, memberships, roles and assignments. Composite foreign keys enforce same-team assignments. Role names are unique per team. Membership activity, Team Admin status and role grants are independent.
- After credential, verification, password and MFA checks, `RequirePortalAccess` requires explicit App Console entry. The `team_workspace` state checks the current account, active team, membership and roles on each request. A URL selects context only. Own-account operations use a separate verified-account boundary.
- Preserve the last eligible Team Admin under the access mutation lock. Recheck issuer context, role definition revision and invitation epoch at acceptance and before delivery. A role edit, archive or restoration invalidates old offers. Rotation creates a new generation. An ambiguous SMTP attempt requires explicit rotation.
- Test both modes, direct URL denial, cross-team isolation, revocation, scoped cache invalidation and concurrent grants. See [onboarding](PRODUCT.md#onboarding-and-access-requests) for eligibility and [registration defaults](PRODUCT.md#default-registration-access) for automated grants.

Product selection and verification use `Support/Installation/ProductProfile` and `Services/Installation/InstallationProfile`; the mode and realtime policy topic are backed enums under `app/Enums`. The two affected encrypted realtime jobs store validated scalar enum values, not serialized enum class names. Before a hardcut from the old enum payloads, quiesce producers and drain ready, delayed and reserved jobs with matching old workers; resolve or explicitly quarantine incompatible failed payloads before reopening traffic. Do not retry or discard the failed queue wholesale. `app/Settings` follows Spatie typed-settings discovery; `app/Notifications` holds Laravel notification classes. The session boundary belongs to `Services/Auth/PortalSession`; Chat domain values and errors use native responsibility folders. Avoid aliases or namespace churn that breaks persisted class references.

## Browser sessions

- Use Laravel Fortify's headless controllers and existing authentication actions for password sign-in, TOTP challenge/recovery, enrollment and email verification, with Laravel Sanctum's browser session/CSRF facilities. [Fortify 13.x](https://laravel.com/docs/13.x/fortify), [Sanctum 13.x SPA authentication](https://laravel.com/docs/13.x/sanctum), [Laravel 13.x CSRF](https://laravel.com/docs/13.x/csrf). No invented WebAuthn, JWT, personal access token or browser credential storage.
- Use the native framework cookie bootstrap `GET /sanctum/csrf-cookie` then same-origin `fetch` with `credentials:'same-origin'`, JSON Accept and current URL-decoded XSRF-TOKEN cookie in X-XSRF-TOKEN for every mutation. The encrypted session cookie is HttpOnly, host-scoped, SameSite=Lax; require Secure/HTTPS in production. The default name is portal_session and deployment can explicitly configure the name. Never read/expose the session ID, store auth in localStorage/sessionStorage or accept a client-granted permission. See [proxy configuration](DEVELOPMENT.md#api-contract-and-same-origin-development).
- The liveness endpoint remains public/stateless and never starts a session or accesses the database. Auth paths are versioned `/api/v1/auth/...` with explicit native cookie/session and CSRF protection. Expose only explicitly supported Fortify routes. Server must validate access independently of frontend URL guard.
- Successful auth rotates the Laravel session, logout invalidates it and regenerates CSRF authority; guest MFA challenge can be cancelled without granting login. Invalid credentials use nondisclosing validation failure; throttle credential attempts, factors and recovery requests. Verification mail request status is not delivery proof; signed links are matched to the actual current user and expire. Browser redirects go only to fixed safe app paths; no user-provided redirect destinations.
- Always re-read `GET /api/v1/auth/session` after credential operations, route changes requiring identity, reload, invalidation, or permission changes. API decides the state and returns only explicitly serialized identity fields where applicable. Guest/pending challenge have no identity, restricted sessions have zero effective product capabilities. Client must not hold privileged stale content while session is unavailable or loading. Use TanStack Query for server state, local component state for credentials and recovery-code display only; cancel/remove identity-scoped caches on logout, access/identity change. Never retry an expired/CSRF-failed mutation automatically; reconcile current session first. Display safe, localized error copy rather than raw diagnostics. Never log plaintext passwords, TOTP secrets, recovery codes, session IDs, cookies, raw identity payloads or signed verification links.

## Web structure

| Path (relative to `web/`) | Owns |
| --- | --- |
| `src/main.tsx` | SPA mount and global stylesheet import. |
| `src/app/providers.tsx`, `src/app/router.tsx` | App-wide provider setup and route wiring. Routes compose feature screens rather than implementing feature data access. |
| `src/features/<feature>/` | Feature API calls/decoders, view composition, and feature-specific state. Use `api/`, `components/`, and `hooks/` only when they have content. Keep API-query bindings alongside the endpoint when small, as in the health slice. |
| `src/services/api/` | Shared same-origin transport; no feature-specific response mapping. `generated/` contains Orval-generated types from the shared OpenAPI file. |
| `src/components/ui/` | Canonical shadcn Radix/Nova primitives with portal tokens and accessibility. Never import feature logic here. See the [registry coverage plan](WEB-STANDARDS.md); adding primitives requires reviewed design and non-destructive registry merge. |
| `src/components/shared/` | Cross-feature compositions built from UI primitives. Introduce reusable product composition when multiple consumers need the same behavior, or when an approved shared foundation deliberately supplies a standard interaction. Keep fixtures out of shared components. |
| `src/lib/` | Generic utilities, such as `cn`; no product workflows. |
| `tests/`, `orval.config.mjs` | Web tests and OpenAPI type generation, using the web npm lockfile. |

Features can import shared components and infrastructure, not another feature's internals. Cross-feature consumers use the feature's public entry point, such as `src/features/health/index.ts`. Shared components and infrastructure must not import app or feature modules. Let the router or a small public feature entry point compose features. Do not pre-create empty folders or a barrel for every directory.

`src/styles/index.css` is the global CSS entry; `src/styles/theme.css` owns brand and mode values. Keep theme overrides as specified in [DESIGN.md](../web/DESIGN.md#theming-contract). Scoped shell, motion and date-picker styles own behavior-specific geometry; all semantic tokens stay centralized. Design approval drives product UI, not backend contracts or permissions. `src/features/preview/pages/` is a development-only gallery of synthetic data to verify shared behavior; `src/features/auth/` owns the real identity/restricted-state resolver, sign-in, verification and factor workflows. `src/features/access/` owns the effective entry capability query and denied/access-required page; `src/features/dashboard/` owns the real protected console entry; `src/features/health/` owns independent public liveness and its bounded layout. The app route boundary owns unmatched-document UI (`src/app/not-found-page.tsx`). Real features never live in a starter umbrella. Shared cross-feature use is via public feature entry points. Preview is not a real module, authorization policy, or production fixture; production output must not contain its routes, navigation, or executable gallery.

### Web state ownership

Choose the smallest owner that matches how the state is used. Do not mirror the same value into another store.

| State | Owner |
| --- | --- |
| API data and mutations | TanStack Query. Invalidate or update the relevant query after mutation. For future authenticated flows, include account/workspace in keys where applicable and cancel/remove private queries when identity changes. The Auth Session query is the source of identity and restricted/full-access state; remove other private queries and revalidate identity on logout, expiration, or scope/permission changes. |
| Bookmarkable UI state | TanStack Router search params for shareable tabs, filters, sort, and pagination. Validate/default them at the route boundary. Never put secrets or private form inputs in the URL. |
| Transient UI and drafts | React local state or `useReducer` in the closest feature/component that needs it. |
| Shared client-only UI configuration | Existing app providers/React Context when values truly cross unrelated component trees, such as the active theme. Do not use Context to duplicate the server cache. |

Do not add Zustand or Redux by default. Revisit only when a demonstrated shared client-only need spans multiple features and the existing owners cannot express it cleanly.

## Operational settings, backup and media

Runtime settings use typed database groups. See [settings and upgrades](OPERATIONS.md#runtime-settings-and-upgrades). Backup and media targets remain API-owned.

- **Backups:** Laravel Scheduler invokes approved backup plans with a single-server/distributed lock and no overlap; Spatie Backup performs dumps/archives, cleanup and health monitoring. A dedicated queue/job or isolated scheduled process records plan/scope, request/operation IDs, timestamp, manifest, checksum, storage destination, status and retention; private async notifications report real completion/failure. The Docker worker/scheduler image must include `pg_dump`, `pg_restore` (or `psql` for plain SQL), ZIP and adequate temporary storage, with PostgreSQL client compatibility. Database dumps alone do not include RustFS objects: use application-owned object snapshot/copy/manifest with a consistent DB/object boundary and encrypted off-host retention. Do not expose unrestricted shell/SQL execution from the UI. Full/partial recovery is a separate verified application procedure, not a capability assumed from installing Spatie Backup. Validate checksum/version/scope/dependencies in an isolated recovery environment; pre-restore snapshot, maintenance/lock, fresh authorization, plan/dry run, explicit confirmation, idempotent rollback/recovery and audited outcome before enabling any live execution. Set and measure RPO/RTO from recovery drills.
- **Media:** use free Spatie Media Library to associate authorized assets with Eloquent entities/collections and generate thumbnails/conversions, backed by Laravel private S3-compatible disks. Optional agnostic gallery owns a domain-neutral asset record and explicit allowed usages/references; choose single-owner or reusable asset relation explicitly rather than duplicating media rows/files by default. Derive scope server-side; validate MIME/content/size/count, safe filenames, sanitize SVG or re-render and block active content; queue bounded conversions, strip unnecessary sensitive metadata, authorize originals/thumbnails/downloads separately and issue short-lived URLs after access check. Exclude security evidence/private exports and backups. Delete only after checking references and grants under transaction, and reconcile failed object deletion; no arbitrary path or public URL input. Shared React gallery/asset picker uses generated contracts and shadcn controls, not commercial Media Library Pro as a required dependency.

### URL route ownership (foundation)

The application and preview use distinct route groups in `web/src/app/router.tsx`. TanStack Router is the authority for path, validated category/state query, reload, history and fallback. No local page-name state drives navigation. See the [router](../web/src/app/router.tsx) for all paths.

| Boundary | Canonical URL | Meaning |
| --- | --- | --- |
| Application, all builds | `/` | Resolves real server session state and replaces to its authorized next destination. |
| Application, all builds | `/login`, `/two-factor-challenge`, `/verify-email`, `/mfa-enrollment`, `/mfa-recovery` | Actual password, challenge, verification or enrollment/recovery step; server state determines allowed path. |
| Application, all builds | `/access-required`, `/dashboard` | Actual denied/no-entry state or protected console entry and API capability check; neither contains fabricated admin modules. |
| Application, all builds | `/health` | Real versioned API liveness sample, refresh, exact decoded response, unavailable/checking/available states. Not database readiness or authorization. |
| Application | `/roles`, `/users`, `/modules`, `/teams`, `/settings/authentication` | Scoped administration. |
| Application | `/workspace`, `/workspace/{teamId}` | Team selection and scoped entry. |
| Application | `/news`, `/chat` | Optional modules subject to [activation and access](ADDONS.md). |
| Dev-only | `/preview` | Synthetic overview and shared preview shell. |
| Dev-only | `/preview/components?section=all\|forms\|overlays\|feedback\|tables\|shell` | Components quick categories; all interactive specimens retained. Shell section includes team/rail/notifications and reduced-motion preview settings. |
| Dev-only | `/preview/components/registry?family=forms\|navigation\|feedback\|media\|communication` | Registry primitives nested logically under Components; actual official sidebar specimen, with explicit Back to components. |
| Dev-only | `/preview/pages?state=401\|403\|404\|419\|422\|429\|500\|offline\|maintenance&context=workspace\|public` | Error/recovery page pattern gallery; context is visual only, not real session/status. |
| Dev-only | `/preview/guide` | Shared guide/footer/command specimen instructions, not a real product help route. |
| Dev-only legacy | `/preview/preferences`, `/preview/registry`, `/foundation/registry` | Redirect to shell category or registry. Not separate menu entries. |
| All builds | unmatched path | Actual Page not found UI and safe return to application. |

The preview router branch is registered only when `import.meta.env.DEV` is true. Production chunks are lazy split by real route; a post-build test verifies the real routes/API markers and absence of preview routes, fixture markers and executable chunks. The development static SPA server and Vite's built preview serve `index.html` with HTTP 200 for unmatched document paths; the client route resolves Page not found, not a server HTTP 404. Production gateway/HTTP status policy is a separate deployment decision. Never describe a fallback HTML response as a successful JSON API call.

### Account route ownership

The authenticated route tree resolves the same API-authoritative session/access boundary before rendering the common PortalShell. Account owns `/account/profile`, explicit `/account/profile/edit`, `/account/preferences`, `/account/security`, and conditional authenticated enrollment at `/account/security/totp`, `/account/security/passkeys/add`. The shell uses authorized navigation. Independent liveness stays available through the shell status footer; no later admin-module fixtures. Guest/restricted Help and authenticated Guide share approved topic content and safe state-derived return paths; neither invents support channels. The dashboard shows authoritative identity, access and factor status, not fictional administrative counts. Auth owns guest registration/recovery, sign-in, required MFA/verification, passkey challenge and signed email state; Access owns the no-entitlement boundary. Signed pending email link uses the explicitly versioned authenticated account API route and fixed relative result redirect; the old verified address remains active until exact transactional promotion. No app feature under a generic starter folder. Development-only `/preview` remains excluded from production artifact.
