import type { Plugin } from 'vite'

/** Record package names from the built JS chunks, never absolute module paths. */
export function thirdPartyBundleModules(): Plugin {
  return {
    name: 'portal-third-party-bundle-modules',
    apply: 'build',
    generateBundle(_options, bundle) {
      const packages = new Set<string>()
      for (const item of Object.values(bundle)) {
        if (item.type !== 'chunk') continue
        for (const id of Object.keys(item.modules)) {
          const normalized = id.replaceAll('\\', '/')
          for (const match of normalized.matchAll(
            /(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+)/g,
          )) {
            if (match[1] && match[1] !== '.pnpm') packages.add(match[1])
          }
        }
      }
      this.emitFile({
        type: 'asset',
        fileName: 'third-party-bundle-modules.json',
        source: JSON.stringify({ packages: [...packages].sort() }) + '\n',
      })
    },
  }
}
