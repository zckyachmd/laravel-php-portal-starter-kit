import {
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  Copy,
  LockKeyhole,
  Pencil,
  X,
} from 'lucide-react'
import { useRef } from 'react'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { CollapsibleCard } from '@/components/shared/collapsible-card'
import {
  Dialog,
  DialogContent,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerBody,
} from '@/components/ui/drawer'
import { useIsMobile } from '@/hooks/use-mobile'
import { useAuthLanguage } from '@/features/auth'
import type { PermissionGroup } from '../permission-draft'

export type RoleReadInfo = {
  name: string
  description: string | null
  protected: boolean
  archived: boolean
  assigned_users: number | null
  permissions: string[]
}

export function RoleReadDialog({
  role,
  groups,
  onClose,
  onRestoreFocus,
  onAssignments,
  onEdit,
  onDuplicate,
  onArchive,
  onRestore,
  busy = false,
  teamName,
}: {
  role: RoleReadInfo | null
  groups: PermissionGroup[]
  onClose: () => void
  onRestoreFocus?: () => void
  onAssignments?: () => void
  onEdit?: () => void
  onDuplicate?: () => void
  onArchive?: () => void
  onRestore?: () => void
  busy?: boolean
  teamName?: string
}) {
  const { t } = useAuthLanguage()
  const mobile = useIsMobile()
  const headerRef = useRef<HTMLDivElement>(null)
  const protectedLabel = t('Protected system role', 'Peran sistem dilindungi')
  const protectedMark = role?.protected ? (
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
  const status = role?.protected
    ? t('Protected', 'Dilindungi')
    : role?.archived
      ? t('Archived', 'Diarsipkan')
      : t('Active', 'Aktif')
  const selected = new Set(role?.permissions ?? [])
  const granted = groups
    .map((group) => ({
      ...group,
      permissions: group.permissions.filter((permission) =>
        selected.has(permission.key),
      ),
    }))
    .filter((group) => group.permissions.length)
  const unavailable =
    (role?.permissions.length ?? 0) -
    granted.flatMap((group) => group.permissions).length
  const actions =
    !!role &&
    !role.protected &&
    (role.archived ? !!onRestore : !!(onEdit || onDuplicate || onArchive))
  const footer = !role ? (
    <div
      aria-hidden="true"
      className="grid w-full grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end"
    >
      <Skeleton className="h-11 min-w-0 sm:w-24" />
      <Skeleton className="h-11 min-w-0 sm:w-24" />
      <Skeleton className="col-span-2 h-11 w-full sm:w-28" />
    </div>
  ) : actions ? (
    <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end">
      {!role.archived && onArchive && (
        <Button
          variant="outline"
          className="min-h-11 whitespace-normal text-destructive hover:text-destructive"
          disabled={busy}
          onClick={onArchive}
        >
          <Archive aria-hidden />
          {t('Archive', 'Arsipkan')}
        </Button>
      )}
      {!role.archived && onDuplicate && (
        <Button
          variant="outline"
          className="min-h-11 whitespace-normal"
          disabled={busy}
          onClick={onDuplicate}
        >
          <Copy aria-hidden />
          {t('Duplicate', 'Duplikat')}
        </Button>
      )}
      {!role.archived && onEdit && (
        <Button
          className="col-span-2 min-h-11 whitespace-normal"
          disabled={busy}
          onClick={onEdit}
        >
          <Pencil aria-hidden />
          {t('Edit role', 'Edit peran')}
        </Button>
      )}
      {role.archived && onRestore && (
        <Button
          className="col-span-2 min-h-11 whitespace-normal"
          disabled={busy}
          onClick={onRestore}
        >
          <ArchiveRestore aria-hidden />
          {t('Restore role', 'Pulihkan peran')}
        </Button>
      )}
    </div>
  ) : null
  const heading = (
    <>
      {role ? role.name : t('Role details', 'Detail peran')}
      {protectedMark}
    </>
  )
  const content = !role ? (
    <div
      role="status"
      aria-busy="true"
      aria-label={t('Loading role details', 'Memuat detail peran')}
      className="space-y-4"
    >
      <div aria-hidden="true" className="space-y-4">
        <Skeleton className="h-4 w-3/4" />
        <div className="grid grid-cols-2 divide-x overflow-hidden rounded-lg border">
          {[0, 1].map((i) => (
            <div key={i} className="min-w-0 space-y-2 p-3">
              <Skeleton className="h-3 w-24 max-w-full" />
              <Skeleton className="h-11 w-12 sm:h-8" />
            </div>
          ))}
        </div>
        <div className="space-y-2">
          <Skeleton className="h-4 w-36" />
          <div className="flex min-h-11 items-center justify-between gap-3 rounded-lg border px-3 py-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="size-4" />
          </div>
        </div>
      </div>
    </div>
  ) : (
    <div className="space-y-4">
      {role.description && (
        <p className="break-words text-sm text-muted-foreground">
          {role.description}
        </p>
      )}
      <div className="grid grid-cols-2 divide-x overflow-hidden rounded-lg border">
        <div className="min-w-0 p-3">
          <p className="text-xs text-muted-foreground">
            {!role
              ? t('Loading role details…', 'Memuat detail peran…')
              : teamName
                ? t('Assigned members', 'Anggota ditetapkan')
                : t('Assigned users', 'Pengguna ditetapkan')}
          </p>
          {onAssignments ? (
            <Button
              variant="link"
              className="mt-1 min-h-11 max-w-full justify-start gap-1 px-0 text-lg font-semibold tabular-nums sm:min-h-8"
              onClick={onAssignments}
              aria-label={t('View assignments', 'Lihat penetapan')}
            >
              {role.assigned_users ?? '—'}
              <ArrowUpRight aria-hidden className="size-4 shrink-0" />
            </Button>
          ) : (
            <p className="mt-1 text-lg font-semibold tabular-nums">
              {role.assigned_users ?? '—'}
            </p>
          )}
        </div>
        <div className="min-w-0 p-3">
          <p className="text-xs text-muted-foreground">
            {t('Permissions', 'Izin')}
          </p>
          <p className="mt-1 break-words font-semibold tabular-nums">
            {role.protected ? (
              t('System-managed', 'Dikelola sistem')
            ) : (
              <span className="text-lg">{role.permissions.length}</span>
            )}
          </p>
        </div>
      </div>
      {role.protected ? (
        <Alert className="min-w-0 bg-muted/25">
          <LockKeyhole aria-hidden="true" />
          <AlertTitle>{t('Protected role', 'Peran dilindungi')}</AlertTitle>
          <AlertDescription>
            {t(
              'The application manages this built-in role. It cannot be edited, duplicated or archived.',
              'Aplikasi mengelola peran bawaan ini. Peran tidak dapat diedit, diduplikasi, atau diarsipkan.',
            )}
          </AlertDescription>
        </Alert>
      ) : (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">
            {t('Granted permissions', 'Izin yang diberikan')}
          </h3>
          {granted.length === 0 && !unavailable ? (
            <p className="rounded-lg border p-3 text-sm text-muted-foreground">
              {t('No permissions granted.', 'Belum ada izin yang diberikan.')}
            </p>
          ) : (
            <div className="divide-y rounded-lg border">
              {granted.map((group) => (
                <CollapsibleCard
                  key={group.key}
                  title={t(group.label_en, group.label_id)}
                  trailing={
                    <span className="shrink-0 tabular-nums text-xs text-muted-foreground">
                      {group.permissions.length}
                    </span>
                  }
                  unframed
                  contentClassName="border-t bg-muted/20 px-3 py-2"
                >
                  <ul className="space-y-1.5 text-sm">
                    {group.permissions.map((permission) => (
                      <li className="break-words" key={permission.key}>
                        {t(permission.label_en, permission.label_id)}
                      </li>
                    ))}
                  </ul>
                </CollapsibleCard>
              ))}
              {unavailable > 0 && (
                <p className="p-3 text-xs text-muted-foreground">
                  {unavailable}{' '}
                  {t(
                    'permissions are not in the current catalogue.',
                    'izin tidak terdapat dalam katalog saat ini.',
                  )}
                </p>
              )}
            </div>
          )}
        </section>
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
        <DrawerContent
          showHandle={false}
          onCloseAutoFocus={(event) => {
            if (onRestoreFocus) {
              event.preventDefault()
              onRestoreFocus()
            }
          }}
        >
          <DrawerHeader className="shrink-0 border-b text-left!">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-1">
                <DrawerTitle className="flex flex-wrap items-center gap-2 break-words">
                  {heading}
                </DrawerTitle>
                <DrawerDescription className="flex flex-wrap items-center gap-2">
                  {!role
                    ? t('Loading role details…', 'Memuat detail peran…')
                    : teamName
                      ? t('Team role', 'Peran tim') + ' · ' + teamName
                      : t('Application role', 'Peran aplikasi')}
                  {role ? (
                    <Badge
                      variant="outline"
                      className={
                        !role.archived && !role.protected
                          ? 'bg-success-surface text-success'
                          : ''
                      }
                    >
                      {status}
                    </Badge>
                  ) : (
                    <span
                      data-slot="skeleton"
                      aria-hidden="true"
                      className="inline-block h-5 w-12 animate-pulse rounded-md bg-muted-foreground/18 motion-reduce:animate-none"
                    />
                  )}
                </DrawerDescription>
              </div>
              <DrawerClose asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11 shrink-0"
                  aria-label={t('Close', 'Tutup')}
                >
                  <X aria-hidden />
                </Button>
              </DrawerClose>
            </div>
          </DrawerHeader>
          <DrawerBody className="py-4">{content}</DrawerBody>
          {footer && <DrawerFooter className="border-t">{footer}</DrawerFooter>}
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
        size="lg"
        showCloseButton={false}
        layout="scroll"
        onCloseAutoFocus={(event) => {
          if (onRestoreFocus) {
            event.preventDefault()
            onRestoreFocus()
          }
        }}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          headerRef.current?.focus({ preventScroll: true })
        }}
      >
        <DialogHeader
          ref={headerRef}
          tabIndex={-1}
          className="relative border-b px-5 py-4 pr-14 outline-none"
        >
          <DialogTitle className="flex flex-wrap items-center gap-2 break-words">
            {heading}
          </DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-2">
            {!role
              ? t('Loading role details…', 'Memuat detail peran…')
              : teamName
                ? t('Team role', 'Peran tim') + ' · ' + teamName
                : t('Application role', 'Peran aplikasi')}
            {role ? (
              <Badge
                variant="outline"
                className={
                  !role.archived && !role.protected
                    ? 'bg-success-surface text-success'
                    : ''
                }
              >
                {status}
              </Badge>
            ) : (
              <span
                data-slot="skeleton"
                aria-hidden="true"
                className="inline-block h-5 w-12 animate-pulse rounded-md bg-muted-foreground/18 motion-reduce:animate-none"
              />
            )}
          </DialogDescription>
          <DialogClose asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className="absolute top-3 right-3"
              aria-label={t('Close', 'Tutup')}
            >
              <X aria-hidden />
            </Button>
          </DialogClose>
        </DialogHeader>
        <div className="min-h-0 overflow-y-auto p-5">{content}</div>
        {footer && (
          <DialogFooter className="mx-0 mb-0 shrink-0 border-t px-5 py-4">
            {footer}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}
