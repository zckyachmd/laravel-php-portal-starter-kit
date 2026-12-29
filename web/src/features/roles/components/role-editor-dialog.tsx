import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { useIsMobile } from '@/hooks/use-mobile'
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
export function RoleEditorDialog({
  editor,
  groups,
  busy,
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
  conflict: boolean
  error: unknown
  onChange: (value: RoleDraft) => void
  onClose: () => void
  onSave: () => void
  onReload: () => void
}) {
  const { t } = useAuthLanguage(),
    mobile = useIsMobile()
  const { draft, original, mode } = editor
  const dirty =
    mode === 'create' || mode === 'duplicate'
      ? draft.name.trim() !== '' ||
        draft.description.trim() !== '' ||
        draft.permissions.length > 0
      : !roleDraftSame(draft, original)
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
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose()
      }}
    >
      <DialogContent
        size={mobile ? 'full' : 'wide'}
        layout="scroll"
        className="max-w-[min(720px,calc(100%-2rem))] max-sm:max-w-full sm:max-h-[min(842px,calc(100dvh-32px))]"
        showCloseButton={!busy}
        onEscapeKeyDown={(e) => {
          if (busy) e.preventDefault()
        }}
        onInteractOutside={(e) => {
          if (busy) e.preventDefault()
        }}
      >
        <DialogHeader className="border-b p-5 pr-14">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {mode === 'edit' ? original.name + ' · ' : ''}
            {t('Application role', 'Peran aplikasi')}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 space-y-4 overflow-y-auto p-4 sm:p-6">
          <div className="space-y-1.5">
            <Label htmlFor="role-name">{t('Name', 'Nama')}</Label>
            <Input
              id="role-name"
              className="min-h-11"
              value={draft.name}
              maxLength={80}
              disabled={busy || conflict}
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
              value={draft.description}
              maxLength={400}
              disabled={busy || conflict}
              placeholder={t('Short description', 'Deskripsi singkat')}
              onChange={(e) =>
                onChange({ ...draft, description: e.target.value })
              }
            />
          </div>
          <RolePermissionEditor
            groups={groups}
            selected={draft.permissions}
            readOnly={busy || conflict}
            onChange={(permissions) => onChange({ ...draft, permissions })}
          />
          <Alert>
            <AlertDescription>
              {mode === 'edit'
                ? t(
                    'Changes affect application permissions for ',
                    'Perubahan memengaruhi izin aplikasi untuk ',
                  ) +
                  editor.assignedUsers +
                  ' ' +
                  t('assigned users.', 'pengguna yang ditetapkan.')
                : t(
                    'Saving this definition will not assign it to any user.',
                    'Menyimpan definisi ini tidak menetapkannya ke pengguna mana pun.',
                  )}
            </AlertDescription>
          </Alert>
          {conflict && (
            <Alert variant="destructive">
              <AlertDescription className="space-y-2">
                {t(
                  'The role changed elsewhere. Your draft is retained. Reload to retrieve the latest version.',
                  'Peran berubah di tempat lain. Draf tetap ada. Muat ulang untuk mengambil versi terbaru.',
                )}
                <Button
                  variant="outline"
                  className="min-h-11"
                  onClick={onReload}
                >
                  {t('Reload latest', 'Muat versi terbaru')}
                </Button>
              </AlertDescription>
            </Alert>
          )}
          {error != null && <AuthError error={error} />}
        </div>
        <DialogFooter className="border-t p-4">
          <div className="flex w-full flex-wrap justify-end gap-2">
            <Button
              variant="outline"
              disabled={busy}
              className="min-h-11 flex-[1_0_10rem] whitespace-nowrap sm:flex-none"
              onClick={onClose}
            >
              {t('Cancel', 'Batal')}
            </Button>
            <Button
              disabled={!dirty || !valid || busy || conflict}
              className="min-h-11 flex-[1_0_10rem] whitespace-nowrap sm:flex-none"
              onClick={onSave}
            >
              {mode === 'create'
                ? t('Create role', 'Buat peran')
                : mode === 'duplicate'
                  ? t('Create duplicate', 'Buat duplikat')
                  : t('Save changes', 'Simpan perubahan')}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
