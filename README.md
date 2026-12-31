# Laravel PHP Portal Starter Kit

An internal portal with a Laravel JSON API in `api/` and a React + TypeScript SPA in `web/`. Each app has its own dependencies and build.

## Features

- Sign-in, registration, email verification, password recovery, MFA and passkeys where enabled.
- Personal profile, language, appearance, security and session controls.
- Users, roles, invitations and access requests. App Console and Team Workspace access are granted independently.
- Activity and audit logs, analytics, exports and notification inbox.
- Optional News and direct Chat with separate activation and permissions.

## Run locally

Start the local API, Vite and PostgreSQL from the repository root.

```sh
make dev
```

Open https://localhost. Use `make dev-down` to stop the stack. See [Local Compose](docs/DEVELOPMENT.md#local-compose) for certificate trust, host development and database migration. See [Deployment](docs/DEPLOYMENT.md) for release and server setup.

Registration alone gives no administrator access. Follow the [administrator setup](docs/DEVELOPMENT.md#trusted-initial-administrator-role-provisioning) for the first protected role.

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
