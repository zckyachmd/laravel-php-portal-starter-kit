# Development guide

Run the PHP and browser apps separately from this repository. Read manifests and lockfiles for supported versions. The initial local baseline uses PHP 8.6.1, Composer, Node 26.15.1, and npm 11.21.3. Use project-local tooling; do not replace package managers or refresh lockfiles as a setup shortcut.

## API

```sh
cd api
composer install
```

On a **fresh, local** checkout only, copy `.env.example` to `.env`, configure a local database, generate the app key if missing, then run migrations. With SQLite, create the file described by your configuration before migrating. Never run a destructive DB reset against an existing database, and never rotate an existing app key to get setup to pass.

```sh
php artisan serve
php artisan test
```

Avoid `composer setup` on an existing environment: inspect its current steps in `composer.json` first, including app-key generation and migration. Laravel's scaffolding may have its own asset scripts; they are separate from the SPA in `web/`.

## Web

```sh
cd web
npm ci
npm run dev
```

Run coordinated UI checks after changes:

```sh
npm run typecheck
npm run lint
npm run build
```

The existing Prettier script is `npm run format:check`. Use `npm run format` only when intentionally formatting the tree; otherwise target just the touched files with the local formatter. Add new shadcn components from `web/`, against its `components.json`, and review generated files and lockfile changes. Reuse existing shared components where they already cover the use case.

## QA and troubleshooting

- Use the dev server URLs printed in the individual terminals. Check the failing layer first: Laravel routing/config for PHP responses; Vite build or browser network/console for SPA issues. A successful build does not prove browser navigation or accessibility.
- Test the affected feature at its real entry point. For auth and permissions, cover allowed, denied, and direct-request cases; for UI, include responsive layout, empty/loading/error states, and keyboard flow as applicable.
- Validate visual work in the actual target app. When the dev Docker stack is available, use it for Chrome visual QA per [DESIGN.md](../DESIGN.md). A Docker setup is not required to run the commands above, and this guide does not claim a Compose stack is already present.
- Use isolated synthetic test data. Document what was not run and why rather than equating a unit test with end-to-end verification.
