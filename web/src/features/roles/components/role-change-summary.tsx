import { Info, Lock, ShieldCheck, UsersRound } from 'lucide-react'
import { useAuthLanguage } from '@/features/auth'
import { Badge } from '@/components/ui/badge'
import {
  permissionMap,
  isDependency,
  type PermissionGroup,
} from '../permission-draft'
import type { RoleEditorState } from './role-editor-page'

export function RoleChangeSummary({
  editor,
  groups,
  teamName,
}: {
  editor: RoleEditorState
  groups: PermissionGroup[]
  teamName?: string
}) {
  const { t } = useAuthLanguage()
  const current = editor.draft.permissions
  const previous = editor.mode === 'edit' ? editor.original.permissions : []
  const added = current.filter((key) => !previous.includes(key))
  const removed = previous.filter((key) => !current.includes(key))
  const catalog = permissionMap(groups)
  const known = (key: string) => {
    const permission = catalog.get(key)
    return permission ? t(permission.label_en, permission.label_id) : key
  }
  const deltas = [
    ...added.map((key) => ({ key, added: true })),
    ...removed.map((key) => ({ key, added: false })),
  ]
  return (
    <div className="space-y-4">
      <div className="flex min-w-0 items-center gap-3 rounded-xl border bg-primary/5 p-3">
        <div className="grid size-10 shrink-0 place-items-center rounded-lg border bg-card text-primary">
          {teamName ? <UsersRound aria-hidden /> : <ShieldCheck aria-hidden />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="break-words text-xs text-muted-foreground">
            {teamName
              ? t('Team role', 'Peran tim') + ' · ' + teamName
              : t('Application role', 'Peran aplikasi')}
          </p>
          <p className="break-words text-base font-semibold">
            {editor.draft.name}
          </p>
        </div>
        <Lock aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </div>
      {editor.mode === 'edit' &&
        (editor.draft.name !== editor.original.name ||
          editor.draft.description !== editor.original.description) && (
          <div className="space-y-2 rounded-lg border p-3">
            <p className="font-medium">
              {t('Definition changes', 'Perubahan definisi')}
            </p>
            {editor.draft.name !== editor.original.name && (
              <p className="break-words">
                {t('Name', 'Nama')}:{' '}
                <span className="text-muted-foreground line-through">
                  {editor.original.name}
                </span>{' '}
                → {editor.draft.name}
              </p>
            )}
            {editor.draft.description !== editor.original.description && (
              <p className="break-words">
                {t('Description', 'Deskripsi')}:{' '}
                <span className="text-muted-foreground line-through">
                  {editor.original.description || '—'}
                </span>{' '}
                → {editor.draft.description || '—'}
              </p>
            )}
          </div>
        )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">
          {t('Permission changes', 'Perubahan izin')}
        </p>
        <div className="flex flex-wrap gap-2">
          <Badge
            variant="outline"
            className={
              added.length
                ? 'bg-success-surface text-success'
                : 'text-muted-foreground'
            }
          >
            +{added.length} {t('added', 'ditambah')}
          </Badge>
          <Badge
            variant="outline"
            className={
              removed.length ? 'text-destructive' : 'text-muted-foreground'
            }
          >
            −{removed.length} {t('removed', 'dihapus')}
          </Badge>
        </div>
      </div>
      <div
        className="max-h-64 space-y-3 overflow-y-auto overscroll-y-auto rounded-lg border p-3 focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-2"
        role="region"
        tabIndex={0}
        aria-label={t('Permission changes', 'Perubahan izin')}
      >
        {groups.map((group) => {
          const rows = deltas.filter((delta) =>
            group.permissions.some(
              (permission) => permission.key === delta.key,
            ),
          )
          return (
            rows.length > 0 && (
              <section key={group.key} className="space-y-1">
                <p className="font-medium">
                  {t(group.label_en, group.label_id)}
                </p>
                {rows.map((delta) => (
                  <div
                    key={delta.key}
                    className="flex items-start gap-2 border-t py-2"
                  >
                    <span
                      className={`grid size-6 shrink-0 place-items-center rounded-md border font-semibold ${delta.added ? 'bg-success-surface text-success' : 'text-destructive'}`}
                      aria-hidden
                    >
                      {delta.added ? '+' : '−'}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="break-words">{known(delta.key)}</p>
                      {delta.added &&
                        isDependency(delta.key, current, catalog) && (
                          <p className="text-xs text-muted-foreground">
                            {t(
                              'Required by selected action',
                              'Diperlukan tindakan terpilih',
                            )}
                          </p>
                        )}
                    </div>
                    <span
                      className={`shrink-0 text-xs ${delta.added ? 'text-success' : 'text-destructive'}`}
                    >
                      {delta.added
                        ? t('Added', 'Ditambah')
                        : t('Removed', 'Dihapus')}
                    </span>
                  </div>
                ))}
              </section>
            )
          )
        })}
        {deltas
          .filter((delta) => !catalog.has(delta.key))
          .map((delta) => (
            <p
              key={delta.key}
              className="break-all text-xs text-muted-foreground"
            >
              {delta.added ? '+' : '−'} {delta.key}
            </p>
          ))}
        {deltas.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {t('No permission changes.', 'Tidak ada perubahan izin.')}
          </p>
        )}
      </div>
      <div className="flex min-w-0 items-start gap-2 rounded-lg border bg-muted/30 p-3">
        <Info
          aria-hidden
          className="mt-0.5 size-4 shrink-0 text-muted-foreground"
        />
        <div className="min-w-0">
          <p className="font-medium">
            {editor.mode === 'edit'
              ? t(
                  'Existing assignments may change access',
                  'Akses penetapan yang ada dapat berubah',
                )
              : t(
                  'No existing assignments are copied',
                  'Tidak ada penetapan yang disalin',
                )}
          </p>
          {editor.mode === 'edit' && editor.assignedUsers !== null && (
            <p className="text-sm">
              {editor.assignedUsers}{' '}
              {teamName
                ? t('assigned members', 'anggota ditetapkan')
                : t('assigned users', 'pengguna ditetapkan')}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            {t(
              'Saving this definition does not create new assignments.',
              'Menyimpan definisi ini tidak membuat penetapan baru.',
            )}
          </p>
        </div>
      </div>
    </div>
  )
}
