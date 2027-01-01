# Contributing

The Starter Kit is reusable infrastructure for derivative applications. Keep general improvements in the Starter Kit and business-specific features in their derivative unless the improvement has a reusable contract.

- Start with [Development](../docs/DEVELOPMENT.md) and [Architecture](../docs/ARCHITECTURE.md). Configure an independent local product identity before creating environment or database artifacts.
- Discuss changes to workspace isolation, authorization, data contracts, installation, or release behavior before implementation. Preserve existing product identities and use reviewed migrations for deployed derivatives.
- Keep changes focused, test with synthetic data, run the relevant quality gates for both workspace modes, and update documentation when behavior changes.
- Use a pull request with the purpose, impact, and verification results. Do not include credentials, keys, local product manifests from the Starter Kit, or production data.
- Report possible vulnerabilities privately as described in the [Security policy](../SECURITY.md), not in a public issue.

See [Deriving a product](../docs/DERIVING-A-PRODUCT.md) for the downstream workflow. The first-party Starter Kit is licensed under [MPL 2.0](../LICENSE.md). When distributing covered source files or executable forms, follow the MPL source-availability and notice requirements, including for modifications to covered files. Separate files that do not contain covered software may be licensed differently. Upstream contributions are encouraged, not required by the MPL; using a private derivative without distributing covered software does not itself require publication. Third-party components retain their own licenses. Preserve their notices and review the [third-party distribution policy](../THIRD_PARTY_NOTICES.md) when adding dependencies, copied code, fonts, or assets.
