# Security policy

## Supported versions

The Starter Kit is in its initial v0 development cycle. Until a first tagged release exists, report issues against the current maintained main branch and include the exact commit. After a v0 release, apply fixes on the maintained latest v0 release line; older releases and private derivatives may require their owners to update separately. Do not assume a maintenance commitment or response-time guarantee.

## Reporting a vulnerability

Do not open a public issue with vulnerability details or include real credentials, session tokens, private data, or another installation's information. If GitHub's **Report a vulnerability** option is available on this repository, use that private reporting form. Otherwise contact the repository owner through an existing authorized private channel and request a secure way to share the report. Do not publish further details until the maintainers and affected installation owners have coordinated a fix.

Include affected version/commit, environment, impact, a concise description from an authorized test environment, and any minimal sanitized evidence needed to identify the affected component. Keep tests confined to systems and data you own or are expressly authorized to test. Do not send secrets, personal records, or production data; arrange a secure disclosure channel if sensitive material is necessary.

Security is shared with derivative maintainers. Follow [Deployment](docs/DEPLOYMENT.md) and [Operations](docs/OPERATIONS.md), preserve installation identity and keys securely, and apply reviewed dependency and application updates. Report third-party dependency issues to their upstream maintainers via their own private security process where appropriate.
