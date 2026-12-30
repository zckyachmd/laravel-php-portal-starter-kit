import {
  ArrowLeft,
  ChevronDown,
  Info,
  Lock,
  ShieldCheck,
  UsersRound,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import {
  PageActionLayout,
  PageActionStatus,
} from '@/components/shared/page-action-dock'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Skeleton } from '@/components/ui/skeleton'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { useAuthLanguage, AuthError } from '@/features/auth'
import {
  RolePermissionEditor,
  rolePermissionListHeight,
} from './role-permission-editor'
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
  assignedUsers: number | null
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
  scope = { kind: 'application' },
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
  scope?:
    | { kind: 'application' }
    | {
        kind: 'team'
        teamName: string | null
        teamId: string
        picker?: ReactNode
        ready: boolean
      }
}) {
  const { t } = useAuthLanguage()
  const { draft, original, mode } = editor
  const [definitionOpen, setDefinitionOpen] = useState(mode !== 'edit')
  const scopeKey = scope.kind === 'team' ? scope.teamId : 'application'
  const [validation, setValidation] = useState({ scopeKey, touched: false })
  if (validation.scopeKey !== scopeKey)
    setValidation({ scopeKey, touched: false })
  const definitionExpanded = definitionOpen || !draft.name.trim()
  const nameInvalid =
    validation.scopeKey === scopeKey && validation.touched && !draft.name.trim()
  const dirty =
    mode === 'edit'
      ? !roleDraftSame(draft, original)
      : draft.name.trim() !== '' ||
        draft.description.trim() !== '' ||
        draft.permissions.length > 0
  const teamRole = scope.kind === 'team'
  const scopeReady = scope.kind === 'application' || scope.ready
  const valid =
    scopeReady &&
    draft.name.trim().length > 0 &&
    (teamRole || draft.permissions.length > 0) &&
    draft.permissions.length <= (teamRole ? 20 : 100)
  const title =
    mode === 'create'
      ? teamRole
        ? t('Create team role', 'Buat peran tim')
        : t('Create application role', 'Buat peran aplikasi')
      : mode === 'duplicate'
        ? teamRole
          ? t('Duplicate team role', 'Duplikat peran tim')
          : t('Duplicate application role', 'Duplikat peran aplikasi')
        : teamRole
          ? t('Edit team role', 'Edit peran tim')
          : t('Edit application role', 'Edit peran aplikasi')
  return (
    <PageActionLayout
      dirty={dirty}
      valid={valid && !readOnly && error == null}
      busy={busy}
      conflict={conflict}
      labels={{
        showActions: t('Show actions', 'Tampilkan tindakan'),
        pinActions: t('Pin actions', 'Sematkan tindakan'),
        unpinActions: t('Unpin actions', 'Lepas sematan tindakan'),
      }}
      left={
        <PageActionStatus
          count={draft.permissions.length}
          title={
            draft.permissions.length === 1
              ? t('permission selected', 'izin dipilih')
              : t('permissions selected', 'izin dipilih')
          }
          state={
            busy
              ? 'busy'
              : conflict
                ? 'conflict'
                : !valid || readOnly || error != null
                  ? 'invalid'
                  : dirty
                    ? 'dirty'
                    : 'clean'
          }
          detail={
            busy
              ? t('Saving changes…', 'Menyimpan perubahan…')
              : conflict
                ? t('Resolve conflict', 'Selesaikan konflik')
                : !valid
                  ? t('Complete required fields', 'Lengkapi kolom wajib')
                  : readOnly
                    ? t('Refreshing permissions', 'Memperbarui izin')
                    : dirty
                      ? t('Unsaved changes', 'Perubahan belum disimpan')
                      : t('No unsaved changes', 'Tidak ada perubahan')
          }
        />
      }
      right={
        <>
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
            className="min-h-11 min-w-0 flex-[1.4] whitespace-normal sm:flex-none"
            onClick={onSave}
          >
            {mode === 'edit'
              ? t('Review changes', 'Tinjau perubahan')
              : t('Review role', 'Tinjau peran')}
          </Button>
        </>
      }
    >
      <section
        className="min-w-0 space-y-3 sm:space-y-4"
        data-slot="role-editor-page"
      >
        <Button
          variant="text"
          className="min-h-11 px-0"
          disabled={busy}
          onClick={onClose}
        >
          <ArrowLeft aria-hidden />
          {t('Back to Roles', 'Kembali ke Peran')}
        </Button>
        <header className="space-y-1.5 border-b pb-3 sm:pb-4">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {title}
          </h1>
          <p className="text-sm text-muted-foreground">
            {teamRole
              ? t(
                  'Define permissions for the selected team.',
                  'Tentukan izin untuk tim terpilih.',
                )
              : t(
                  'Define the application permissions this role can grant.',
                  'Tentukan izin aplikasi yang dapat diberikan peran ini.',
                )}
          </p>
        </header>
        <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(16rem,0.85fr)_minmax(0,2fr)] xl:items-stretch">
          <section className="min-w-0 overflow-hidden rounded-xl border bg-card shadow-xs">
            <header className="border-b bg-muted/40 p-3 sm:p-4">
              <h2
                className={
                  mode === 'edit'
                    ? 'hidden font-semibold sm:block'
                    : 'font-semibold'
                }
              >
                {t('Role definition', 'Definisi peran')}
              </h2>
              {mode === 'edit' && (
                <button
                  type="button"
                  className="flex w-full min-h-11 items-center justify-between gap-2 rounded-md text-left focus-visible:outline-2 focus-visible:outline-ring sm:hidden"
                  aria-expanded={definitionExpanded}
                  aria-label={
                    definitionExpanded
                      ? t('Collapse role definition', 'Ciutkan definisi peran')
                      : t('Expand role definition', 'Buka definisi peran')
                  }
                  onClick={() => setDefinitionOpen(!definitionExpanded)}
                  disabled={!draft.name.trim()}
                >
                  <span className="min-w-0">
                    <span className="block font-semibold">
                      {t('Role definition', 'Definisi peran')}
                    </span>
                    <span className="block break-words text-xs text-muted-foreground">
                      {original.name || draft.name}
                    </span>
                  </span>
                  <ChevronDown
                    aria-hidden
                    className={`size-4 shrink-0 ${definitionExpanded ? 'rotate-180' : ''}`}
                  />
                </button>
              )}
              <p
                className={`mt-1 text-sm text-muted-foreground ${mode === 'edit' && !definitionExpanded ? 'hidden sm:block' : ''}`}
              >
                {t(
                  'Identify the role and its scope.',
                  'Identifikasi peran dan lingkupnya.',
                )}
              </p>
            </header>
            <div className="space-y-3 p-3 sm:space-y-4 sm:p-4">
              <div
                className="flex min-w-0 items-center gap-3 rounded-lg border bg-primary/5 p-2.5 sm:p-3"
                data-slot="role-scope"
              >
                <div className="grid size-9 shrink-0 place-items-center rounded-md border bg-card text-primary">
                  {teamRole ? (
                    <UsersRound aria-hidden className="size-4" />
                  ) : (
                    <ShieldCheck aria-hidden className="size-4" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted-foreground">
                    {teamRole
                      ? t('Team role', 'Peran tim')
                      : t('Application role', 'Peran aplikasi')}
                  </p>
                  <p className="break-words font-semibold">
                    {scope.kind === 'team'
                      ? (scope.teamName ?? t('Select team', 'Pilih tim'))
                      : t('Application', 'Aplikasi')}
                  </p>
                </div>
                {(scope.kind === 'application' || !scope.picker) && (
                  <Lock
                    aria-label={t('Fixed scope', 'Lingkup tetap')}
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                )}
              </div>
              {scope.kind === 'team' && scope.picker}
              <div
                className={
                  definitionExpanded
                    ? 'space-y-3 sm:space-y-4'
                    : 'hidden space-y-4 sm:block'
                }
              >
                <div className="space-y-1.5">
                  <Label htmlFor="role-name">{t('Name', 'Nama')}</Label>
                  <Input
                    id="role-name"
                    aria-invalid={nameInvalid || undefined}
                    onBlur={() => setValidation({ scopeKey, touched: true })}
                    className="min-h-11"
                    value={draft.name}
                    maxLength={teamRole ? 120 : 80}
                    disabled={busy || conflict || readOnly}
                    required
                    placeholder={t(
                      'e.g. Quality Reviewer',
                      'mis. Peninjau Mutu',
                    )}
                    onChange={(e) => {
                      setValidation({ scopeKey, touched: true })
                      onChange({ ...draft, name: e.target.value })
                    }}
                  />
                  {nameInvalid && (
                    <p className="text-xs text-destructive">
                      {t('Name is required.', 'Nama wajib diisi.')}
                    </p>
                  )}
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
                    className="min-h-16 bg-card sm:min-h-20"
                    value={draft.description}
                    maxLength={teamRole ? 500 : 400}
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
                      {mode === 'edit' && editor.assignedUsers !== null
                        ? t(
                            'Changes affect permissions for ',
                            'Perubahan memengaruhi izin untuk ',
                          ) +
                          editor.assignedUsers +
                          ' ' +
                          t(
                            teamRole ? 'assigned members.' : 'assigned users.',
                            teamRole
                              ? 'anggota yang ditetapkan.'
                              : 'pengguna yang ditetapkan.',
                          )
                        : t(
                            'Saving a role does not assign account access.',
                            'Menyimpan peran tidak menetapkan akses akun.',
                          )}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>
          <section className="min-w-0 overflow-hidden rounded-xl border bg-card shadow-xs">
            <header className="border-b bg-muted/40 p-3 sm:p-4">
              <h2 className="font-semibold">
                {t('Permission catalogue', 'Katalog izin')}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {t(
                  'Choose registered actions you can delegate.',
                  'Pilih tindakan terdaftar yang dapat Anda delegasikan.',
                )}
              </p>
            </header>
            <div className="p-3 sm:p-4">
              <RolePermissionEditor
                key={scopeKey}
                presentation="page"
                groups={groups}
                selected={draft.permissions}
                catalogueState={
                  scope.kind === 'team' && !scope.teamId
                    ? 'choose'
                    : scope.kind === 'team' && !scope.ready
                      ? 'loading'
                      : 'ready'
                }
                readOnly={busy || conflict || readOnly || !scopeReady}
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
      </section>
    </PageActionLayout>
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
    <PageActionLayout
      dirty={false}
      valid={false}
      busy
      conflict={false}
      loading
      left={
        <div className="space-y-1">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-3 w-28" />
        </div>
      }
      right={
        <>
          <Skeleton className="h-11 w-24" />
          <Skeleton className="h-11 w-32" />
        </>
      }
    >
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
          className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(16rem,0.85fr)_minmax(0,2fr)] xl:items-stretch"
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
              <div
                className={`space-y-2 overflow-hidden ${rolePermissionListHeight}`}
              >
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
            </div>
          </section>
        </div>
      </section>
    </PageActionLayout>
  )
}
