import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, RefreshCw } from 'lucide-react'
import {
  AuthHeading,
  AuthError,
  WorkingButton,
  SignOutButton,
  useAuthAction,
  useAuthLanguage,
  useSessionIdentity,
  useSessionRefresh,
} from '@/features/auth'
import { PortalErrorPanel } from '@/components/shared/portal-error-panel'
import { AuthContent } from '@/features/auth/components/auth-layout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Skeleton } from '@/components/ui/skeleton'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Card, CardContent } from '@/components/ui/card'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { SearchableOptionSelect } from '@/components/shared/option-select'
import { notifyPortal } from '@/components/shared/notify-portal'
import { ApiHttpError } from '@/services/api/client'
import type { AccessRequestRecord } from '@/services/api/generated/accessRequestRecord'
import {
  cancelAccessRequest,
  createAccessRequest,
} from '../api/access-request-client'
import {
  accessRequestKey,
  useOwnRequest,
  useRequestTargets,
} from '../api/use-access-request'

function requestLabel(
  item: AccessRequestRecord,
  t: (en: string, id: string) => string,
) {
  return item.scope === 'app'
    ? t('Application access', 'Akses aplikasi')
    : (item.team_name ?? t('Team access', 'Akses tim'))
}

export function AccessRequestPanel({
  restricted,
  timezone,
  invitationAction,
}: {
  restricted: boolean
  timezone: string
  invitationAction?: ReactNode
}) {
  const { t, language } = useAuthLanguage()
  const session = useSessionIdentity()
  const user = session.user
  const id = user?.id ?? ''
  const own = useOwnRequest(id, true, true)
  const targets = useRequestTargets(id)
  const action = useAuthAction()
  const refresh = useSessionRefresh()
  const client = useQueryClient()
  const [reason, setReason] = useState('')
  const [team, setTeam] = useState('')
  const [reapply, setReapply] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [refreshError, setRefreshError] = useState<unknown>(null)
  const refreshAttempt = useRef('')
  const reasonId = useId()
  const item = own.data?.request
  const pending = item?.state === 'pending'
  const granted = item?.state === 'approved' || item?.state === 'superseded'
  const allowedScope = restricted
    ? (targets.data?.scope ?? item?.scope)
    : 'team'
  const teamRequest = allowedScope === 'team'
  const available = !targets.isError && targets.data?.scope === allowedScope
  const mayRequest =
    available && (!teamRequest || (targets.data?.teams.length ?? 0) > 0)
  const visibleRequest = item?.scope === allowedScope ? item : null
  const showForm = !pending && mayRequest && (!visibleRequest || reapply)
  const unavailable =
    targets.error instanceof ApiHttpError && targets.error.status === 403

  // Approval is not assumed to confer a usable session. Ask the real auth gate
  // once, then let its routing state decide whether any additional step is needed.
  useEffect(() => {
    if (!restricted || !granted || item?.scope !== allowedScope) return
    const key = item.id + ':' + item.version
    if (refreshAttempt.current === key) return
    refreshAttempt.current = key
    void refresh().catch(setRefreshError)
  }, [restricted, granted, item, allowedScope, refresh])

  async function reload() {
    await own.refetch({ throwOnError: true })
    if (unavailable) {
      if (restricted) await refresh()
    } else {
      await targets.refetch({ throwOnError: true })
      if (restricted) await refresh()
    }
  }

  async function checkAccess() {
    await refresh()
  }

  function notify(title: string) {
    notifyPortal({
      operationId: 'access-request',
      title,
      variant: 'success',
      dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
    })
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (
      !showForm ||
      (teamRequest && !targets.data?.teams.some((option) => option.id === team))
    )
      return
    void action.run(
      async () => {
        const result = await createAccessRequest(id, {
          team_id: teamRequest ? team : null,
          reason: reason.trim() || null,
        })
        client.setQueryData(accessRequestKey(id), result)
        setReapply(false)
        setReason('')
        setTeam('')
        notify(t('Access request submitted', 'Permintaan akses diajukan'))
      },
      () => {
        // A lost response may mean the mutation succeeded; inspect the
        // server-owned pending record before offering another submission.
        void own.refetch()
      },
    )
  }

  function cancel() {
    if (!item || !pending) return
    void action.run(
      async () => {
        const result = await cancelAccessRequest(id, item.id, {
          version: item.version,
        })
        client.setQueryData(accessRequestKey(id), result)
        setCancelOpen(false)
        setReapply(false)
        notify(t('Access request cancelled', 'Permintaan akses dibatalkan'))
      },
      () => void own.refetch(),
    )
  }

  const neutralUnavailable =
    restricted &&
    !pending &&
    !mayRequest &&
    !own.isPending &&
    !targets.isPending &&
    !visibleRequest &&
    (unavailable || (teamRequest && available))
  const title = neutralUnavailable
    ? t('Workspace unavailable', 'Ruang kerja tidak tersedia')
    : pending
      ? t('Access requested', 'Akses diajukan')
      : item?.state === 'rejected' && !reapply
        ? t('Request not approved', 'Permintaan tidak disetujui')
        : granted && !reapply
          ? t('Access updated', 'Akses diperbarui')
          : unavailable
            ? restricted
              ? t('Workspace access required', 'Akses ruang kerja diperlukan')
              : t(
                  'Team requests unavailable',
                  'Permintaan akses tim tidak tersedia',
                )
            : restricted && !teamRequest
              ? t('Request access', 'Ajukan akses')
              : t('Request team access', 'Ajukan akses tim')
  const description = neutralUnavailable
    ? t(
        'Your current account cannot open a workspace. Check your access again or contact your administrator.',
        'Akun Anda belum dapat membuka ruang kerja. Periksa akses kembali atau hubungi administrator.',
      )
    : pending
      ? t(
          'Your request is awaiting review.',
          'Permintaan Anda menunggu peninjauan.',
        )
      : item?.state === 'rejected' && !reapply
        ? t(
            'You may submit another request when eligible.',
            'Anda dapat mengajukan permintaan baru jika memenuhi syarat.',
          )
        : granted && !reapply
          ? t(
              'Review your current access before continuing.',
              'Periksa akses Anda saat ini sebelum melanjutkan.',
            )
          : unavailable
            ? restricted
              ? t(
                  'Your identity is verified, but application access has not been granted. Contact your administrator.',
                  'Identitas Anda terverifikasi, tetapi akses aplikasi belum diberikan. Hubungi administrator.',
                )
              : t(
                  'Your account cannot access the team directory. Contact your administrator if you need access.',
                  'Akun Anda tidak dapat mengakses direktori tim. Hubungi administrator jika Anda memerlukan akses.',
                )
            : restricted && !teamRequest
              ? t(
                  'Ask an administrator for access to this workspace.',
                  'Ajukan akses ruang kerja kepada administrator.',
                )
              : t(
                  'Choose an available team. A team administrator will review your request.',
                  'Pilih tim yang tersedia. Administrator tim akan meninjau permintaan Anda.',
                )
  const statusLabels = {
    pending: t('Pending', 'Menunggu'),
    approved: t('Approved', 'Disetujui'),
    rejected: t('Not approved', 'Tidak disetujui'),
    cancelled: t('Cancelled', 'Dibatalkan'),
    superseded: t('Access updated', 'Akses diperbarui'),
  }
  const heading = restricted ? (
    <AuthHeading
      title={
        invitationAction ? t('Access required', 'Akses diperlukan') : title
      }
      description={
        invitationAction
          ? t(
              'Your verified account is ready. Choose how to get access.',
              'Akun terverifikasi Anda siap. Pilih cara untuk mendapatkan akses.',
            )
          : description
      }
    />
  ) : (
    <div className="space-y-1">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
        {title}
      </h1>
      <p className="text-sm text-muted-foreground">{description}</p>
    </div>
  )

  const content = (
    <div className="min-w-0 space-y-4">
      {restricted &&
        !invitationAction &&
        user &&
        (teamRequest || (!pending && !visibleRequest && !unavailable)) && (
          <div className="flex items-center gap-3 rounded-lg border bg-muted/25 p-3">
            <Avatar className="size-10 shrink-0">
              <AvatarFallback>
                {user.name
                  .trim()
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((word) => word[0]?.toUpperCase())
                  .join('') || '?'}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <p className="min-w-0 break-words text-sm font-medium">
                  {user.name}
                </p>
                <Badge variant="outline">
                  <CheckCircle2 aria-hidden="true" />
                  {t('Verified', 'Terverifikasi')}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                {user.email}
              </p>
            </div>
          </div>
        )}
      {(own.isPending || (targets.isPending && !item)) && (
        <div
          role="status"
          aria-label={t(
            'Checking request status',
            'Memeriksa status permintaan',
          )}
          className="space-y-3"
        >
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      )}
      <AuthError
        error={
          (cancelOpen ? null : action.error) ??
          refreshError ??
          (own.isError ? own.error : null) ??
          (!unavailable && targets.isError ? targets.error : null)
        }
      />
      {!pending && (own.isError || (!unavailable && targets.isError)) && (
        <WorkingButton
          className="w-full"
          busy={action.busy}
          variant="outline"
          onClick={() => void action.run(reload)}
        >
          <RefreshCw aria-hidden="true" />
          {t('Refresh status', 'Perbarui status')}
        </WorkingButton>
      )}
      {!own.isPending && visibleRequest && !reapply && (
        <div
          className="space-y-3 rounded-lg border bg-muted/25 p-4"
          aria-live="polite"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge
              variant={
                visibleRequest.state === 'rejected' ? 'destructive' : 'outline'
              }
            >
              {statusLabels[visibleRequest.state]}
            </Badge>
            {pending && (
              <span className="text-xs text-muted-foreground">
                {own.isFetching
                  ? t('Checking…', 'Memeriksa…')
                  : t(
                      'Status refreshes automatically',
                      'Status diperbarui otomatis',
                    )}
              </span>
            )}
          </div>
          <dl className="grid gap-3 text-sm">
            <div className="min-w-0">
              <dt className="text-xs text-muted-foreground">
                {t('Requested access', 'Akses yang diajukan')}
              </dt>
              <dd className="break-words font-medium">
                {requestLabel(visibleRequest, t)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">
                {t('Submitted', 'Diajukan')}
              </dt>
              <dd className="text-sm">
                {new Intl.DateTimeFormat(
                  language === 'id' ? 'id-ID' : 'en-GB',
                  {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                    timeZone: timezone,
                  },
                ).format(new Date(visibleRequest.created_at))}
              </dd>
            </div>
            {visibleRequest.state === 'approved' &&
              visibleRequest.role_name && (
                <div>
                  <dt className="text-xs text-muted-foreground">
                    {t('Assigned role', 'Peran yang diberikan')}
                  </dt>
                  <dd className="break-words font-medium">
                    {visibleRequest.role_name}
                  </dd>
                </div>
              )}
          </dl>
        </div>
      )}
      {showForm && !own.isError && !own.isPending && (
        <form className="space-y-4" onSubmit={submit}>
          {teamRequest && (
            <SearchableOptionSelect
              label={t('Team', 'Tim')}
              value={team}
              onChange={setTeam}
              options={(targets.data?.teams ?? []).map((option) => ({
                value: option.id,
                label: option.name,
              }))}
              disabled={action.busy}
              responsiveSheet
              messages={{
                select: t('Select a team', 'Pilih tim'),
                search: t('Search teams…', 'Cari tim…'),
                clear: t('Clear', 'Hapus pilihan'),
                clearSearch: t('Clear search', 'Hapus pencarian'),
                current: t('Current selection', 'Pilihan aktif'),
                empty: t('No matching teams', 'Tidak ada tim yang cocok'),
                count: (count) =>
                  t(count + ' team' + (count === 1 ? '' : 's'), count + ' tim'),
              }}
            />
          )}
          <div className="space-y-2">
            <Label htmlFor={reasonId}>
              {t('Message (optional)', 'Pesan (opsional)')}
            </Label>
            <Textarea
              id={reasonId}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              disabled={action.busy}
              maxLength={500}
              rows={3}
            />
          </div>
          <WorkingButton
            busy={action.busy}
            type="submit"
            className="w-full"
            disabled={
              teamRequest &&
              !targets.data?.teams.some((option) => option.id === team)
            }
          >
            {t('Request access', 'Ajukan akses')}
          </WorkingButton>
          {restricted && teamRequest && (
            <p className="text-xs text-muted-foreground">
              {t(
                'Access remains restricted until an eligible team administrator grants your membership.',
                'Akses tetap dibatasi hingga admin tim yang berwenang memberikan keanggotaan.',
              )}
            </p>
          )}
          {reapply && visibleRequest && (
            <Button
              type="button"
              variant="ghost"
              className="w-full"
              disabled={action.busy}
              onClick={() => setReapply(false)}
            >
              {t('Back to request status', 'Kembali ke status permintaan')}
            </Button>
          )}
        </form>
      )}
      {pending && visibleRequest && (
        <div className="space-y-2">
          <WorkingButton
            busy={action.busy}
            className="w-full"
            onClick={() => void action.run(reload)}
          >
            {t('Refresh status', 'Perbarui status')}
          </WorkingButton>
          <Button
            variant="outline"
            className="w-full"
            disabled={action.busy || own.isError}
            onClick={() => setCancelOpen(true)}
          >
            {t('Cancel request', 'Batalkan permintaan')}
          </Button>
        </div>
      )}
      {!pending && visibleRequest && !reapply && mayRequest && (
        <Button
          className="w-full"
          disabled={action.busy || own.isError}
          onClick={() => {
            setReason('')
            setTeam('')
            setReapply(true)
            action.clear()
          }}
        >
          {t('Submit a new request', 'Ajukan permintaan baru')}
        </Button>
      )}
      {!neutralUnavailable &&
        !pending &&
        !mayRequest &&
        !targets.isPending &&
        !own.isPending &&
        !targets.isError && (
          <p className="text-sm text-muted-foreground">
            {restricted
              ? t(
                  'Request submission is not available. Contact your administrator.',
                  'Pengajuan permintaan tidak tersedia. Hubungi administrator.',
                )
              : t(
                  'No additional teams are currently available to request.',
                  'Tidak ada tim tambahan yang tersedia untuk diajukan saat ini.',
                )}
          </p>
        )}
      {restricted && !pending && !showForm && (
        <WorkingButton
          className="w-full"
          busy={action.busy}
          variant={unavailable ? 'default' : 'outline'}
          onClick={() => void action.run(checkAccess)}
        >
          {t('Check access again', 'Periksa akses kembali')}
        </WorkingButton>
      )}
      {restricted && (
        <div className="flex justify-center">
          <SignOutButton />
        </div>
      )}
      <AlertDialog
        open={cancelOpen}
        onOpenChange={(open) => {
          if (!action.busy) setCancelOpen(open)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('Cancel this request?', 'Batalkan permintaan ini?')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t(
                'You may submit another request when eligible.',
                'Anda dapat mengajukan permintaan baru jika memenuhi syarat.',
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AuthError error={cancelOpen ? action.error : null} />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={action.busy}>
              {t('Keep request', 'Pertahankan permintaan')}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={action.busy}
              onClick={(event) => {
                event.preventDefault()
                cancel()
              }}
            >
              {t('Cancel request', 'Batalkan permintaan')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )

  if (neutralUnavailable)
    return (
      <main className="flex flex-1 items-center justify-center px-4">
        <PortalErrorPanel
          code="access"
          codeLabel={t('Access unavailable', 'Akses tidak tersedia')}
          standalone
          title={title}
          description={description}
          actions={
            <>
              <WorkingButton
                busy={action.busy}
                onClick={() => void action.run(checkAccess)}
              >
                {t('Check access again', 'Periksa akses kembali')}
              </WorkingButton>
              {invitationAction}
              <SignOutButton />
              <AuthError error={action.error ?? refreshError} />
            </>
          }
        />
      </main>
    )
  if (restricted)
    return (
      <AuthContent gate>
        {heading}
        {invitationAction}
        {invitationAction ? (
          <Card className="min-w-0 gap-2 py-4 shadow-sm">
            <CardContent className="space-y-3 px-4">
              <div className="space-y-1">
                <h2 className="text-base font-semibold">{title}</h2>
                <p className="text-xs text-muted-foreground">{description}</p>
              </div>
              {content}
            </CardContent>
          </Card>
        ) : (
          content
        )}
      </AuthContent>
    )
  return (
    <div className="min-w-0 space-y-5">
      {heading}
      <Card className="max-w-lg">
        <CardContent className="p-5 sm:p-6">{content}</CardContent>
      </Card>
    </div>
  )
}
