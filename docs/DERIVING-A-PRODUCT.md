# Deriving a product

Use an exact reviewed starter revision as the base of a separate product repository. The reusable Starter Kit tracks only the example manifest: a local generated manifest and its UUID must never be pushed upstream. Do not treat the starter's development database, credentials, keys, logs or demo data as product fixtures. SSOE is an example derivative, not a feature shipped by this starter.

1. Record the starting revision, business audience, actual work objectives, scope and exclusions in Product. Identify who may read/create/update/export data and in which workspace.
2. On the fresh checkout, run `cd api && composer install && php artisan product:configure --derive --teams-mode=team_workspace` (or `single_workspace`); confirm once, commit the generated nonsecret `api/product.json` to the derivative (`git add -f api/product.json`), then create `.env` and database. The tracked `product.example.json` is not an installed identity. Allocate independent deployment identity, keys, storage and origin. Configure branding and feature defaults without forking framework internals merely to rename the product.
3. Design the workflow and its empty/loading/error/denied/mobile states against [Web standards](WEB-STANDARDS.md) and [Design](../web/DESIGN.md). Obtain review for new product screens and sensitive lifecycle decisions.
4. Add product-domain persistence with native Laravel migrations/models and necessary constraints. Seed required code-owned definitions idempotently, keep sample data separate. Define scoped server authorization, request validation, actions/services and queries according to their actual responsibilities. Do not create a wrapper layer just to satisfy a folder pattern.
5. Expose an explicit versioned API; update [OpenAPI](../api/contracts/openapi/v1.yaml) together with implementation and regenerate the SPA client. Compose features from shared UI, route/navigation registration and permitted actions. Client menus are never security controls.
6. Reuse existing notification, audit, exports and realtime infrastructure only through its supported contracts. Preserve consent, scope, retention and durable business records. Add Guide articles for affected roles in EN/ID.
7. Run relevant feature, denied-access and concurrency tests, both installation profiles where shared contracts change, PostgreSQL verification for persistence semantics, frontend quality/build and responsive workflow QA.
8. Create separate logical commits, keep an evidence-backed release checklist, and document operator setup and recovery. Review upstream starter changes deliberately; never blindly overwrite a derivative's settings, business migrations or product-specific code.

## Preserve the derivative identity during upstream updates

A derivative deliberately owns its generated, nonsecret `api/product.json` in its own repository. It is an immutable product identity, not a deployment setting or branch-specific value. Generate it once for the fresh derivative, before its first environment/database setup. Do not run product:configure again on that product, even when rebasing or merging a newer Starter Kit version.

When incorporating upstream changes, preserve the derivative's manifest and workspace mode, business migrations, secrets configuration and existing installation identity. Inspect upstream diffs for settings defaults, catalog changes, compatibility and schema migrations; merge reusable source rather than copying a fresh local starter manifest or replacing the database. A later supported schema contract requires the reviewed native migration/deployment path with backup and verified restore, not regeneration of product identity or manipulation of the migration ledger. Rehearse the derivative's exact upgrade in an isolated database, review grants and settings, then perform the controlled release rollout. See [Database](DATABASE.md) and [Deployment](DEPLOYMENT.md).

## Business reporting

Record actual business event dates separately from immutable system-recorded timestamps when late entry is allowed. Define the export date basis and scope explicitly. Preserve correction history and avoid treating missing user input as affirmative confirmation. These are product decisions, not implicit starter behavior.
