import { ArrowUpRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerBody,
} from '@/components/ui/drawer'
import { useIsMobile } from '@/hooks/use-mobile'
import { useAuthLanguage } from '@/features/auth'
import { RolePermissionEditor } from './role-permission-editor'
import type { PermissionGroup } from '../permission-draft'
export type RoleReadInfo = {
  name: string
  description: string | null
  protected: boolean
  archived: boolean
  assigned_users: number
  permissions: string[]
}
export function RoleReadDialog({
  role,
  groups,
  onClose,
  onAssignments,
}: {
  role: RoleReadInfo
  groups: PermissionGroup[]
  onClose: () => void
  onAssignments?: () => void
}) {
  const { t } = useAuthLanguage(),
    mobile = useIsMobile()
  const subtitle =
    t('Application role', 'Peran aplikasi') +
    ' · ' +
    (role.protected
      ? t('Protected', 'Dilindungi')
      : role.archived
        ? t('Archived', 'Diarsipkan')
        : t('Read only', 'Hanya baca'))
  const content = (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-x-3 gap-y-4 text-sm">
        <div className="border-b pb-3">
          <dt className="text-xs text-muted-foreground">
            {t('Status', 'Status')}
          </dt>
          <dd className="break-words font-semibold">
            {role.protected
              ? t('Protected system role', 'Peran sistem dilindungi')
              : role.archived
                ? t('Archived', 'Diarsipkan')
                : t('Active', 'Aktif')}
          </dd>
        </div>
        <div className="border-b pb-3">
          <dt className="text-xs text-muted-foreground">
            {t('Assigned users', 'Pengguna ditetapkan')}
          </dt>
          <dd className="font-semibold">{role.assigned_users}</dd>
        </div>
        <div className="border-b pb-3">
          <dt className="text-xs text-muted-foreground">
            {t('Permissions', 'Izin')}
          </dt>
          <dd className="font-semibold">
            {role.protected
              ? t('System-managed', 'Dikelola sistem')
              : role.permissions.length}
          </dd>
        </div>
      </dl>
      {role.description && (
        <p className="break-words text-sm text-muted-foreground">
          {role.description}
        </p>
      )}
      {role.protected ? (
        <p className="text-sm text-muted-foreground">
          {t(
            'This built-in role cannot be edited, duplicated or archived. Its permissions follow the application’s registered capabilities.',
            'Peran bawaan ini tidak dapat diedit, diduplikasi, atau diarsipkan. Izinnya mengikuti kemampuan terdaftar aplikasi.',
          )}
        </p>
      ) : (
        <RolePermissionEditor
          groups={groups}
          selected={role.permissions}
          readOnly
          onChange={() => {}}
        />
      )}
      {onAssignments && (
        <Button
          variant="link"
          className="min-h-11 px-0 text-left"
          onClick={onAssignments}
        >
          {t('View assignments', 'Lihat penetapan')}
          <ArrowUpRight />
        </Button>
      )}
    </div>
  )
  if (mobile)
    return (
      <Drawer
        open
        onOpenChange={(open) => {
          if (!open) onClose()
        }}
      >
        <DrawerContent showHandle={false}>
          <DrawerHeader className="border-b text-left">
            <DrawerTitle>{role.name}</DrawerTitle>
            <DrawerDescription>{subtitle}</DrawerDescription>
          </DrawerHeader>
          <DrawerBody>{content}</DrawerBody>
          <DrawerFooter className="border-t">
            <Button className="min-h-11" onClick={onClose}>
              {t('Done', 'Selesai')}
            </Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    )
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent
        size={role.protected ? 'standard' : 'wide'}
        layout="scroll"
      >
        <DialogHeader className="border-b p-5">
          <DialogTitle>{role.name}</DialogTitle>
          <DialogDescription>{subtitle}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 overflow-y-auto p-5">{content}</div>
        <DialogFooter className="border-t p-4">
          <Button className="min-h-11" onClick={onClose}>
            {t('Done', 'Selesai')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
