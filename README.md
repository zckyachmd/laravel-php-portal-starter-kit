# Laravel PHP Portal Starter Kit

An internal portal with a Laravel JSON API in `api/` and a React + TypeScript SPA in `web/`. Each app has its own dependencies and build.

## Features

- Sign-in, registration, email verification, password recovery, MFA and passkeys where enabled.
- Personal profile, language, appearance, security and session controls.
- Users, roles, invitations and access requests. App Console and Team Workspace access are granted independently.
- Activity and audit logs, analytics, exports and notification inbox.
- Optional News and direct Chat with separate activation and permissions.

## Run locally

With Docker Compose, start a fresh local installation from the repository root.

```sh
docker compose --profile dev up --build
```

The stack starts PostgreSQL, Laravel, Vite, a queue worker, the scheduler, Mailpit and RustFS. The API runs pending migrations on startup. Local data persists under `.docker/`.

Compose assigns local ports. Find the portal address and open it in your browser.

```sh
docker compose --profile dev port web 5173
```

Check `/api/v1/health` on the same origin. For Mailpit and RustFS, see [local services](docs/DEVELOPMENT.md#local-compose).

Before creating accounts, follow the [optional add-on setup](docs/DEVELOPMENT.md#fresh-installation-news-and-chat-defaults). Registration alone gives no administrator access. Follow the [administrator setup](docs/DEVELOPMENT.md#trusted-initial-administrator-role-provisioning) for the first protected role.

Stop the stack with `docker compose --profile dev down`. For separate PHP and Node processes, see the [development guide](docs/DEVELOPMENT.md).

## Documentation

| Topic | Guide |
| --- | --- |
| Product workflows and access | [Product brief](docs/PRODUCT.md) |
| Application boundaries and routes | [Architecture](docs/ARCHITECTURE.md) · [OpenAPI](contracts/openapi/v1.yaml) |
| News and Chat | [Add-ons](docs/ADDONS.md) |
| UI and help content | [Design](web/DESIGN.md) · [Components](docs/PRIMITIVE-COVERAGE.md) · [Guide content](docs/GUIDE-STANDARDS.md) |
| Development | [Code standards, quality checks and commits](docs/CONTRIBUTING.md) · [Performance](docs/PERFORMANCE.md) |
| Deployment | [Production requirements and release checks](docs/DEPLOYMENT.md) |
| Automation | [Agent instructions](AGENTS.md) |
