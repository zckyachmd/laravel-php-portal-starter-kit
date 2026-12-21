# Development guide

Run the PHP and browser apps separately from this repository. Read manifests and lockfiles for supported versions. The initial local baseline uses PHP 8.6.1, Composer, Node 26.15.1, and npm 11.21.3. Use project-local tooling; do not replace package managers or refresh lockfiles as a setup shortcut.

## API

```sh
cd api
composer setup
```

`composer setup` installs the locked PHP dependencies and creates `.env` only if it is missing. It does not generate keys, run migrations, or install/build JavaScript. For a new **local** environment, configure the database in `.env` and generate the app key only if `APP_KEY` is blank. For SQLite's default path, create `database/database.sqlite` if it does not exist. Then run `php artisan migrate` explicitly against the intended local database. Do not reset existing databases or rotate existing keys as a setup shortcut.

```sh
composer dev
```

`composer dev` starts Laravel's loopback HTTP server; it does not call the Node-powered Laravel `artisan dev` runner or start a queue worker. If an API feature needs a worker, start `php artisan queue:work` separately with the intended queue environment.

In a separate terminal, from `api/`:

```sh
composer quality       # Pint check → Larastan/PHPStan → Laravel tests
composer format        # Apply the Laravel Pint preset when intentionally formatting
composer format:check  # Check without changing files
composer analyse       # Larastan/PHPStan level 5
php artisan test       # Run the Laravel test suite alone
```

The checked-in Pint preset is `laravel`. API formatting uses four spaces and LF, with YAML indented two spaces (Compose follows its existing four-space rule). Pint checks formatting; Larastan/PHPStan checks types and framework usage; Pest exercises behavior through Laravel, including the shared-contract feature tests. Static analysis covers `app/`, first-party bootstrap entry points, and `routes/` without a baseline or ignored errors. All three tools are installed as API development dependencies and run from `composer quality`.

The original Laravel welcome page and its Vite files stay available as optional scaffold. Do not run its npm scripts for normal API setup, testing, or deployment. The actual portal builds only from `web/`.

## Web

```sh
cd web
npm ci
npm run dev
```

Run coordinated UI checks after changes:

```sh
npm run quality        # Prettier, Oxlint, TypeScript, generated contract, and tests
npm run build          # production build remains a separate verification
```

Web formatting is backed by the checked-in Prettier config: two spaces, single quotes, no semicolons, and trailing commas where supported. Use `camelCase` for variables/functions, `PascalCase` for React components and TypeScript types, and `UPPER_SNAKE_CASE` only for stable constants or environment keys. Use `const` by default and `let` only for reassignment; do not use `var`. Generated contract names are exempt. See [DESIGN.md](../web/DESIGN.md#theming-contract) for CSS token names. The check-only script is `npm run format:check`. Use `npm run format` only when intentionally formatting the tree; otherwise target just the touched files with the local formatter. Add new shadcn components from `web/`, against its `components.json`, and review generated files and lockfile changes. Reuse existing shared components where they already cover the use case.

## API contract and same-origin development

With Laravel listening on its default local port, verify the API directly:

```sh
curl -i http://127.0.0.1:8000/api/v1/health
```

Expect `200`, `application/json`, a `no-store` Cache-Control directive, and exactly `{"status":"ok"}`. This tests liveness, not database readiness. Laravel's own `/up` is still available.

The web calls the same-origin path `/api/v1/health`. Vite proxies `/api` to `http://127.0.0.1:8000` during development. If Laravel runs on another local port, set `API_PROXY_TARGET` to its loopback HTTP(S) origin in `web/.env.local` and restart Vite. For other deployments, route `/api` to Laravel at the serving origin; the Vite dev proxy is not a production reverse proxy.

From the repo root, regenerate and verify types after editing [the shared v1 contract](../contracts/openapi/v1.yaml):

```sh
npm --prefix web ci
npm --prefix web run api:generate
npm --prefix web run api:check
npm --prefix web test
(cd api && composer quality)
```

Orval runs as a development dependency in `web/`, using the same npm lockfile and installation as the SPA. It generates only response/model types in `web/src/services/api/generated/`; keep reusable transport and runtime decoders in their own modules. `api:check` reports generated drift without rewriting files. Do not edit generated types by hand.

## QA and troubleshooting

- Use the dev server URLs printed in the individual terminals. Check the failing layer first: Laravel routing/config for PHP responses; Vite build or browser network/console for SPA issues. A successful build does not prove browser navigation or accessibility.
- Test the affected feature at its real entry point. For auth and permissions, cover allowed, denied, and direct-request cases; for UI, include responsive layout, empty/loading/error states, and keyboard flow as applicable.
- Validate visual work in the actual target app. When the dev Docker stack is available, use it for Chrome visual QA per [DESIGN.md](../web/DESIGN.md). A Docker setup is not required to run the commands above, and this guide does not claim a Compose stack is already present.
- Use isolated synthetic test data. Document what was not run and why rather than equating a unit test with end-to-end verification.
