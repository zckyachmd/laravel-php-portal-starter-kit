# Laravel API

See the [development guide](../docs/DEVELOPMENT.md#api) for setup and the [API contract](contracts/openapi/v1.yaml) for endpoints. Run `composer quality` from this directory. See [agent instructions](AGENTS.md) for backend conventions.

## Configuration

Use `config/` as the source of truth for environment-backed runtime settings. Laravel-native and package configuration retain their standard key names; the Portal-specific sections document intentional application choices. The [local environment example](.env.example) is a development profile, not a production policy baseline. Docker environment examples and deployment-specific overrides are documented in the [deployment guide](../docs/DEPLOYMENT.md).

| Configuration | Responsibility |
| --- | --- |
| `app`, `auth`, `portal`, `bootstrap`, `operations` | Origin and SPA prefix, initial administrator and optional team, initial authentication/admission, upload and operations policies. Existing typed settings are not overwritten by changing installation defaults. |
| `chat`, `realtime`, `webpush` | Deployment capabilities and transport configuration. Enabling a capability alone never grants access or device consent. |
| `database`, `cache`, `queue`, `session`, `broadcasting`, `reverb` | Laravel infrastructure. File/Redis presence is ephemeral, not a substitute for durable database state. |
| `activitylog`, `permission`, `settings`, `fortify`, `passkeys`, `sanctum` | Framework/package integrations and intentional project constraints. Portal team membership is not Spatie's `permission.teams` feature. |
| `mail`, `filesystems`, `logging`, `services`, `boost` | Standard framework and package integrations. Configure credentials only in protected environment settings. |

- Keep environment access inside configuration files, except the deliberately non-cached, first-install bootstrap password read by the installer. Never put secret values into documentation, tracked examples or generated config artifacts.
- Before deployment, supply approved production values and follow the deployment's configuration cache and worker reload lifecycle. Never run a fresh installation or reset existing state merely to change an environment variable.
- The canonical [OpenAPI 3.1 document](contracts/openapi/v1.yaml) belongs to the API; the SPA regenerates its client from this file. Do not maintain duplicate contracts or hand-edit generated client types.
