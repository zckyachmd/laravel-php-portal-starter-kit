import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  Hash,
  Lock,
  Mail,
  Search,
  UsersRound,
  X,
} from 'lucide-react'
import { notifyPortal } from '@/components/shared/notify-portal'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuthLanguage } from '@/features/auth'
import { useIsMobile } from '@/hooks/use-mobile'
import { ApiHttpError } from '@/services/api/client'
import { chatInitials } from '../chat-presentation'
import {
  lifecycleActions,
  type ChatSpaceKind,
  type LifecycleSpace,
} from '../chat-space-lifecycle-state'
import {
  changeSpace,
  changeSpaceInvitation,
  changeSpaceMember,
  getDiscoverableChannels,
  getIncomingSpaceInvitations,
  getSpaceInviteRecipients,
  getSpaceMembers,
  joinDiscoveredChannel,
  respondSpaceInvitation,
} from '../api/chat-space-client'

export type ChatSpaceLifecycleProps = {
  team: string
  authorityKey: string
  entry?: LifecycleSpace
  canViewChannels: boolean
  canViewGroups: boolean
  onRefresh: () => void
  onSelect: (id: string, kind: ChatSpaceKind) => void
  disabled: boolean
}

type Panel = 'browse' | 'invitations' | 'members'
type Confirm = {
  title: string
  description: string
  label: string
  destructive: boolean
  snapshot: number
  scope: 'roster' | 'recipients'
  run: (signal: AbortSignal) => Promise<void>
  closeOnSuccess?: boolean
}

export function ChatSpaceLifecycle(props: ChatSpaceLifecycleProps) {
  const entry = props.entry
  // New scope, account, epoch or authority discards every previously open dialog and its state.
  return (
    <AdmittedLifecycle
      key={[
        props.authorityKey,
        props.team,
        entry?.id,
        entry?.epoch,
        entry?.role,
        entry?.canManage,
        props.canViewChannels,
        props.canViewGroups,
        props.disabled,
      ].join(':')}
      {...props}
    />
  )
}

function AdmittedLifecycle({
  team,
  authorityKey,
  entry,
  canViewChannels,
  canViewGroups,
  onRefresh,
  onSelect,
  disabled,
}: ChatSpaceLifecycleProps) {
  const { t, language } = useAuthLanguage()
  const mobile = useIsMobile()
  const queryClient = useQueryClient()
  const [panel, setPanel] = useState<Panel | null>(null)
  const [memberView, setMemberView] = useState<'roster' | 'recipients'>(
    'roster',
  )
  const [query, setQuery] = useState('')
  const [recipientSearch, setRecipientSearch] = useState('')
  const [page, setPage] = useState(1)
  const [renaming, setRenaming] = useState(false)
  const [newName, setNewName] = useState('')
  const [confirmation, setConfirmation] = useState<Confirm | null>(null)
  const [busy, setBusy] = useState(false)
  const current = useRef<AbortController | null>(null)
  const mounted = useRef(false)
  const trigger = useRef<HTMLElement | null>(null)
  const actions = lifecycleActions(entry)
  const entryId = entry?.id
  const prefix = ['chat-space-lifecycle', authorityKey, team] as const
  useLayoutEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      current.current?.abort()
    }
  }, [])
  useEffect(() => {
    if (panel !== 'members' || memberView !== 'recipients') return
    const timeout = window.setTimeout(() => {
      setRecipientSearch(query.trim())
      setPage(1)
    }, 280)
    return () => clearTimeout(timeout)
  }, [panel, memberView, query])
  const browse = useQuery({
    queryKey: [...prefix, 'browse'],
    queryFn: ({ signal }) => getDiscoverableChannels(team, signal),
    enabled: !disabled && panel === 'browse' && canViewChannels,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  const channelInvites = useQuery({
    queryKey: [...prefix, 'incoming', 'channel'],
    queryFn: ({ signal }) =>
      getIncomingSpaceInvitations(team, 'channel', signal),
    enabled: !disabled && panel === 'invitations' && canViewChannels,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  const groupInvites = useQuery({
    queryKey: [...prefix, 'incoming', 'private_group'],
    queryFn: ({ signal }) =>
      getIncomingSpaceInvitations(team, 'private_group', signal),
    enabled: !disabled && panel === 'invitations' && canViewGroups,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  const members = useQuery({
    queryKey: [...prefix, 'members', entryId, entry?.epoch, entry?.roster],
    queryFn: ({ signal }) => getSpaceMembers(team, entry!, signal),
    enabled:
      !disabled &&
      panel === 'members' &&
      actions.members &&
      memberView === 'roster',
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  const recipients = useQuery({
    queryKey: [
      ...prefix,
      'recipients',
      entryId,
      entry?.epoch,
      entry?.roster,
      recipientSearch,
      page,
    ],
    queryFn: ({ signal }) =>
      getSpaceInviteRecipients(team, entry!, recipientSearch, page, signal),
    enabled:
      !disabled &&
      panel === 'members' &&
      actions.invite &&
      memberView === 'recipients',
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
  // Never render prior private data while a new authorization-sensitive read is in flight or has failed.
  const roster =
    members.isSuccess && !members.isFetching ? members.data : undefined
  const candidate =
    recipients.isSuccess &&
    !recipients.isFetching &&
    query.trim() === recipientSearch
      ? recipients.data
      : undefined
  const own = roster?.data.find(
    (r) =>
      r.own &&
      r.id === entry?.participantId &&
      r.epoch === entry?.epoch &&
      r.role === entry?.role,
  )
  const canManage = actions.manage && !!own
  const actionDisabled = disabled || busy

  function reset() {
    setPanel(null)
    setConfirmation(null)
    setRenaming(false)
    setQuery('')
    setRecipientSearch('')
    setPage(1)
    setMemberView('roster')
    void queryClient.cancelQueries({ queryKey: prefix })
    queryClient.removeQueries({ queryKey: prefix })
  }
  function open(next: Panel, node: HTMLElement) {
    if (actionDisabled) return
    trigger.current = node
    setQuery('')
    setRecipientSearch('')
    setPage(1)
    setMemberView('roster')
    setConfirmation(null)
    setRenaming(false)
    setPanel(next)
  }
  async function run(
    operation: (signal: AbortSignal) => Promise<void>,
    closeOnSuccess = false,
  ) {
    if (actionDisabled || current.current) return
    const controller = new AbortController()
    current.current = controller
    setBusy(true)
    let timedOut = false
    const timeout = window.setTimeout(() => {
      timedOut = true
      controller.abort()
    }, 15000)
    try {
      await operation(controller.signal)
      if (controller.signal.aborted || !mounted.current) return
      setConfirmation(null)
      setRenaming(false)
      if (closeOnSuccess) reset()
      notifyPortal({
        variant: 'success',
        title: t('Chat updated', 'Chat diperbarui'),
        operationId: 'chat.space.lifecycle',
      })
    } catch (error) {
      if (mounted.current && (!controller.signal.aborted || timedOut)) {
        setConfirmation(null)
        setRenaming(false)
        if (
          error instanceof ApiHttpError &&
          [401, 403, 404, 409].includes(error.status)
        ) {
          reset()
          notifyPortal({
            variant: 'error',
            operationId: 'chat.space.lifecycle',
            title: t(
              'Chat access or membership changed. Open it again.',
              'Akses atau keanggotaan chat berubah. Buka kembali.',
            ),
          })
        } else {
          notifyPortal({
            variant: 'error',
            operationId: 'chat.space.lifecycle',
            title: t(
              'Could not confirm the change. Refresh before trying again.',
              'Perubahan belum dapat dipastikan. Muat ulang sebelum mencoba lagi.',
            ),
          })
        }
      }
    } finally {
      clearTimeout(timeout)
      if (current.current === controller) {
        current.current = null
        if (mounted.current) {
          setBusy(false)
          // Always reconcile with the server; a timed-out write may have committed.
          void queryClient.invalidateQueries({ queryKey: prefix })
          onRefresh()
        }
      }
    }
  }
  function confirm(action: Confirm) {
    if (!actionDisabled) {
      setRenaming(false)
      setConfirmation(action)
    }
  }
  function select(id: string, kind: ChatSpaceKind) {
    reset()
    onSelect(id, kind)
  }
  const title =
    panel === 'browse'
      ? t('Browse channels', 'Jelajahi kanal')
      : panel === 'invitations'
        ? t('Invitations', 'Undangan')
        : t('Members', 'Anggota')
  const allowedPanel =
    !disabled &&
    ((panel === 'browse' && canViewChannels) ||
      (panel === 'invitations' && (canViewChannels || canViewGroups)) ||
      (panel === 'members' && actions.members))
  const confirmationReady =
    !!confirmation &&
    (confirmation.scope === 'roster'
      ? roster?.roster === confirmation.snapshot && !!own
      : candidate?.roster === confirmation.snapshot && actions.invite)
  const openInvites = [
    ...(canViewChannels
      ? [
          {
            kind: 'channel' as const,
            label: t('Private channels', 'Kanal privat'),
            result: channelInvites,
          },
        ]
      : []),
    ...(canViewGroups
      ? [
          {
            kind: 'private_group' as const,
            label: t('Private groups', 'Grup privat'),
            result: groupInvites,
          },
        ]
      : []),
  ]
  if (!canViewChannels && !canViewGroups && !actions.members) return null
  return (
    <>
      <div
        data-chat-space-lifecycle
        className="flex shrink-0 items-center gap-0.5"
      >
        {canViewChannels && (
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-11 shrink-0"
            title={t('Channels', 'Kanal')}
            aria-label={t('Channels', 'Kanal')}
            disabled={actionDisabled}
            onClick={(e) => open('browse', e.currentTarget)}
          >
            <Hash aria-hidden className="size-4" />
          </Button>
        )}
        {(canViewChannels || canViewGroups) && (
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-11 shrink-0"
            title={t('Invitations', 'Undangan')}
            aria-label={t('Invitations', 'Undangan')}
            disabled={actionDisabled}
            onClick={(e) => open('invitations', e.currentTarget)}
          >
            <Mail aria-hidden className="size-4" />
          </Button>
        )}
        {actions.members && (
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-11 shrink-0"
            title={t('Members', 'Anggota')}
            aria-label={t('Members', 'Anggota')}
            disabled={actionDisabled}
            onClick={(e) => open('members', e.currentTarget)}
          >
            <UsersRound aria-hidden className="size-4" />
          </Button>
        )}
      </div>
      {allowedPanel && (
        <Dialog
          open
          onOpenChange={(next) => {
            if (!next && !busy) reset()
          }}
        >
          <DialogContent
            size={mobile ? 'full' : 'lg'}
            layout="scroll"
            showCloseButton={false}
            onEscapeKeyDown={(event) => {
              if (busy) event.preventDefault()
              else if (confirmation) {
                event.preventDefault()
                setConfirmation(null)
              } else if (renaming) {
                event.preventDefault()
                setRenaming(false)
              } else if (memberView === 'recipients') {
                event.preventDefault()
                setMemberView('roster')
              }
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault()
              if (trigger.current?.isConnected)
                trigger.current.focus({ preventScroll: true })
            }}
          >
            <DialogHeader className="flex shrink-0 flex-row items-start justify-between gap-3 border-b p-4 md:px-5">
              <div className="min-w-0 space-y-1">
                <DialogTitle>{title}</DialogTitle>
                <DialogDescription className="break-words">
                  {panel === 'browse'
                    ? t(
                        'Find team-visible channels. Private rooms are invitation-only.',
                        'Temukan kanal yang tersedia bagi tim. Ruang privat hanya melalui undangan.',
                      )
                    : panel === 'invitations'
                      ? t(
                          'Only invitations sent to you in this team.',
                          'Hanya undangan untuk Anda di tim ini.',
                        )
                      : entry?.name}
                </DialogDescription>
              </div>
              <DialogClose asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="shrink-0 max-md:min-h-11 max-md:min-w-11"
                  aria-label={t('Close', 'Tutup')}
                  disabled={busy}
                >
                  <X aria-hidden className="size-4" />
                </Button>
              </DialogClose>
            </DialogHeader>
            <DialogBody className="space-y-4 max-md:[&_button]:min-h-11">
              {confirmation ? (
                <div className="space-y-4 rounded-lg border p-4">
                  <div className="space-y-1.5">
                    <h3 className="text-base font-semibold break-words">
                      {confirmation.title}
                    </h3>
                    <p className="text-sm text-muted-foreground break-words">
                      {confirmation.description}
                    </p>
                  </div>
                  {!confirmationReady && (
                    <p role="status" className="text-xs text-muted-foreground">
                      {t(
                        'Membership changed. Return to the list to review the latest state.',
                        'Keanggotaan berubah. Kembali ke daftar untuk melihat kondisi terbaru.',
                      )}
                    </p>
                  )}
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={() => setConfirmation(null)}
                    >
                      {t('Cancel', 'Batal')}
                    </Button>
                    <Button
                      type="button"
                      variant={
                        confirmation.destructive ? 'destructive' : 'default'
                      }
                      disabled={actionDisabled || !confirmationReady}
                      onClick={() =>
                        void run(confirmation.run, confirmation.closeOnSuccess)
                      }
                    >
                      {confirmation.label}
                    </Button>
                  </div>
                </div>
              ) : panel === 'browse' ? (
                <>
                  <div className="relative">
                    <Search
                      aria-hidden
                      className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                    />
                    <Input
                      className="pl-9"
                      type="search"
                      value={query}
                      maxLength={100}
                      aria-label={t(
                        'Search available channels',
                        'Cari kanal yang tersedia',
                      )}
                      placeholder={t('Search channels', 'Cari kanal')}
                      onChange={(e) => setQuery(e.currentTarget.value)}
                    />
                  </div>
                  {browse.isFetching ? (
                    <LoadingRows />
                  ) : browse.isError ? (
                    <RetryPanel onRetry={() => void browse.refetch()} />
                  ) : browse.data ? (
                    <div className="divide-y rounded-lg border">
                      {browse.data
                        .filter((row) =>
                          row.name
                            .toLocaleLowerCase()
                            .includes(query.trim().toLocaleLowerCase()),
                        )
                        .map((row) => (
                          <div
                            key={row.id}
                            className="flex min-h-16 min-w-0 items-center gap-3 px-3 py-2.5"
                          >
                            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                              <Hash aria-hidden className="size-4" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="break-words text-sm font-medium">
                                {row.name}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {t('Team channel', 'Kanal tim')}
                              </p>
                            </div>
                            {row.participantId && !row.requiresReadmission ? (
                              <>
                                <Badge
                                  variant="secondary"
                                  className="max-[380px]:hidden"
                                >
                                  {t('Joined', 'Bergabung')}
                                </Badge>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={actionDisabled}
                                  onClick={() => select(row.id, row.kind)}
                                >
                                  {t('Open', 'Buka')}
                                </Button>
                              </>
                            ) : row.canJoin ? (
                              <Button
                                type="button"
                                size="sm"
                                disabled={actionDisabled}
                                onClick={() =>
                                  void run(async (signal) => {
                                    const joined = await joinDiscoveredChannel(
                                      team,
                                      row,
                                      signal,
                                    )
                                    if (!signal.aborted)
                                      onSelect(joined.id, row.kind)
                                  }, true)
                                }
                              >
                                {t('Join', 'Gabung')}
                              </Button>
                            ) : row.canReadmit ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={actionDisabled}
                                onClick={() => select(row.id, row.kind)}
                              >
                                {t('Review access', 'Tinjau akses')}
                              </Button>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                {t('Unavailable', 'Tidak tersedia')}
                              </span>
                            )}
                          </div>
                        ))}
                      {!browse.data.some((row) =>
                        row.name
                          .toLocaleLowerCase()
                          .includes(query.trim().toLocaleLowerCase()),
                      ) && (
                        <EmptyState
                          icon={<Hash aria-hidden className="size-5" />}
                          text={
                            query
                              ? t(
                                  'No matching channels',
                                  'Tidak ada kanal yang cocok',
                                )
                              : t(
                                  'No discoverable channels',
                                  'Belum ada kanal yang tersedia',
                                )
                          }
                        />
                      )}
                    </div>
                  ) : null}
                </>
              ) : panel === 'invitations' ? (
                <div className="space-y-4">
                  {openInvites.map(({ kind, label, result }) => (
                    <section key={kind} className="space-y-2">
                      <h3 className="text-xs font-semibold text-muted-foreground">
                        {label}
                      </h3>
                      {result.isFetching ? (
                        <LoadingRows />
                      ) : result.isError ? (
                        <RetryPanel onRetry={() => void result.refetch()} />
                      ) : result.data?.length ? (
                        <div className="divide-y rounded-lg border">
                          {result.data.map((invite) => (
                            <div
                              key={invite.id}
                              className="flex min-w-0 flex-wrap items-center gap-2 p-3"
                            >
                              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted">
                                <Lock aria-hidden className="size-4" />
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="break-words font-medium">
                                  {invite.name}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {t('Expires', 'Berakhir')}{' '}
                                  {new Intl.DateTimeFormat(
                                    language === 'id' ? 'id-ID' : 'en-GB',
                                    { dateStyle: 'medium', timeStyle: 'short' },
                                  ).format(new Date(invite.expiresAt))}
                                </p>
                              </div>
                              <div className="ml-auto flex shrink-0 flex-wrap gap-2">
                                <Button
                                  size="sm"
                                  type="button"
                                  variant="outline"
                                  disabled={actionDisabled}
                                  onClick={() =>
                                    void run(async (signal) => {
                                      await respondSpaceInvitation(
                                        team,
                                        invite,
                                        'decline',
                                        signal,
                                      )
                                    })
                                  }
                                >
                                  {t('Decline', 'Tolak')}
                                </Button>
                                <Button
                                  size="sm"
                                  type="button"
                                  disabled={actionDisabled}
                                  onClick={() =>
                                    void run(async (signal) => {
                                      const receipt =
                                        await respondSpaceInvitation(
                                          team,
                                          invite,
                                          'accept',
                                          signal,
                                        )
                                      if (!signal.aborted && receipt)
                                        onSelect(receipt.id, invite.kind)
                                    }, true)
                                  }
                                >
                                  {t('Accept', 'Terima')}
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <EmptyState
                          icon={<Mail aria-hidden className="size-5" />}
                          text={t(
                            'No pending invitations',
                            'Tidak ada undangan menunggu',
                          )}
                        />
                      )}
                    </section>
                  ))}
                </div>
              ) : entry && memberView === 'recipients' ? (
                <>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="shrink-0"
                      disabled={busy}
                      onClick={() => {
                        setMemberView('roster')
                        setConfirmation(null)
                      }}
                    >
                      <ArrowLeft aria-hidden className="size-4" />
                      {t('Members', 'Anggota')}
                    </Button>
                    <h3 className="font-semibold">
                      {t('Manage invitations', 'Kelola undangan')}
                    </h3>
                  </div>
                  <div className="relative">
                    <Search
                      aria-hidden
                      className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                    />
                    <Input
                      type="search"
                      className="pl-9"
                      maxLength={100}
                      value={query}
                      onChange={(e) => setQuery(e.currentTarget.value)}
                      placeholder={t('Search team members', 'Cari anggota tim')}
                      aria-label={t('Search team members', 'Cari anggota tim')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          setRecipientSearch(query.trim())
                          setPage(1)
                        }
                      }}
                    />
                  </div>

                  {recipients.isFetching || query.trim() !== recipientSearch ? (
                    <LoadingRows />
                  ) : recipients.isError ? (
                    <RetryPanel onRetry={() => void recipients.refetch()} />
                  ) : candidate?.data.length ? (
                    <div className="divide-y rounded-lg border">
                      {candidate.data.map((row) => (
                        <div
                          key={row.identity}
                          className="flex min-w-0 items-center gap-2 p-3"
                        >
                          <Avatar name={row.name} />
                          <div className="min-w-0 flex-1">
                            <p className="break-words font-medium">
                              {row.name ||
                                t('Unavailable name', 'Nama tidak tersedia')}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {row.pending
                                ? t('Pending invitation', 'Undangan menunggu')
                                : t(
                                    'Eligible team member',
                                    'Anggota tim yang memenuhi syarat',
                                  )}
                            </p>
                          </div>
                          {row.pending ? (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={actionDisabled}
                              onClick={() =>
                                confirm({
                                  title: t(
                                    'Revoke invitation?',
                                    'Cabut undangan?',
                                  ),
                                  description: row.name,
                                  label: t('Revoke', 'Cabut'),
                                  destructive: true,
                                  snapshot: candidate.roster,
                                  scope: 'recipients',
                                  run: (signal) =>
                                    changeSpaceInvitation(
                                      team,
                                      entry,
                                      candidate.roster,
                                      row,
                                      'revoke',
                                      signal,
                                    ),
                                })
                              }
                            >
                              {t('Revoke', 'Cabut')}
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              disabled={actionDisabled}
                              onClick={() =>
                                void run((signal) =>
                                  changeSpaceInvitation(
                                    team,
                                    entry,
                                    candidate.roster,
                                    row,
                                    'invite',
                                    signal,
                                  ),
                                )
                              }
                            >
                              {t('Invite', 'Undang')}
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : candidate ? (
                    <EmptyState
                      icon={<UsersRound aria-hidden className="size-5" />}
                      text={t(
                        'No eligible members found',
                        'Tidak ada anggota yang memenuhi syarat',
                      )}
                    />
                  ) : null}
                  {candidate && (page > 1 || candidate.hasMore) && (
                    <div className="flex justify-between gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={actionDisabled || page === 1}
                        onClick={() => setPage((n) => n - 1)}
                      >
                        <ArrowLeft aria-hidden className="size-4" />
                        {t('Previous', 'Sebelumnya')}
                      </Button>
                      <span className="self-center text-xs text-muted-foreground">
                        {page}
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={
                          actionDisabled || !candidate.hasMore || page >= 400
                        }
                        onClick={() => setPage((n) => n + 1)}
                      >
                        {t('Next', 'Berikutnya')}
                        <ArrowRight aria-hidden className="size-4" />
                      </Button>
                    </div>
                  )}
                </>
              ) : entry ? (
                <div className="space-y-4">
                  {members.isFetching ? (
                    <LoadingRows />
                  ) : members.isError ? (
                    <RetryPanel onRetry={() => void members.refetch()} />
                  ) : roster ? (
                    <>
                      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-muted-foreground">
                          {roster.data.length} {t('members', 'anggota')}
                        </p>
                        <div className="ml-auto flex flex-wrap gap-2">
                          {canManage && actions.invite && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={actionDisabled}
                              onClick={() => {
                                setQuery('')
                                setRecipientSearch('')
                                setPage(1)
                                setMemberView('recipients')
                              }}
                            >
                              <Mail aria-hidden className="size-4" />
                              {t('Invitations', 'Undangan')}
                            </Button>
                          )}
                          {canManage && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={actionDisabled}
                              onClick={() => {
                                setNewName(entry.name)
                                setRenaming(true)
                              }}
                            >
                              {t('Rename', 'Ubah nama')}
                            </Button>
                          )}
                        </div>
                      </div>
                      {renaming && canManage && (
                        <form
                          className="space-y-2 rounded-lg border p-3"
                          onSubmit={(e) => {
                            e.preventDefault()
                            if (
                              newName.trim() &&
                              newName.trim() !== entry.name &&
                              !actionDisabled
                            )
                              void run((signal) =>
                                changeSpace(
                                  team,
                                  entry,
                                  roster.roster,
                                  'rename',
                                  signal,
                                  newName.trim(),
                                ),
                              )
                          }}
                        >
                          <label
                            className="text-sm font-medium"
                            htmlFor="chat-space-name"
                          >
                            {t('Room name', 'Nama ruang')}
                          </label>
                          <Input
                            id="chat-space-name"
                            value={newName}
                            maxLength={80}
                            onChange={(e) => setNewName(e.currentTarget.value)}
                            disabled={busy}
                          />
                          <div className="flex flex-wrap justify-end gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={busy}
                              onClick={() => setRenaming(false)}
                            >
                              {t('Cancel', 'Batal')}
                            </Button>
                            <Button
                              type="submit"
                              size="sm"
                              disabled={
                                actionDisabled ||
                                !newName.trim() ||
                                newName.trim() === entry.name
                              }
                            >
                              {t('Save', 'Simpan')}
                            </Button>
                          </div>
                        </form>
                      )}
                      <div className="divide-y rounded-lg border">
                        {roster.data.map((member) => (
                          <div
                            key={member.id}
                            className="flex min-w-0 flex-wrap items-center gap-2 p-3"
                          >
                            <Avatar name={member.name} />
                            <div className="min-w-0 flex-1">
                              <p className="break-words font-medium">
                                {member.name ||
                                  t(
                                    'Unavailable name',
                                    'Nama tidak tersedia',
                                  )}{' '}
                                {member.own && (
                                  <span className="text-xs font-normal text-muted-foreground">
                                    ({t('You', 'Anda')})
                                  </span>
                                )}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {member.role === 'manager'
                                  ? t('Manager', 'Pengelola')
                                  : t('Member', 'Anggota')}
                              </p>
                            </div>
                            {canManage && !member.own && (
                              <div className="ml-auto flex flex-wrap gap-1">
                                {member.canTransferTo && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={actionDisabled}
                                    onClick={() =>
                                      confirm({
                                        title: t(
                                          'Transfer management?',
                                          'Alihkan pengelolaan?',
                                        ),
                                        description: t(
                                          'The selected member will manage this room. You will become a member.',
                                          'Anggota terpilih akan mengelola ruang ini. Anda menjadi anggota.',
                                        ),
                                        label: t('Transfer', 'Alihkan'),
                                        destructive: false,
                                        snapshot: roster.roster,
                                        scope: 'roster',
                                        run: (signal) =>
                                          changeSpaceMember(
                                            team,
                                            entry,
                                            roster.roster,
                                            member,
                                            'transfer',
                                            signal,
                                          ),
                                        closeOnSuccess: true,
                                      })
                                    }
                                  >
                                    {t('Transfer', 'Alihkan')}
                                  </Button>
                                )}
                                {member.canRemove && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={actionDisabled}
                                    onClick={() =>
                                      confirm({
                                        title: t(
                                          'Remove member?',
                                          'Keluarkan anggota?',
                                        ),
                                        description: member.name,
                                        label: t('Remove', 'Keluarkan'),
                                        destructive: true,
                                        snapshot: roster.roster,
                                        scope: 'roster',
                                        run: (signal) =>
                                          changeSpaceMember(
                                            team,
                                            entry,
                                            roster.roster,
                                            member,
                                            'remove',
                                            signal,
                                          ),
                                      })
                                    }
                                  >
                                    {t('Remove', 'Keluarkan')}
                                  </Button>
                                )}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                      {own && (canManage || actions.leave) && (
                        <div className="border-t pt-3">
                          {canManage ? (
                            <Button
                              type="button"
                              variant="outline"
                              className="gap-2 text-destructive"
                              disabled={actionDisabled}
                              onClick={() =>
                                confirm({
                                  title: t('Archive room?', 'Arsipkan ruang?'),
                                  description: t(
                                    'This room will no longer be available for conversation.',
                                    'Ruang ini tidak lagi tersedia untuk percakapan.',
                                  ),
                                  label: t('Archive', 'Arsipkan'),
                                  destructive: true,
                                  snapshot: roster.roster,
                                  scope: 'roster',
                                  run: (signal) =>
                                    changeSpace(
                                      team,
                                      entry,
                                      roster.roster,
                                      'archive',
                                      signal,
                                    ),
                                  closeOnSuccess: true,
                                })
                              }
                            >
                              <Archive aria-hidden className="size-4" />
                              {t('Archive room', 'Arsipkan ruang')}
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              variant="outline"
                              className="text-destructive"
                              disabled={actionDisabled}
                              onClick={() =>
                                confirm({
                                  title: t('Leave room?', 'Keluar dari ruang?'),
                                  description: t(
                                    'You will lose access to this room. A future join starts a new access window.',
                                    'Anda kehilangan akses ke ruang ini. Bergabung kembali memulai jendela akses baru.',
                                  ),
                                  label: t('Leave', 'Keluar'),
                                  destructive: true,
                                  snapshot: roster.roster,
                                  scope: 'roster',
                                  run: (signal) =>
                                    changeSpace(
                                      team,
                                      entry,
                                      roster.roster,
                                      'leave',
                                      signal,
                                    ),
                                  closeOnSuccess: true,
                                })
                              }
                            >
                              {t('Leave room', 'Keluar dari ruang')}
                            </Button>
                          )}
                          {canManage && (
                            <p className="mt-2 text-xs text-muted-foreground">
                              {t(
                                'Transfer management before leaving.',
                                'Alihkan pengelolaan sebelum keluar.',
                              )}
                            </p>
                          )}
                        </div>
                      )}
                    </>
                  ) : null}
                </div>
              ) : null}
            </DialogBody>
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}
function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden
      className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-xs font-medium text-muted-foreground"
    >
      {chatInitials(name)}
    </span>
  )
}
function EmptyState({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <div className="flex min-h-24 min-w-0 flex-col items-center justify-center gap-2 p-4 text-center text-sm text-muted-foreground">
      {icon}
      <p>{text}</p>
    </div>
  )
}
function LoadingRows() {
  const { t } = useAuthLanguage()
  return (
    <div
      aria-busy="true"
      role="status"
      aria-label={t('Loading', 'Memuat')}
      className="divide-y rounded-lg border"
    >
      {[0, 1, 2].map((i) => (
        <div key={i} aria-hidden className="flex items-center gap-2 p-3">
          <Skeleton className="size-9 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-24 max-w-full" />
            <Skeleton className="h-3 w-20 max-w-full" />
          </div>
          <Skeleton className="h-8 w-14" />
        </div>
      ))}
    </div>
  )
}
function RetryPanel({ onRetry }: { onRetry: () => void }) {
  const { t } = useAuthLanguage()
  return (
    <div role="status" className="space-y-2 rounded-lg border p-4 text-center">
      <p className="text-sm text-muted-foreground">
        {t(
          'Could not load this chat information.',
          'Informasi chat ini belum dapat dimuat.',
        )}
      </p>
      <Button variant="outline" size="sm" type="button" onClick={onRetry}>
        {t('Retry', 'Coba lagi')}
      </Button>
    </div>
  )
}
