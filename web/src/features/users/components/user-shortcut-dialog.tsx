import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { notifyPortal } from '@/components/shared/notify-portal'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogFooter,
} from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { AuthError, useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { authBoundaryIdentity } from '@/features/auth/api/session-state'
import { accessDenied } from '@/features/access-management/api/use-access-list'
import { ApiResponseError } from '@/services/api/client'
import { getUser } from '../api/users-client'
import {
  canRunUserShortcut,
  type UserShortcutAction,
} from '../user-action-availability'
import { UserActionFlow } from './user-action-flow'

/** No detail inspector is mounted. The action only opens on its own fresh,
 * exact account projection; stale cached summaries never authorize a change. */
export function UserShortcutDialog({
  userId,
  action,
  accountId,
  onClose,
}: {
  userId: string
  action: UserShortcutAction
  accountId: string
  onClose: () => void
}) {
  const { t } = useAuthLanguage()
  const session = useSessionIdentity()
  const client = useQueryClient()
  const mayRead =
    session.user?.id === accountId &&
    session.capabilities.includes('users.view')
  const detailQuery = useQuery({
    queryKey: [
      'user-admin',
      accountId,
      'shortcut-detail',
      userId,
      action,
      authBoundaryIdentity(session),
    ],
    queryFn: async ({ signal }) => {
      const result = await getUser(userId, signal)
      if (result.user.id !== userId)
        throw new ApiResponseError('Invalid user detail identity')
      return result
    },
    enabled: mayRead,
    gcTime: 0,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    retry: false,
  })
  const detail =
    detailQuery.isSuccess && detailQuery.isFetchedAfterMount
      ? detailQuery.data
      : null
  const denied =
    !mayRead ||
    accessDenied(detailQuery.error) ||
    (!!detail &&
      !canRunUserShortcut(action, detail, accountId, session.capabilities))
  const [showPending, setShowPending] = useState(false)
  const preparing = !denied && !detail && !detailQuery.isError
  useEffect(() => {
    if (!preparing) return
    const timer = window.setTimeout(() => setShowPending(true), 180)
    return () => window.clearTimeout(timer)
  }, [preparing])

  const reportedDenial = useRef(false)
  useEffect(() => {
    if (!denied || reportedDenial.current) return
    reportedDenial.current = true
    if (mayRead)
      notifyPortal({
        title: t('Action unavailable', 'Tindakan tidak tersedia'),
        description: t(
          'Account state or access has changed. Refresh the directory before trying again.',
          'Status akun atau akses telah berubah. Muat ulang direktori sebelum mencoba kembali.',
        ),
        variant: 'error',
        operationId: 'user-shortcut-action',
      })
    queueMicrotask(onClose)
  }, [denied, onClose, mayRead, t])
  if (denied) return null
  if (detail) {
    return (
      <UserActionFlow
        action={action}
        accountId={accountId}
        detail={detail}
        authorityReady={!detailQuery.isFetching}
        onClose={onClose}
        onSaved={async () => {
          onClose()
          await client.invalidateQueries({
            queryKey: ['user-admin', accountId],
          })
          await client.invalidateQueries({
            queryKey: ['team-admin', accountId],
          })
        }}
      />
    )
  }
  if (!showPending && !detailQuery.isError) return null
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent
        size="lg"
        layout="scroll"
        onCloseAutoFocus={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
      >
        <DialogHeader className="border-b px-5 py-4 pr-14">
          <DialogTitle>
            {detailQuery.isError
              ? t('Could not prepare action', 'Tidak dapat menyiapkan tindakan')
              : t('Preparing action', 'Menyiapkan tindakan')}
          </DialogTitle>
          <DialogDescription>
            {t(
              'Checking the current account and your access.',
              'Memeriksa akun saat ini dan akses Anda.',
            )}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-3">
          {detailQuery.isError ? (
            <AuthError error={detailQuery.error} />
          ) : (
            <div
              role="status"
              aria-live="polite"
              aria-busy="true"
              aria-label={t('Checking account', 'Memeriksa akun')}
              className="space-y-3"
            >
              <Skeleton className="h-5 w-2/5" />
              <Skeleton className="h-14 w-full rounded-lg" />
            </div>
          )}
        </DialogBody>
        <DialogFooter layout="attached">
          <Button variant="outline" onClick={onClose}>
            {t('Cancel', 'Batal')}
          </Button>
          {detailQuery.isError && (
            <Button onClick={() => void detailQuery.refetch()}>
              {t('Try again', 'Coba lagi')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
