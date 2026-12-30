import { useMemo, useRef, useState } from 'react'
import { Lock, Search } from 'lucide-react'
import { CollapsibleCard } from '@/components/shared/collapsible-card'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuthLanguage } from '@/features/auth'
import { cn } from '@/lib/utils'
import {
  isDependency,
  permissionGroupState,
  permissionGroupToggleState,
  permissionMap,
  togglePermission,
  togglePermissionGroup,
  type PermissionGroup,
} from '../permission-draft'
import { rolePermissionListHeight } from '@/components/shared/role-editor-loading-anatomy'
export { rolePermissionListHeight }

export function RolePermissionEditor({
  groups,
  selected,
  onChange,
  readOnly = false,
  presentation = 'dialog',
  catalogueState = 'ready',
}: {
  groups: PermissionGroup[]
  selected: string[]
  onChange: (values: string[]) => void
  readOnly?: boolean
  presentation?: 'dialog' | 'page'
  catalogueState?: 'ready' | 'choose' | 'loading'
}) {
  const { t } = useAuthLanguage()
  const [search, setSearch] = useState('')
  const [initialSelection] = useState(() => [...selected])
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(
    {},
  )
  const [selectedOnly, setSelectedOnly] = useState(false)
  const [searchCollapsed, setSearchCollapsed] = useState<string[]>([])
  const listRef = useRef<HTMLDivElement>(null)
  const catalog = useMemo(() => permissionMap(groups), [groups])
  const query = search.trim().toLowerCase()
  const visible = groups
    .map((group) => ({
      group,
      permissions: group.permissions.filter(
        (p) =>
          (!selectedOnly || selected.includes(p.key)) &&
          (!query ||
            [p.key, p.label_en, p.label_id, group.label_en, group.label_id]
              .join(' ')
              .toLowerCase()
              .includes(query)),
      ),
    }))
    .filter((item) => item.permissions.length > 0)
  return (
    <section className="space-y-3">
      {presentation !== 'page' && (
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold">{t('Permissions', 'Izin')}</h3>
          <span className="text-xs text-muted-foreground">
            {selected.length} {t('selected', 'dipilih')}
          </span>
        </div>
      )}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <div
          className={cn(
            'relative min-w-0 flex-1 max-[359px]:basis-full',
            presentation !== 'page' && 'max-w-sm',
          )}
        >
          <Search
            aria-hidden
            className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={search}
            disabled={catalogueState !== 'ready'}
            onChange={(e) => {
              setSearch(e.target.value)
              setSearchCollapsed([])
              if (listRef.current) listRef.current.scrollTop = 0
            }}
            className="min-h-11 pl-9"
            aria-label={t('Find a permission', 'Cari izin')}
            placeholder={t('Find a permission…', 'Cari izin…')}
          />
        </div>
        <div
          role="group"
          aria-label={t('Filter permissions', 'Filter izin')}
          className="flex shrink-0 items-center rounded-md border bg-muted/30 p-0.5"
        >
          {([false, true] as const).map((only) => (
            <Button
              key={String(only)}
              type="button"
              variant={selectedOnly === only ? 'secondary' : 'text'}
              className="min-h-11 min-w-11 px-2 text-xs sm:min-h-9"
              aria-pressed={selectedOnly === only}
              disabled={catalogueState !== 'ready'}
              onClick={() => {
                setSelectedOnly(only)
                setSearchCollapsed([])
                if (listRef.current) listRef.current.scrollTop = 0
              }}
            >
              {only ? t('Selected', 'Dipilih') : t('All', 'Semua')}
            </Button>
          ))}
        </div>
      </div>
      <div
        ref={listRef}
        role={presentation === 'page' ? 'region' : undefined}
        aria-label={
          presentation === 'page'
            ? t('Permission groups', 'Grup izin')
            : undefined
        }
        tabIndex={
          presentation === 'page' && catalogueState === 'ready' ? 0 : undefined
        }
        aria-busy={catalogueState === 'loading' || undefined}
        data-slot={
          presentation === 'page' ? 'role-permission-scroll' : undefined
        }
        className={cn(
          'overflow-hidden rounded-lg border',
          presentation === 'page' &&
            'space-y-2 overflow-x-hidden overflow-y-auto rounded-lg border-0 p-0.5 [scrollbar-gutter:stable] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring',
          presentation === 'page' && rolePermissionListHeight,
        )}
      >
        {catalogueState === 'choose' && (
          <div className="grid h-full place-items-center rounded-lg border bg-muted/20 p-5 text-center text-sm text-muted-foreground">
            {t(
              'Choose a team to load its eligible permission catalogue.',
              'Pilih tim untuk memuat katalog izin yang memenuhi syarat.',
            )}
          </div>
        )}
        {catalogueState === 'loading' && (
          <div
            data-slot="role-catalog-loading"
            role="status"
            aria-label={t('Loading permissions', 'Memuat izin')}
            className="space-y-2"
          >
            {Array.from({ length: 4 }, (_, index) => (
              <div
                key={index}
                className="flex min-h-14 items-center gap-3 rounded-lg border px-3"
                aria-hidden="true"
              >
                <Skeleton className="size-4 shrink-0" />
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton className="h-4 w-2/5" />
                  <Skeleton className="h-3 w-3/5" />
                </div>
                <Skeleton className="size-4 shrink-0" />
              </div>
            ))}
          </div>
        )}
        {catalogueState === 'ready' &&
          visible.map(({ group, permissions }) => {
            const defaultExpanded =
              presentation !== 'page' ||
              (initialSelection.length
                ? group.permissions.some((permission) =>
                    initialSelection.includes(permission.key),
                  )
                : [
                    'workspace',
                    'modules',
                    'administration',
                    'activity',
                  ].includes(group.key))
            const expanded =
              query || selectedOnly
                ? !searchCollapsed.includes(group.key)
                : (expandedGroups[group.key] ?? defaultExpanded)
            const label = t(group.label_en, group.label_id)
            const visibleGroup =
              query || selectedOnly ? { ...group, permissions } : group
            const groupToggle = permissionGroupToggleState(
              selected,
              visibleGroup,
              catalog,
            )
            const count = group.permissions.filter((p) =>
              selected.includes(p.key),
            ).length
            return (
              <CollapsibleCard
                key={group.key}
                open={expanded}
                onOpenChange={(open) => {
                  if (query || selectedOnly)
                    setSearchCollapsed((old) =>
                      open
                        ? old.filter((key) => key !== group.key)
                        : [...old, group.key],
                    )
                  else
                    setExpandedGroups((old) => ({ ...old, [group.key]: open }))
                }}
                unframed={presentation !== 'page'}
                compact
                className={
                  presentation !== 'page'
                    ? 'border-b last:border-b-0'
                    : undefined
                }
                headerClassName="bg-card-section px-2 py-1 sm:py-0.5"
                triggerClassName="px-2 py-1"
                title={label}
                description={`${count} ${t('of', 'dari')} ${group.permissions.length} ${t('selected', 'dipilih')}`}
                triggerLabel={
                  (expanded
                    ? t('Collapse ', 'Tutup ')
                    : t('Expand ', 'Buka ')) + label
                }
                leading={
                  <label className="grid min-h-11 min-w-11 shrink-0 cursor-pointer place-items-center sm:min-h-9 sm:min-w-9 has-disabled:cursor-not-allowed">
                    <Checkbox
                      checked={
                        readOnly
                          ? permissionGroupState(selected, group)
                          : groupToggle.checked
                      }
                      aria-label={
                        (query || selectedOnly
                          ? t(
                              'Select matching permissions in ',
                              'Pilih izin yang cocok pada ',
                            )
                          : t('Select permission group ', 'Pilih grup izin ')) +
                        label
                      }
                      disabled={readOnly || !groupToggle.canToggle}
                      onCheckedChange={(checked) =>
                        onChange(
                          togglePermissionGroup(
                            selected,
                            visibleGroup,
                            checked === true,
                            catalog,
                          ),
                        )
                      }
                    />
                  </label>
                }
              >
                {expanded &&
                  permissions.map((permission) => {
                    const checked = selected.includes(permission.key),
                      required =
                        checked &&
                        isDependency(permission.key, selected, catalog),
                      locked = readOnly || !permission.grantable || required
                    const blocked =
                      permission.grantable &&
                      !checked &&
                      togglePermission(selected, permission.key, true, catalog)
                        .length === selected.length
                    return (
                      <label
                        key={permission.key}
                        className={cn(
                          'flex min-h-11 min-w-0 flex-wrap items-center gap-x-2 gap-y-1 border-t px-3 py-1 sm:py-0.5 has-disabled:bg-muted/20',
                          presentation === 'page' && 'sm:pl-6',
                        )}
                      >
                        <span className="grid min-h-11 min-w-11 shrink-0 place-items-center sm:min-h-9 sm:min-w-9">
                          <Checkbox
                            checked={checked}
                            disabled={locked || blocked}
                            aria-label={t(
                              permission.label_en,
                              permission.label_id,
                            )}
                            onCheckedChange={(value) =>
                              onChange(
                                togglePermission(
                                  selected,
                                  permission.key,
                                  value === true,
                                  catalog,
                                ),
                              )
                            }
                          />
                        </span>
                        <span className="min-w-[6rem] flex-1 break-words text-sm">
                          {t(permission.label_en, permission.label_id)}
                        </span>
                        {required ? (
                          <span className="flex min-w-0 items-center gap-1 pl-[3.5rem] text-xs text-muted-foreground sm:ml-auto sm:pl-0">
                            <Lock className="size-3 shrink-0" />
                            {t(
                              'Required by selected action',
                              'Diperlukan tindakan terpilih',
                            )}
                          </span>
                        ) : !permission.grantable || blocked ? (
                          <span className="flex min-w-0 items-center gap-1 pl-[3.5rem] text-xs text-muted-foreground sm:ml-auto sm:pl-0">
                            <Lock className="size-3 shrink-0" />
                            {t('Not grantable', 'Tidak dapat diberikan')}
                          </span>
                        ) : permission.requires.length > 0 ? (
                          <span className="min-w-0 pl-[3.5rem] text-xs text-muted-foreground sm:ml-auto sm:pl-0">
                            {t('Requires', 'Memerlukan')}{' '}
                            {permission.requires
                              .map((key) => {
                                const p = catalog.get(key)
                                return p ? t(p.label_en, p.label_id) : key
                              })
                              .join(', ')}
                          </span>
                        ) : null}
                      </label>
                    )
                  })}
              </CollapsibleCard>
            )
          })}
        {catalogueState === 'ready' && !visible.length && (
          <p className="p-6 text-center text-sm text-muted-foreground">
            {t(
              'No permissions match your search.',
              'Tidak ada izin yang cocok dengan pencarian.',
            )}
          </p>
        )}
      </div>
    </section>
  )
}
