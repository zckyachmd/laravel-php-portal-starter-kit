# Web

The React and TypeScript frontend uses Vite, TanStack Router (code-based routing), and TanStack Query. The Laravel backend lives in [`../api`](../api/README.md) and runs separately.

## Quick start

Use the Node.js runtime documented in the [development guide](../docs/DEVELOPMENT.md#web). Run from the `web/` directory:

```sh
npm ci
npm run dev
```

Vite proxies API requests to Laravel. For the complete local stack and product installation, see the [root quick start](../README.md#quick-start).

## Development

```sh
npm run quality
npm run build
```

See the [web standards](../docs/WEB-STANDARDS.md), [design system](DESIGN.md), [router](src/app/router.tsx), and [providers](src/app/providers.tsx) for project conventions and structure.
