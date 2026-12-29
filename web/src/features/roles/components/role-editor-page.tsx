import { ArrowLeft, Info, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Skeleton } from '@/components/ui/skeleton'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { useAuthLanguage, AuthError } from '@/features/auth'
import { RolePermissionEditor } from './role-permission-editor'
import { roleDraftSame, type PermissionGroup } from '../permission-draft'
export type RoleDraft = {
  name: string
  description: string
  permissions: string[]
}
export type RoleEditorState = {
  mode: 'create' | 'edit' | 'duplicate'
  id: string | null
  version: number | null
  assignedUsers: number
  original: RoleDraft
  draft: RoleDraft
}
export function RoleEditorPage({
  editor,
  groups,
  busy,
  readOnly = false,
  conflict,
  error,
  onChange,
  onClose,
  onSave,
  onReload,
}: {
  editor: RoleEditorState
  groups: PermissionGroup[]
  busy: boolean
  readOnly?: boolean
  conflict: boolean
  error: unknown
  onChange: (value: RoleDraft) => void
  onClose: () => void
  onSave: () => void
  onReload: () => void
}) {
  const { t } = useAuthLanguage()
  const { draft, original, mode } = editor
  const dirty =
    mode === 'edit'
      ? !roleDraftSame(draft, original)
      : draft.name.trim() !== '' ||
        draft.description.trim() !== '' ||
        draft.permissions.length > 0
  const valid =
    draft.name.trim().length > 0 &&
    draft.permissions.length > 0 &&
    draft.permissions.length <= 100
  const title =
    mode === 'create'
      ? t('Create role', 'Buat peran')
      : mode === 'duplicate'
        ? t('Duplicate role', 'Duplikat peran')
        : t('Edit role', 'Edit peran')
  return (
    <section className="min-w-0 space-y-4" data-slot="role-editor-page">
      <Button
        variant="ghost"
        className="min-h-11 px-0 text-muted-foreground hover:text-foreground"
        disabled={busy}
        onClick={onClose}
      >
        <ArrowLeft aria-hidden />
        {t('Back to Roles', 'Kembali ke Peran')}
      </Button>
      <header className="space-y-1.5 border-b pb-4">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {title}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t(
            'Define the application permissions this role can grant.',
            'Tentukan izin aplikasi yang dapat diberikan peran ini.',
          )}
        </p>
      </header>
      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(16rem,0.85fr)_minmax(0,2fr)]">
        <section className="min-w-0 overflow-hidden rounded-xl border bg-card shadow-xs">
          <header className="border-b bg-muted/40 p-4">
            <div className="flex min-w-0 flex-col items-start gap-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <h2 className="font-semibold">
                {t('Role definition', 'Definisi peran')}
              </h2>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-primary/15 bg-primary/5 px-2 py-1 text-xs font-medium text-primary">
                <ShieldCheck aria-hidden className="size-3.5 shrink-0" />
                {t('Application role', 'Peran aplikasi')}
              </span>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {t(
                'Give the role a clear name and description.',
                'Berikan nama dan deskripsi peran yang jelas.',
              )}
            </p>
          </header>
          <div className="space-y-4 p-4">
            <div className="space-y-1.5">
              <Label htmlFor="role-name">{t('Name', 'Nama')}</Label>
              <Input
                id="role-name"
                className="min-h-11"
                value={draft.name}
                maxLength={80}
                disabled={busy || conflict || readOnly}
                required
                placeholder={t('e.g. Quality Reviewer', 'mis. Peninjau Mutu')}
                onChange={(e) => onChange({ ...draft, name: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="role-description">
                {t('Description', 'Deskripsi')}{' '}
                <span className="font-normal text-muted-foreground">
                  ({t('optional', 'opsional')})
                </span>
              </Label>
              <Textarea
                id="role-description"
                className="min-h-20"
                value={draft.description}
                maxLength={400}
                disabled={busy || conflict || readOnly}
                placeholder={t('Short description', 'Deskripsi singkat')}
                onChange={(e) =>
                  onChange({ ...draft, description: e.target.value })
                }
              />
            </div>
            <div className="flex items-start gap-2 border-t pt-3 text-xs leading-relaxed text-muted-foreground">
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
              <div className="space-y-1">
                <p>
                  {mode === 'edit'
                    ? t(
                        'Changes affect application permissions for ',
                        'Perubahan memengaruhi izin aplikasi untuk ',
                      ) +
                      editor.assignedUsers +
                      ' ' +
                      t('assigned users.', 'pengguna yang ditetapkan.')
                    : t(
                        'This role grants its selected permissions. Assign it to users separately.',
                        'Peran ini memberikan izin yang dipilih. Tetapkan peran kepada pengguna secara terpisah.',
                      )}
                </p>
              </div>
            </div>
          </div>
        </section>
        <section className="min-w-0 overflow-hidden rounded-xl border bg-card shadow-xs">
          <header className="border-b bg-muted/40 p-4">
            <h2 className="font-semibold">
              {t('Permission catalogue', 'Katalog izin')}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {t(
                'Choose registered capabilities. Expand groups to select individual permissions.',
                'Pilih kapabilitas terdaftar. Buka grup untuk memilih izin individual.',
              )}
            </p>
          </header>
          <div className="p-3 sm:p-4">
            <RolePermissionEditor
              presentation="page"
              groups={groups}
              selected={draft.permissions}
              readOnly={busy || conflict || readOnly}
              onChange={(permissions) => onChange({ ...draft, permissions })}
            />
          </div>
        </section>
      </div>
      {conflict && (
        <Alert variant="destructive">
          <AlertDescription className="space-y-2">
            {t(
              'The role changed elsewhere. Your draft is retained. Reload to retrieve the latest version.',
              'Peran berubah di tempat lain. Draf tetap ada. Muat ulang untuk mengambil versi terbaru.',
            )}
            <Button variant="outline" className="min-h-11" onClick={onReload}>
              {t('Reload latest', 'Muat versi terbaru')}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {error != null && <AuthError error={error} />}
      <footer className="sticky bottom-0 z-10 -mx-1 min-w-0 rounded-xl border bg-card/95 p-3 shadow-sm backdrop-blur supports-backdrop-filter:bg-card/90">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <p
            aria-live="polite"
            data-slot="role-selected-count"
            aria-atomic="true"
            className="flex min-w-0 flex-col gap-0.5 text-xs text-muted-foreground"
          >
            <span className="text-xl leading-tight font-semibold tabular-nums text-foreground">
              {draft.permissions.length}
            </span>
            <span>
              {draft.permissions.length === 1
                ? t('permission selected', 'izin dipilih')
                : t('permissions selected', 'izin dipilih')}
            </span>
          </p>
          <div className="ml-auto flex w-full min-w-0 gap-2 sm:w-auto sm:justify-end">
            <Button
              variant="outline"
              disabled={busy}
              className="min-h-11 min-w-0 flex-1 whitespace-normal sm:flex-none"
              onClick={onClose}
            >
              {t('Cancel', 'Batal')}
            </Button>
            <Button
              disabled={!dirty || !valid || busy || conflict || readOnly}
              className="min-h-11 min-w-0 flex-1 whitespace-normal sm:flex-none"
              onClick={onSave}
            >
              {mode === 'create'
                ? t('Create role', 'Buat peran')
                : mode === 'duplicate'
                  ? t('Create duplicate', 'Buat duplikat')
                  : t('Save changes', 'Simpan perubahan')}
            </Button>
          </div>
        </div>
      </footer>
    </section>
  )
}

export function RoleEditorSkeleton({
  mode,
}: {
  mode?: RoleEditorState['mode']
}) {
  const { t } = useAuthLanguage()
  const title =
    mode === 'duplicate'
      ? t('Duplicate role', 'Duplikat peran')
      : mode === 'create'
        ? t('Create role', 'Buat peran')
        : t('Edit role', 'Edit peran')
  return (
    <section
      className="min-w-0 space-y-4"
      data-slot="role-editor-skeleton"
      role="status"
      aria-label={t('Loading role editor', 'Memuat editor peran')}
      aria-busy="true"
    >
      <header className="space-y-1.5 border-b pb-4">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {title}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t(
            'Define the application permissions this role can grant.',
            'Tentukan izin aplikasi yang dapat diberikan peran ini.',
          )}
        </p>
      </header>
      <div
        className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(16rem,0.85fr)_minmax(0,2fr)]"
        aria-hidden="true"
      >
        <section className="min-w-0 overflow-hidden rounded-xl border bg-card shadow-xs">
          <header className="space-y-2 border-b bg-muted/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-6 w-28" />
            </div>
            <Skeleton className="h-4 w-full max-w-56" />
          </header>
          <div className="space-y-4 p-4">
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-11 w-full" />
            </div>
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-20 w-full" />
            </div>
            <div className="space-y-2 border-t pt-3">
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-3/4" />
            </div>
          </div>
        </section>
        <section className="min-w-0 overflow-hidden rounded-xl border bg-card shadow-xs">
          <header className="space-y-2 border-b bg-muted/40 p-4">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-full max-w-sm" />
          </header>
          <div className="space-y-3 p-3 sm:p-4">
            <Skeleton className="h-11 w-full" />
            {Array.from({ length: 5 }, (_, index) => (
              <div
                key={index}
                className="flex min-h-14 items-center gap-3 rounded-lg border px-3"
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
        </section>
      </div>
      <footer
        className="sticky bottom-0 z-10 -mx-1 min-w-0 rounded-xl border bg-card/95 p-3 shadow-sm backdrop-blur supports-backdrop-filter:bg-card/90"
        aria-hidden="true"
      >
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="space-y-1">
            <Skeleton className="h-6 w-9" />
            <Skeleton className="h-3 w-28" />
          </div>
          <div className="ml-auto flex w-full min-w-0 gap-2 sm:w-auto">
            <Skeleton className="h-11 min-w-0 flex-1 sm:w-20 sm:flex-none" />
            <Skeleton className="h-11 min-w-0 flex-1 sm:w-32 sm:flex-none" />
          </div>
        </div>
      </footer>
    </section>
  )
}
