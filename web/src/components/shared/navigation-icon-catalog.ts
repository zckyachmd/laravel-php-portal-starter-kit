import manifest from './lucide-icon-manifest.json' with { type: 'json' }
import {
  BookOpen,
  FileText,
  ListChecks,
  LayoutDashboard,
  UsersRound,
  ShieldCheck,
  UserRound,
  Grid2X2,
  Settings2,
  Folder,
  Layers,
  Settings,
  Shield,
  UserPlus,
} from 'lucide-react'
// Persisted legacy keys map to official Lucide components and canonical names.
const catalogue = {
  book: { Icon: BookOpen, name: 'book-open' },
  records: { Icon: FileText, name: 'file-text' },
  tasks: { Icon: ListChecks, name: 'list-checks' },
  dashboard: { Icon: LayoutDashboard, name: 'layout-dashboard' },
  teams: { Icon: UsersRound, name: 'users-round' },
  roles: { Icon: ShieldCheck, name: 'shield-check' },
  users: { Icon: UserRound, name: 'user-round' },
  modules: { Icon: Grid2X2, name: 'grid-2x2' },
  settings: { Icon: Settings2, name: 'settings-2' },
  folder: { Icon: Folder, name: 'folder' },
  group: { Icon: Layers, name: 'layers' },
  cog: { Icon: Settings, name: 'settings' },
  shield: { Icon: Shield, name: 'shield' },
  'user-plus': { Icon: UserPlus, name: 'user-plus' },
} as const
export function iconChoice(key: string | null) {
  return key && Object.hasOwn(catalogue, key)
    ? catalogue[key as keyof typeof catalogue]
    : null
}

export const navigationIconNames: readonly string[] = manifest.names
export const navigationIconAliases: Readonly<Record<string, string>> =
  manifest.aliases
const canonicalKeys = new Set(
  navigationIconNames.map((name) => 'lucide:' + name),
)

export function canonicalNavigationIconKey(
  key: string | null | undefined,
): key is string {
  return typeof key === 'string' && canonicalKeys.has(key)
}

export function canonicalNavigationIconName(key: string | null): string | null {
  if (!key) return null
  if (canonicalNavigationIconKey(key)) return key.slice('lucide:'.length)
  return iconChoice(key)?.name ?? null
}
