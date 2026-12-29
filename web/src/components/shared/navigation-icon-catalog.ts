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
const catalogue = {
  book: {
    Icon: BookOpen,
    label: 'Book',
    labelId: 'Buku',
    name: 'BookOpen',
    category: 'Content',
  },
  records: {
    Icon: FileText,
    label: 'Records',
    labelId: 'Dokumen',
    name: 'FileText',
    category: 'Content',
  },
  tasks: {
    Icon: ListChecks,
    label: 'Checklist',
    labelId: 'Daftar periksa',
    name: 'ListChecks',
    category: 'Work',
  },
  dashboard: {
    Icon: LayoutDashboard,
    label: 'Dashboard',
    labelId: 'Dasbor',
    name: 'LayoutDashboard',
    category: 'Navigation',
  },
  teams: {
    Icon: UsersRound,
    label: 'Teams',
    labelId: 'Tim',
    name: 'UsersRound',
    category: 'People',
  },
  roles: {
    Icon: ShieldCheck,
    label: 'Shield check',
    labelId: 'Perisai centang',
    name: 'ShieldCheck',
    category: 'Security',
  },
  users: {
    Icon: UserRound,
    label: 'User',
    labelId: 'Pengguna',
    name: 'UserRound',
    category: 'People',
  },
  modules: {
    Icon: Grid2X2,
    label: 'Grid',
    labelId: 'Kisi',
    name: 'Grid2X2',
    category: 'Navigation',
  },
  settings: {
    Icon: Settings2,
    label: 'Settings',
    labelId: 'Pengaturan',
    name: 'Settings2',
    category: 'Configuration',
  },
  folder: {
    Icon: Folder,
    label: 'Folder',
    labelId: 'Folder',
    name: 'Folder',
    category: 'Navigation',
  },
  group: {
    Icon: Layers,
    label: 'Group',
    labelId: 'Grup',
    name: 'Layers',
    category: 'Navigation',
  },
  cog: {
    Icon: Settings,
    label: 'Cog',
    labelId: 'Roda gigi',
    name: 'Settings',
    category: 'Configuration',
  },
  shield: {
    Icon: Shield,
    label: 'Shield',
    labelId: 'Perisai',
    name: 'Shield',
    category: 'Security',
  },
  'user-plus': {
    Icon: UserPlus,
    label: 'Add user',
    labelId: 'Tambah pengguna',
    name: 'UserPlus',
    category: 'People',
  },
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
