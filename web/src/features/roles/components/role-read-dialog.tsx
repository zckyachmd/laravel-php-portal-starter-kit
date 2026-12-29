import { ArrowUpRight, LockKeyhole } from 'lucide-react'
import { useRef } from 'react'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert'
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
  const headerRef = useRef<HTMLDivElement>(null)
  const protectedLabel = t('Protected system role', 'Peran sistem dilindungi')
  const protectedMark = role.protected ? (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            role="img"
            aria-label={protectedLabel}
            tabIndex={0}
            className="inline-flex shrink-0 items-center rounded-sm text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <LockKeyhole aria-hidden="true" className="size-4" />
          </span>
        </TooltipTrigger>
        <TooltipContent side="top" align="center" sideOffset={6}>
          {protectedLabel}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  ) : null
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
      <dl className="grid grid-cols-2 gap-0 overflow-hidden rounded-lg border text-sm">
        <div className="min-w-0 border-b border-r p-3">
          <dt className="text-xs text-muted-foreground">
            {t('Status', 'Status')}
          </dt>
          <dd className="mt-1 break-words font-semibold">
            {role.protected
              ? t('Protected system role', 'Peran sistem dilindungi')
              : role.archived
                ? t('Archived', 'Diarsipkan')
                : t('Active', 'Aktif')}
          </dd>
        </div>
        <div className="min-w-0 border-b p-3">
          <dt className="text-xs text-muted-foreground">
            {t('Assigned users', 'Pengguna ditetapkan')}
          </dt>
          <dd className="mt-1 font-semibold tabular-nums">
            {role.assigned_users}
          </dd>
        </div>
        <div className="col-span-2 min-w-0 p-3">
          <dt className="text-xs text-muted-foreground">
            {t('Permissions', 'Izin')}
          </dt>
          <dd className="mt-1 font-semibold">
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
        <Alert className="min-w-0 bg-muted/25">
          <LockKeyhole aria-hidden="true" />
          <AlertTitle>{t('Protected role', 'Peran dilindungi')}</AlertTitle>
          <AlertDescription>
            {t(
              'This built-in role cannot be edited, duplicated or archived. Its permissions follow the application’s registered capabilities.',
              'Peran bawaan ini tidak dapat diedit, diduplikasi, atau diarsipkan. Izinnya mengikuti kemampuan terdaftar aplikasi.',
            )}
          </AlertDescription>
        </Alert>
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
          <DrawerHeader className="border-b text-left!">
            <DrawerTitle className="flex flex-wrap items-center gap-2 break-words">
              {role.name}
              {protectedMark}
            </DrawerTitle>
            <DrawerDescription>
              {role.protected
                ? t('Application role', 'Peran aplikasi')
                : subtitle}
            </DrawerDescription>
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
        size={role.protected ? 'lg' : 'wide'}
        layout="scroll"
        onOpenAutoFocus={(event) => {
          if (role.protected) {
            event.preventDefault()
            headerRef.current?.focus({ preventScroll: true })
          }
        }}
      >
        <DialogHeader
          ref={headerRef}
          tabIndex={-1}
          className="border-b px-5 py-4 pr-14 outline-none"
        >
          <DialogTitle className="flex flex-wrap items-center gap-2 break-words">
            {role.name}
            {protectedMark}
          </DialogTitle>
          <DialogDescription>
            {role.protected
              ? t('Application role', 'Peran aplikasi')
              : subtitle}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 overflow-y-auto p-5">{content}</div>
        <DialogFooter className="mx-0 mb-0 shrink-0 border-t px-5 py-4">
          <Button className="min-h-11" onClick={onClose}>
            {t('Done', 'Selesai')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
