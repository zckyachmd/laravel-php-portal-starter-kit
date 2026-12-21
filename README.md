# Laravel PHP Portal Starter Kit

An API + web starter in one repository. Laravel owns the backend in `api/`; the independent React SPA lives in `web/`. The current scaffold is a foundation, not a completed portal.

## Start here

- [Development guide](docs/DEVELOPMENT.md): install, run, and verify each application.
- [Architecture](docs/ARCHITECTURE.md): boundaries, data flow, and what is planned rather than shipped.
- [Design standard](web/DESIGN.md): theming, shared UI, and FigCraft review gates.
- [Contribution guide](docs/CONTRIBUTING.md): change workflow, QA, and commit messages.
- [Agent guide](AGENTS.md): required instructions for automated work.

From an already configured checkout, start `(cd api && composer dev)` and `(cd web && npm run dev)` in separate terminals. Use the URLs printed by those commands. The first shared operation is [`GET /api/v1/health`](contracts/openapi/v1.yaml): a public JSON liveness check, separate from Laravel’s `/up`. See the development guide for the Vite proxy and contract checks.
