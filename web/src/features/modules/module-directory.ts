import type { ModuleRecord } from './api/modules-client.ts'
import {
  addonControlModel,
  type ModuleAddonDescriptor,
} from './addon-registry-contract.ts'

export const addonCopy = {
  announcements: {
    label_en: 'Announcements',
    label_id: 'Pengumuman',
    description_en: 'Publish announcements for eligible audiences.',
    description_id: 'Terbitkan pengumuman untuk audiens yang sesuai.',
    icon: 'lucide:newspaper',
  },
  chat: {
    label_en: 'Chat',
    label_id: 'Chat',
    description_en: 'Enable direct conversations for eligible accounts.',
    description_id: 'Aktifkan percakapan langsung untuk akun yang sesuai.',
    icon: 'lucide:message-circle',
  },
} as const

export type ModuleDirectoryRow =
  | (ModuleRecord & { kind: 'core' })
  | ((typeof addonCopy)[keyof typeof addonCopy] & {
      kind: 'addon'
      key: string
      scope: 'global'
      descriptor: ModuleAddonDescriptor
      protected: false
    })

export type DirectoryStatus = 'available' | 'inactive' | 'unavailable'
export function moduleStatus(row: ModuleDirectoryRow): DirectoryStatus {
  if (row.kind === 'core') return row.availability
  if (
    !row.descriptor.deployment_available ||
    row.descriptor.state === 'unavailable'
  )
    return 'unavailable'
  return row.descriptor.state === 'enabled' ? 'available' : 'inactive'
}

/** Only server descriptors become add-on rows; the editable registry remains unchanged. */
export function moduleDirectoryRows(
  modules: readonly ModuleRecord[],
  descriptors: readonly ModuleAddonDescriptor[],
): ModuleDirectoryRow[] {
  return [
    ...modules.map((module): ModuleDirectoryRow => ({
      ...module,
      kind: 'core',
    })),
    ...descriptors.map((descriptor): ModuleDirectoryRow => ({
      ...addonCopy[descriptor.key],
      kind: 'addon',
      key: `addon:${descriptor.key}`,
      // Activation policy is application-wide, distinct from its data audience.
      scope: 'global',
      protected: false,
      descriptor,
    })),
  ]
}

export function filterModuleRows(
  rows: readonly ModuleDirectoryRow[],
  filters: {
    search: string
    availability: 'all' | DirectoryStatus
    scope: 'all' | ModuleRecord['scope']
    sort: 'name-asc' | 'name-desc'
  },
  locale: 'en' | 'id',
): ModuleDirectoryRow[] {
  const label = (row: ModuleDirectoryRow) =>
    locale === 'id' ? row.label_id : row.label_en
  const search = filters.search.trim().toLowerCase()
  return rows
    .filter(
      (row) =>
        (filters.availability === 'all' ||
          moduleStatus(row) === filters.availability) &&
        (filters.scope === 'all' || row.scope === filters.scope) &&
        [
          row.label_en,
          row.label_id,
          row.key,
          row.description_en,
          row.description_id,
          row.kind === 'addon' ? 'add-on addon optional opsional' : '',
        ]
          .join(' ')
          .toLowerCase()
          .includes(search),
    )
    .sort((a, b) =>
      filters.sort === 'name-desc'
        ? label(b).localeCompare(label(a), locale)
        : label(a).localeCompare(label(b), locale),
    )
}

/** Activation and settings links may only come from the authoritative add-on descriptor. */
export function moduleAddonActions(
  descriptor: ModuleAddonDescriptor,
  capabilities: readonly string[],
  registeredSettingsRoutes: readonly string[],
  authorityReady: boolean,
  busy: boolean,
) {
  const model = addonControlModel({
    descriptor,
    capabilities,
    registeredSettingsRoutes,
    authorityReady,
    busy,
  })
  const intent = model?.review(descriptor.state !== 'enabled')
  const settings =
    descriptor.state === 'enabled' && descriptor.deployment_available
      ? (model?.settingsRoute ?? null)
      : null
  return { model, intent, settings }
}
