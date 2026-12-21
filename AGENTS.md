# Agent guide

This repository contains two deployable applications. Keep their dependency managers, lockfiles, and runtime responsibilities separate.

| Path | Responsibility | Agent guidance |
| --- | --- | --- |
| `api/` | Laravel backend: business rules, persistence, authentication, authorization, and JSON API | Read [api/AGENTS.md](api/AGENTS.md) first. It contains Laravel Boost instructions; do not overwrite it when editing this guide. |
| `web/` | React/TypeScript SPA using Vite, TanStack Router, and TanStack Query | Read [DESIGN.md](web/DESIGN.md) before changing UI or themes. |

## Boundaries

- The Laravel API is the authority for authentication, permissions, and validation. Frontend visibility is not an authorization boundary.
- Put new product API routes under `/api/v1` when wiring the API. Use [the v1 OpenAPI contract](contracts/openapi/v1.yaml) as the source of truth. Change the contract and implementation together, regenerate frontend types, and verify both consumers.
- Do not introduce Inertia, SSR, or Laravel-rendered portal pages. Existing Laravel scaffolding is not an instruction to move the portal into Blade.
- Reuse primitives and shared patterns before adding variants. Add product screens only after the corresponding editable FigCraft design has been reviewed. Infrastructure, tokens, and component setup can proceed first.
- Work in the requested checkout, preserve unrelated edits, and keep secrets, local databases, caches, and build output out of commits. Commit the generated OpenAPI schema when its source contract changes; never hand-edit it. Never change production data or commit/push unless requested.

## Code quality

- **API:** Laravel first. Use framework conventions and the installed Boost guidance before adding layers or packages. Controllers handle HTTP, use Form Requests for substantial input validation, policies for authorization, and API Resources where a reusable response mapping is warranted. Keep business code out of routes and avoid empty pass-through services or repositories.
- **Web:** place product code in the feature that owns it. Keep transport, generated API types, shared composable UI, and shadcn primitives distinct. Follow the [folder boundaries](docs/ARCHITECTURE.md#web-structure).
- Before delivery run `(cd api && composer quality)` for API changes and `(cd web && npm run quality && npm run build)` for web changes, after installing the locked dependencies. Run both on changes to the API contract. Fix causes rather than masking static analysis or formatting errors.

## Required standards

- [Architecture](docs/ARCHITECTURE.md) defines intended API and SPA boundaries.
- [Development guide](docs/DEVELOPMENT.md) defines setup, available verification commands, and QA expectations.
- [Contribution guide](docs/CONTRIBUTING.md) defines worktree hygiene, merge gates, and Conventional Commits. Choose tests and manual evidence using its [risk-based testing standard](docs/CONTRIBUTING.md#when-to-write-a-test).
- [Design standard](web/DESIGN.md) defines shadcn/ui, theming, and FigCraft gates.

Use the relevant verification commands from the development guide and test the real entry point when possible. Report exactly what ran and distinguish build/test success from visual and workflow QA.
