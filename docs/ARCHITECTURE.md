# Architecture

## Current baseline

| Boundary | Stack and responsibility |
| --- | --- |
| `api/` | Laravel application and Composer lockfile. Owns routes, data, security policies, and server behavior. The scaffold’s Laravel welcome route is not the product UI; Laravel’s native `/up` remains separate from the versioned contract. |
| `web/` | Independent React + TypeScript client, Vite, TanStack Router, TanStack Query, and a local npm lockfile. The web entry point is a SPA; shadcn/ui is the shared primitive system. |
| Repository root | Shared development and design rules plus `contracts/openapi/v1.yaml`. No root JS workspace manager or shared runtime package is necessary for one SPA and one PHP API. |

Either application may be built and verified independently. API dependency installation and HTTP serving are PHP/Composer-only; Node/npm belongs to the Web SPA. Laravel’s retained welcome-page assets are optional scaffold, not an API build step. Do not add cross-directory runtime imports, an implicit dependency on the other app's build output, Inertia, or server-side rendering.

## Product API standard

- Register new product endpoints under `/api/v1` in `api/routes/api.php`, using the stateless API route group. Keep public web routes out of the API router.
- Route ownership and orchestration live in Laravel. Validate input and enforce policies at the server boundary; serialize explicitly rather than returning arbitrary model attributes. Success, validation, authorization, and failure responses must be intentional and covered by tests.
- Keep users, roles, workspaces, and protected mutations server-authoritative. Client-side route guards and hidden buttons improve UX only. Recheck effective permissions on direct requests; do not share cached responses across users or team contexts.
- Treat [the shared OpenAPI 3.1 contract](../contracts/openapi/v1.yaml) as the integration source of truth. Implement the route in Laravel and regenerate web types with every contract change. Verify the server response against the same document; do not add a second contract or hand-maintained payload type.
- Define session strategy, CORS, and CSRF together before making authenticated calls. Prefer same-origin routing when practical; do not hardcode local hosts or credentials into source and never put secrets in Vite-exposed environment variables.
- Persist changes through reviewed migrations, using the appropriate constraints and transactions for business invariants. Keep fixtures synthetic and environment-scoped.

### Laravel-first code

- Start with Laravel’s own routing, dependency injection, Form Requests, policies/gates, Eloquent/query builder, migrations, API Resources, and built-in testing helpers when they fit. Apply the installed Boost guidance in [api/AGENTS.md](../api/AGENTS.md) and confirm the actual package version.
- Keep controllers focused on HTTP and nontrivial decisions independently testable. Extract an action/service if it encapsulates meaningful business behavior or has real reuse; avoid one-method wrappers that merely rename Eloquent or framework calls. A small endpoint can return a typed `JsonResponse` directly.
- Use explicit return types and describe non-obvious payload and collection shapes where the type system needs them. Follow existing conventions; do not normalize analyzer issues by adding a baseline, broad ignores, or misleading annotations.

### First vertical slice: liveness

`GET /api/v1/health` → Laravel's v1 API route → invokable health controller → `200 application/json` with exactly `{"status":"ok"}`. The response is not cacheable. No session/auth middleware, readiness probe, database access, or application internals are part of the contract. `/up` is not replaced. The API feature test consumes the shared YAML; the web trusts the generated response type, validates the real response boundary, and uses a same-origin path.

## Web structure

| Path (relative to `web/`) | Owns |
| --- | --- |
| `src/main.tsx` | SPA mount and global stylesheet import. |
| `src/app/providers.tsx`, `src/app/router.tsx` | App-wide provider setup and route wiring. Routes compose feature screens rather than implementing feature data access. |
| `src/features/<feature>/` | Feature API calls/decoders, view composition, and feature-specific state. Use `api/`, `components/`, and `hooks/` only when they have content. Keep API-query bindings alongside the endpoint when small, as in the health slice. |
| `src/services/api/` | Shared same-origin transport; no feature-specific response mapping. `generated/` contains Orval-generated types from the shared OpenAPI file. |
| `src/components/ui/` | shadcn primitives. Never import feature logic here. |
| `src/components/shared/` | Cross-feature compositions built from UI primitives. Introduce only after two real callers need the same behavior. |
| `src/lib/` | Generic utilities, such as `cn`; no product workflows. |
| `tests/`, `orval.config.mjs` | Web tests and OpenAPI type generation, using the web npm lockfile. |

Features can import shared components and infrastructure, not another feature's internals. Cross-feature consumers use the feature's public entry point, such as `src/features/health/index.ts`. Shared components and infrastructure must not import app or feature modules. Let the router or a small public feature entry point compose features. Do not pre-create empty folders or a barrel for every directory.

`src/styles/index.css` is the global CSS entry; `src/styles/theme.css` owns brand and mode values. Keep theme overrides as specified in [DESIGN.md](../web/DESIGN.md#theming-contract). Design approval drives product UI, not backend contracts or permissions.

### Web state ownership

Choose the smallest owner that matches how the state is used. Do not mirror the same value into another store.

| State | Owner |
| --- | --- |
| API data and mutations | TanStack Query. Invalidate or update the relevant query after mutation. For future authenticated flows, include account/workspace in keys where applicable and cancel/remove private queries when identity changes. No authentication flow is implemented by this convention. |
| Bookmarkable UI state | TanStack Router search params for shareable tabs, filters, sort, and pagination. Validate/default them at the route boundary. Never put secrets or private form inputs in the URL. |
| Transient UI and drafts | React local state or `useReducer` in the closest feature/component that needs it. |
| Shared client-only UI configuration | Existing app providers/React Context when values truly cross unrelated component trees, such as the active theme. Do not use Context to duplicate the server cache. |

Do not add Zustand or Redux by default. Revisit only when a demonstrated shared client-only need spans multiple features and the existing owners cannot express it cleanly.
