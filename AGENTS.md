# Agent guide

This repository contains two deployable applications. Keep their dependency managers, lockfiles, and runtime responsibilities separate.

| Path   | Responsibility                                                                            | Agent guidance                                                                                                                  |
| ------ | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `api/` | Laravel backend: business rules, persistence, authentication, authorization, and JSON API | Read [api/AGENTS.md](api/AGENTS.md) first. It contains Laravel Boost instructions; do not overwrite it when editing this guide. |
| `web/` | React/TypeScript SPA using Vite, TanStack Router, and TanStack Query                      | Read [DESIGN.md](web/DESIGN.md) before changing UI or themes; use its Refero research gate proactively.                         |

## First use for a greenfield product

If the user is adopting a fresh install or clone for a new product and [PRODUCT.md](docs/PRODUCT.md) is still the starter template, replace that file in place with the product brief before planning product features or screens. Follow its first-use checklist. Do not overwrite a customized product brief or treat a maintenance clone as a greenfield adoption.

## Boundaries

- Store architecture decision records in [docs/adr/](docs/adr/). Keep operational procedures in the development and deployment guides.

- The Laravel API is the authority for authentication, permissions, and validation. Frontend visibility is not an authorization boundary.
- Put new product API routes under `/api/v1` when wiring the API. Use [the v1 OpenAPI contract](contracts/openapi/v1.yaml) as the source of truth. Change the contract and implementation together, regenerate frontend types, and verify both consumers.
- Do not introduce Inertia, SSR, or Laravel-rendered portal pages. Existing Laravel scaffolding is not an instruction to move the portal into Blade.
- **Shadcn-first behavior:** before creating or changing any UI primitive, read the official shadcn registry/docs for the existing Radix/Nova base. Reuse the official implementation and its underlying interaction/accessibility API; adapt semantic tokens, density, layout, radius, slots and approved composition. Do not hand-roll menu, dialog, select, navigation, switch, focus, keyboard, or other behaviors already covered by a registry primitive. Only add product-specific behavior at the shared/feature composition layer, with a documented need, accessibility contract, and tests. Never overwrite locally adapted existing files; use dry-run, isolated staging, and a reviewed merge.
- Reuse primitives and shared patterns before adding variants. Add product screens only after the corresponding editable design (Stitch, Figma or FigCraft) has been reviewed and approved against the Product and Design standards. Infrastructure and approved token/component foundations can proceed first. For expanding the global primitive catalog, review [PRIMITIVE-COVERAGE.md](docs/PRIMITIVE-COVERAGE.md) and its additive design specimens before implementation; do not install unapproved registry components or overwrite adapted ones.
- Work in the requested checkout, preserve unrelated edits, and keep secrets, local databases, caches, and build output out of commits. Commit the generated OpenAPI schema when its source contract changes; never hand-edit it. Never change production data or commit/push unless requested.

## Code quality

- **API:** Laravel first. Use framework conventions and the installed Boost guidance before adding layers or packages. Controllers handle HTTP, use Form Requests for substantial input validation, policies for authorization, and API Resources where a reusable response mapping is warranted. Keep business code out of routes and avoid empty pass-through services or repositories.
- **Web:** place product code in the feature that owns it. Keep transport, generated API types, shared composable UI, and shadcn primitives distinct. Follow the [folder boundaries](docs/ARCHITECTURE.md#web-structure).
- Before delivery run `(cd api && composer quality)` for API changes and `(cd web && npm run quality && npm run build)` for web changes, after installing the locked dependencies. Run both on changes to the API contract. Fix causes rather than masking static analysis or formatting errors.

## Required standards

- [Product scope](docs/PRODUCT.md) is the authoritative product brief; the uncustomized starter describes baseline targets only.
- [Architecture](docs/ARCHITECTURE.md) defines intended API and SPA boundaries.
- [Development guide](docs/DEVELOPMENT.md) defines setup, available verification commands, and QA expectations.
- [Performance standard](docs/PERFORMANCE.md) defines acceptance targets, representative workflow benchmarks, asset budgets, and evidence requirements. Track real measurements separately from targets; lazy-load feature and development-only surfaces.
- [Development standards](docs/CONTRIBUTING.md) define code quality, commit conventions and [risk-based testing](docs/CONTRIBUTING.md#when-to-write-a-test).
- [Deployment guide](docs/DEPLOYMENT.md) covers production requirements and release checks. Finalize it after all PRs are complete.
- [Design standard](web/DESIGN.md) defines shadcn/ui, theming, reference evidence, and editable-design gates.
- [Guide content standard](docs/GUIDE-STANDARDS.md) defines user-facing explanation, source verification, bilingual parity, permission scope, and article acceptance checks; update affected Guide topics when product behavior changes.

Use the relevant verification commands from the development guide and test the real entry point when possible. Report exactly what ran and distinguish build/test success from visual and workflow QA.
