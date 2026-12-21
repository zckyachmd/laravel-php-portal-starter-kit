# Agent guide

This repository contains two deployable applications. Keep their dependency managers, lockfiles, and runtime responsibilities separate.

| Path | Responsibility | Agent guidance |
| --- | --- | --- |
| `api/` | Laravel backend: business rules, persistence, authentication, authorization, and JSON API | Read [api/AGENTS.md](api/AGENTS.md) first. It contains Laravel Boost instructions; do not overwrite it when editing this guide. |
| `web/` | React/TypeScript SPA using Vite, TanStack Router, and TanStack Query | Read [DESIGN.md](DESIGN.md) before changing UI or themes. |

## Boundaries

- The Laravel API is the authority for authentication, permissions, and validation. Frontend visibility is not an authorization boundary.
- Put new product API routes under `/api/v1` when wiring the API. The current Laravel scaffold does not yet register that namespace. When an OpenAPI contract is introduced, update it alongside endpoints and generate frontend types from it instead of hand-copying DTOs.
- Do not introduce Inertia, SSR, or Laravel-rendered portal pages. Existing Laravel scaffolding is not an instruction to move the portal into Blade.
- Reuse primitives and shared patterns before adding variants. Add product screens only after the corresponding editable FigCraft design has been reviewed. Infrastructure, tokens, and component setup can proceed first.
- Work in the requested checkout, preserve unrelated edits, and keep secrets, local databases, and generated outputs out of commits. Never change production data or commit/push unless requested.

## Required standards

- [Architecture](docs/ARCHITECTURE.md) defines intended API and SPA boundaries.
- [Development guide](docs/DEVELOPMENT.md) defines setup, available verification commands, and QA expectations.
- [Contribution guide](docs/CONTRIBUTING.md) defines worktree hygiene, merge gates, and Conventional Commits.
- [Design standard](DESIGN.md) defines shadcn/ui, theming, and FigCraft gates.

Use the relevant verification commands from the development guide and test the real entry point when possible. Report exactly what ran and distinguish build/test success from visual and workflow QA.
