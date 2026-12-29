import { useId, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Lock, Search } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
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
export function RolePermissionEditor({
  groups,
  selected,
  onChange,
  readOnly = false,
  presentation = 'dialog',
}: {
  groups: PermissionGroup[]
  selected: string[]
  onChange: (values: string[]) => void
  readOnly?: boolean
  presentation?: 'dialog' | 'page'
}) {
  const { t } = useAuthLanguage()
  const [search, setSearch] = useState(''),
    [collapsed, setCollapsed] = useState<string[]>(() =>
      presentation === 'page'
        ? groups
            .filter((g) =>
              selected.length
                ? !g.permissions.some((p) => selected.includes(p.key))
                : !['workspace', 'modules'].includes(g.key),
            )
            .map((g) => g.key)
        : [],
    )
  const [searchCollapsed, setSearchCollapsed] = useState<string[]>([])
  const listRef = useRef<HTMLDivElement>(null)
  const groupIdPrefix = useId()
  const catalog = useMemo(() => permissionMap(groups), [groups])
  const query = search.trim().toLowerCase()
  const visible = groups
    .map((group) => ({
      group,
      permissions: group.permissions.filter(
        (p) =>
          !query ||
          [p.key, p.label_en, p.label_id, group.label_en, group.label_id]
            .join(' ')
            .toLowerCase()
            .includes(query),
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
      <div
        className={cn(
          'relative min-w-0',
          presentation !== 'page' && 'max-w-sm',
        )}
      >
        <Search
          aria-hidden
          className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          value={search}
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
        ref={listRef}
        role={presentation === 'page' ? 'region' : undefined}
        aria-label={
          presentation === 'page'
            ? t('Permission groups', 'Grup izin')
            : undefined
        }
        tabIndex={presentation === 'page' ? 0 : undefined}
        data-slot={
          presentation === 'page' ? 'role-permission-scroll' : undefined
        }
        className={cn(
          'overflow-hidden rounded-lg border',
          presentation === 'page' &&
            'max-h-[clamp(14rem,40dvh,22rem)] space-y-2 overflow-x-hidden overflow-y-auto overscroll-contain rounded-lg border-0 p-0.5 [scrollbar-gutter:stable] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring xl:max-h-[clamp(15rem,calc(100dvh-36rem),36rem)]',
        )}
      >
        {visible.map(({ group, permissions }) => {
          const expanded = !(query ? searchCollapsed : collapsed).includes(
            group.key,
          )
          const label = t(group.label_en, group.label_id)
          const groupToggle = permissionGroupToggleState(
            selected,
            group,
            catalog,
          )
          const panelId = groupIdPrefix + '-' + group.key
          const count = group.permissions.filter((p) =>
            selected.includes(p.key),
          ).length
          return (
            <div
              key={group.key}
              className={cn(
                'border-b last:border-b-0',
                presentation === 'page' &&
                  'overflow-hidden rounded-lg border last:border-b',
              )}
            >
              <div className="flex min-w-0 items-stretch gap-1 bg-muted/45 px-2 py-1 sm:py-0.5">
                <label className="grid min-h-11 min-w-11 shrink-0 cursor-pointer place-items-center sm:min-h-9 sm:min-w-9 has-disabled:cursor-not-allowed">
                  <Checkbox
                    checked={
                      readOnly
                        ? permissionGroupState(selected, group)
                        : groupToggle.checked
                    }
                    aria-label={
                      t('Select permission group ', 'Pilih grup izin ') + label
                    }
                    disabled={readOnly || !groupToggle.canToggle}
                    onCheckedChange={(checked) =>
                      onChange(
                        togglePermissionGroup(
                          selected,
                          group,
                          checked === true,
                          catalog,
                        ),
                      )
                    }
                  />
                </label>
                <button
                  type="button"
                  className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 rounded-md px-2 py-1 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring sm:min-h-9"
                  aria-expanded={expanded}
                  aria-controls={panelId}
                  aria-describedby={panelId + '-count'}
                  aria-label={
                    (expanded
                      ? t('Collapse ', 'Tutup ')
                      : t('Expand ', 'Buka ')) + label
                  }
                  onClick={() =>
                    (query ? setSearchCollapsed : setCollapsed)((old) =>
                      expanded
                        ? [...old, group.key]
                        : old.filter((key) => key !== group.key),
                    )
                  }
                >
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-sm font-semibold">
                      {label}
                    </span>
                    <span
                      id={panelId + '-count'}
                      className="block text-xs text-muted-foreground"
                    >
                      {count} {t('of', 'dari')} {group.permissions.length}{' '}
                      {t('selected', 'dipilih')}
                    </span>
                  </span>
                  {expanded ? (
                    <ChevronDown className="size-4 shrink-0" aria-hidden />
                  ) : (
                    <ChevronRight className="size-4 shrink-0" aria-hidden />
                  )}
                </button>
              </div>
              <div id={panelId} hidden={!expanded}>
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
              </div>
            </div>
          )
        })}
        {!visible.length && (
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
