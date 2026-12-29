import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Lock, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { useAuthLanguage } from '@/features/auth'
import { cn } from '@/lib/utils'
import {
  isDependency,
  permissionGroupState,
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
          'relative max-w-sm',
          presentation === 'page' && 'max-w-none',
        )}
      >
        <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="min-h-11 pl-9"
          aria-label={t('Find a permission', 'Cari izin')}
          placeholder={t('Find a permission…', 'Cari izin…')}
        />
      </div>
      <div
        className={cn(
          'overflow-hidden rounded-lg border',
          presentation === 'page' && 'space-y-2 overflow-visible border-0',
        )}
      >
        {visible.map(({ group, permissions }) => {
          const expanded = query !== '' || !collapsed.includes(group.key)
          const label = t(group.label_en, group.label_id)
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
              <div className="flex min-w-0 items-center gap-2 bg-muted/45 px-2.5 py-1.5 sm:py-1">
                <label className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="grid min-h-11 min-w-11 shrink-0 place-items-center sm:min-h-9 sm:min-w-9">
                    <Checkbox
                      checked={permissionGroupState(selected, group)}
                      aria-label={
                        t('Select permission group ', 'Pilih grup izin ') +
                        label
                      }
                      disabled={
                        readOnly || !group.permissions.some((p) => p.grantable)
                      }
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
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-sm font-semibold">
                      {label}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {count} {t('of', 'dari')} {group.permissions.length}{' '}
                      {t('selected', 'dipilih')}
                    </span>
                  </span>
                </label>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11 shrink-0 sm:size-9"
                  disabled={!!query}
                  aria-expanded={expanded}
                  aria-label={
                    (expanded
                      ? t('Collapse ', 'Tutup ')
                      : t('Expand ', 'Buka ')) + label
                  }
                  onClick={() =>
                    setCollapsed((old) =>
                      expanded
                        ? [...old, group.key]
                        : old.filter((key) => key !== group.key),
                    )
                  }
                >
                  {expanded ? <ChevronDown /> : <ChevronRight />}
                </Button>
              </div>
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
