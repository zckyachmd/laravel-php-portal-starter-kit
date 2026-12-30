# Deployment

> **Draft.** Finalize this guide after all PRs are complete. Confirm the target hosting environment, release commands, migration order, smoke tests and rollback procedure against the final build.

## Production requirements

- **API:** Serve Laravel from `api/public`. Set `APP_ENV=production`, `APP_DEBUG=false` and `SESSION_SECURE_COOKIE=true`. Preserve the application key and store credentials securely.
- **Web:** Build with `npm ci` and `npm run build` in `web/`. Serve `web/dist` with SPA fallback. Use the same `PORTAL_URL_PREFIX` in the build and Laravel.
- **Routing:** Use HTTPS and one origin. Route `/api/*`, `/sanctum/csrf-cookie` and `/up` to Laravel before SPA fallback. Set `APP_URL` to the origin, configure `SANCTUM_STATEFUL_DOMAINS` and keep `SESSION_PATH=/`.
- **Services:** Run the default queue worker and Laravel scheduler. Configure persistent storage, database backups and mail. Review [optional services](DEVELOPMENT.md#optional-reverb-realtime-foundation) and [add-ons](ADDONS.md) before enabling them.

## Release checks

1. Run the [quality checks](CONTRIBUTING.md#quality-checks). Verify PHP extensions with `composer check-platform-reqs`.
2. Follow the [upgrade procedure](DEVELOPMENT.md#runtime-settings-and-upgrades). Verify backups, apply pending migrations and restart long-running processes on the same release.
3. Check `/api/v1/health`, sign-in, session cookies, authorized and denied access, queues and scheduled tasks. Verify enabled integrations separately.
4. Confirm recovery with a matching database and configuration backup. After new writes, review forward recovery before changing the schema.
