# Laravel PHP Portal Starter Kit

A reusable internal business portal with a Laravel JSON API and React + TypeScript single-page application. Start a new product with identity, permissions, workspaces, administration, communication and operations already established. The API is the authority; the web client presents authorized features.

- Account registration, authentication, MFA, passkeys where supported, profile and preferences.
- Users, roles, access requests, invitations and optional team workspaces.
- Dashboard, logs, analytics, exports, notifications and optional Chat and Announcements.
- Email delivery monitoring where SMTP is configured; appearance, Guide, PWA and Web Push.

## Quick start

For a fresh Starter Kit checkout, configure its product identity offline **before** creating `.env`, database or key artifacts:

```sh
cd api
composer install
php artisan product:configure
cd ..
```

Choose Team Workspace or Single Workspace and confirm. Then create the local Docker environment, fill the private first-administrator fields in `docker/dev/.env` as described in [Development](docs/DEVELOPMENT.md#local-compose), and start the stack from the repository root:

```sh
make dev-env
make dev
```

Use the HTTPS address reported by the local stack. Do not create a new database or reset existing data merely to restart. Stop the dev stack with `make dev-down`. Registration alone does not give administrator access.

The Starter Kit repository contains the reusable source and example product manifest only. Your generated local `api/product.json` remains ignored; do not commit local credentials, keys or databases to it. To create a separate application, configure a fresh derivative identity once, deliberately commit its manifest in that derivative, and preserve it when merging upstream updates. See [Deriving a product](docs/DERIVING-A-PRODUCT.md).

For production, build a versioned immutable derivative release and select its matching API and web images. Starter Kit tags are source-only and do not repeat main-branch quality checks; stable derivative tags publish artifacts only after exact-commit main CI has succeeded; an operator performs a reviewed maintenance rollout through the existing gated installer, then uses the read-only `app:check` command. See [Deployment](docs/DEPLOYMENT.md).

## Documentation

| Need | Guide |
| --- | --- |
| Understand portal features and permissions | [Product](docs/PRODUCT.md) |
| Develop locally and run quality gates | [Development](docs/DEVELOPMENT.md) |
| Create a derivative product | [Deriving a product](docs/DERIVING-A-PRODUCT.md) |
| Understand code boundaries and API | [Architecture](docs/ARCHITECTURE.md) · [OpenAPI](api/contracts/openapi/v1.yaml) |
| Install, configure, monitor or troubleshoot | [Operations](docs/OPERATIONS.md) · [Deployment](docs/DEPLOYMENT.md) · [Database](docs/DATABASE.md) |
| Configure Chat and Announcements | [Add-ons](docs/ADDONS.md) |
| Build consistent UI and Guide articles | [Design](web/DESIGN.md) · [Web standards](docs/WEB-STANDARDS.md) |
| Notification and performance requirements | [Notifications](docs/NOTIFICATION-CONTENT.md) · [Performance](docs/PERFORMANCE.md) |
| Repository conventions | [Agent guide](AGENTS.md) · [Contributing](.github/CONTRIBUTING.md) |
| Release history and reporting security concerns | [Changelog](CHANGELOG.md) · [Security](SECURITY.md) |

## License

This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. See [LICENSE.md](LICENSE.md). This notice applies to first-party Starter Kit source; third-party components remain under their respective licenses.

See [Third-party notices and distribution](THIRD_PARTY_NOTICES.md) for the scope of generated notices and dependency evidence. API and web release builds include the corresponding notices and source provenance; separate base-image, operating-system and optional-service obligations require their own review before external redistribution.
