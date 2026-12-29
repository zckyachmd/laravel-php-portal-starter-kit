import manifest from '../../components/shared/lucide-icon-manifest.json' with { type: 'json' }

const names = new Set(manifest.names)
const legacy: Record<string, string> = {
  book: 'book-open',
  records: 'file-text',
  tasks: 'list-checks',
  dashboard: 'layout-dashboard',
  teams: 'users-round',
  roles: 'shield-check',
  users: 'user-round',
  modules: 'grid-2x2',
  settings: 'settings-2',
  folder: 'folder',
  group: 'layers',
  cog: 'settings',
  shield: 'shield',
  'user-plus': 'user-plus',
}
const aliasesByName = new Map<string, string[]>()
for (const [alias, canonical] of Object.entries(manifest.aliases)) {
  aliasesByName.set(canonical, [...(aliasesByName.get(canonical) ?? []), alias])
}
export const ICON_PAGE_SIZE = 48

export function canonicalIconName(key: string | null): string | null {
  if (!key) return null
  const name = key.startsWith('lucide:')
    ? key.slice(7)
    : Object.hasOwn(legacy, key)
      ? legacy[key]
      : null
  return name && names.has(name) ? name : null
}
export function moduleIconMatches(
  allowed: readonly string[],
  search: string,
): string[] {
  const keys = new Set(allowed)
  const query = search.trim().toLowerCase().replace(/\s+/g, '-')
  return manifest.names.filter(
    (name) =>
      keys.has('lucide:' + name) &&
      (!query ||
        name.includes(query) ||
        (aliasesByName.get(name) ?? []).some((alias) => alias.includes(query))),
  )
}
export function iconPage(matches: readonly string[], page: number) {
  const pageCount = Math.max(1, Math.ceil(matches.length / ICON_PAGE_SIZE))
  const index = Math.max(0, Math.min(page, pageCount - 1))
  const start = index * ICON_PAGE_SIZE
  return {
    pageCount,
    index,
    start,
    names: matches.slice(start, start + ICON_PAGE_SIZE),
  }
}
