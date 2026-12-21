# Architecture

## Current baseline

| Boundary | Stack and responsibility |
| --- | --- |
| `api/` | Laravel application and Composer lockfile. Owns routes, data, security policies, and server behavior. The scaffold's Laravel welcome/health routes are not the product UI or an API contract. |
| `web/` | Independent React + TypeScript client, Vite, TanStack Router, TanStack Query, and a local npm lockfile. The web entry point is a SPA; shadcn/ui is the shared primitive system. |
| Repository root | Shared development and design rules. No root JS workspace manager or shared package is necessary for one SPA and one PHP API. |

Either application may be built and verified independently. Do not add cross-directory runtime imports, an implicit dependency on the other app's build output, Inertia, or server-side rendering.

## Product API standard

- Register new product endpoints under `/api/v1` when the feature first needs them, in Laravel API routing. This is a design decision, not a currently available namespace. Keep public web routes out of the API router.
- Route ownership and orchestration live in Laravel. Validate input and enforce policies at the server boundary; serialize explicitly rather than returning arbitrary model attributes. Success, validation, authorization, and failure responses must be intentional and covered by tests.
- Keep users, roles, workspaces, and protected mutations server-authoritative. Client-side route guards and hidden buttons improve UX only. Recheck effective permissions on direct requests; do not share cached responses across users or team contexts.
- Introduce OpenAPI with the first real shared API contract, then treat it as the integration contract. Regenerate consumer types with contract changes and test the response against the contract. Do not claim a generator or endpoint exists until it ships.
- Define session strategy, CORS, and CSRF together before making authenticated calls. Prefer same-origin routing when practical; do not hardcode local hosts or credentials into source and never put secrets in Vite-exposed environment variables.
- Persist changes through reviewed migrations, using the appropriate constraints and transactions for business invariants. Keep fixtures synthetic and environment-scoped.

## Web structure

- Keep routing centralized and define route ownership once. Keep server state in TanStack Query, with keys scoped to the identity and workspace where relevant. Keep local UI state local unless a durable cross-feature use case requires otherwise.
- Organize product code by feature as it grows. Keep reusable primitives under `web/src/components/ui/` and compose feature UI from them. Do not introduce an abstraction just to make a directory structure symmetrical.
- Keep theme overrides at [the location defined in DESIGN.md](../DESIGN.md#theming-contract). Design approval drives product UI, not backend contract or permission behavior.
