import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { notifyPortal } from '@/components/shared/notify-portal'
import { ApiHttpError } from '@/services/api/client'
import { subscribeChatInvalidation } from '@/features/realtime/chat-invalidation'
import { ChatWorkspace } from './chat-workspace'
import {
  chatOperationId,
  commitChatMessage,
  createChat,
  getChatDirectory,
  getChatHistory,
  getChatRecipients,
  readmitChat,
  type ChatDirectory,
  type ChatDirectoryEntry,
  type ChatHistory,
  type ChatHistoryMessage,
} from '../api/chat-client'

/** Caller must mount only inside the current authorized shell/scope. No cross-account query cache. */
export function ChatDirectRuntime({
  team,
  scopeLabel,
  authorityReady,
}: {
  team?: string
  scopeLabel?: string
  authorityReady: boolean
}) {
  const session = useSessionIdentity()
  const { t } = useAuthLanguage()
  if (
    !authorityReady ||
    !session.user ||
    !['authenticated', 'team_workspace'].includes(session.state)
  )
    return (
      <ChatWorkspace
        access={{ state: 'unavailable' }}
        markdown={false}
        links={false}
        onSelect={() => undefined}
        t={t}
      />
    )
  return (
    <CurrentDirectChat
      key={`${session.user.id}:${session.user.access_revision}:${team ?? 'application'}`}
      team={team}
      scopeLabel={scopeLabel}
    />
  )
}

function CurrentDirectChat({
  team,
  scopeLabel,
}: {
  team?: string
  scopeLabel?: string
}) {
  const session = useSessionIdentity()
  const { t, language } = useAuthLanguage()
  const [directory, setDirectory] = useState<ChatDirectory | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const [history, setHistory] = useState<{
    key: string
    value: ChatHistory
  } | null>(null)
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<ChatHistoryMessage | null>(null)
  const [deleting, setDeleting] = useState<ChatHistoryMessage | null>(null)
  const [readmission, setReadmission] = useState<ChatDirectoryEntry | null>(
    null,
  )
  const [starting, setStarting] = useState(false)
  const [recipientSearch, setRecipientSearch] = useState('')
  const [recipientPage, setRecipientPage] = useState(1)
  const [recipients, setRecipients] = useState<Awaited<
    ReturnType<typeof getChatRecipients>
  > | null>(null)
  const [recipientError, setRecipientError] = useState(false)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [refresh, setRefresh] = useState(0)
  const [busy, setBusy] = useState(false)
  const [olderBusy, setOlderBusy] = useState(false)
  const [error, setError] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const pending = useRef<{ key: string; operation: string } | null>(null)
  const active = useRef(true)
  const olderRequest = useRef<AbortController | null>(null)
  const generation = useRef(0)
  const previousAuthority = useRef<string | null>(null)
  const focused =
    directory?.focused?.id === selected ? directory?.focused : undefined
  const listed = directory?.entries ?? []
  const entries =
    focused && !listed.some((row) => row.id === focused.id)
      ? [focused, ...listed]
      : listed
  const thread = entries.find((row) => row.id === selected)
  const threadKey =
    thread && directory
      ? `${directory.authority}:${thread.id}:${thread.epoch}`
      : null
  const currentHistory =
    history && history.key === threadKey ? history.value : undefined

  function clearThread() {
    generation.current++
    olderRequest.current?.abort()
    pending.current = null
    setSelected(null)
    setHistory(null)
    setDraft('')
    setEditing(null)
    setDeleting(null)
    setReadmission(null)
    setStarting(false)
    setRecipients(null)
    setBusy(false)
    setOlderBusy(false)
    setUncertain(false)
  }
  function clearPrivate() {
    clearThread()
    setDirectory(null)
  }
  useEffect(
    () =>
      subscribeChatInvalidation(() => {
        if (
          active.current &&
          navigator.onLine &&
          document.visibilityState === 'visible'
        )
          setRefresh((value) => value + 1)
      }),
    [],
  )
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
      generation.current++
      olderRequest.current?.abort()
      pending.current = null
    }
  }, [])
  useEffect(() => {
    let controller: AbortController | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    let disposed = false
    const request = async () => {
      if (
        disposed ||
        document.visibilityState !== 'visible' ||
        !navigator.onLine
      )
        return
      controller?.abort()
      controller = new AbortController()
      const signal = controller.signal
      try {
        const result = await getChatDirectory(
          team,
          search.trim(),
          page,
          signal,
          selected ?? undefined,
        )
        if (disposed || signal.aborted) return
        if (
          previousAuthority.current !== null &&
          result.authority !== previousAuthority.current
        )
          clearPrivate()
        if (
          selected &&
          !result.focused &&
          !result.entries.some((row) => row.id === selected)
        )
          clearThread()
        previousAuthority.current = result.authority
        setUnavailable(false)
        setError(false)
        setDirectory(result)
      } catch (e) {
        if (disposed || signal.aborted) return
        clearPrivate()
        if (e instanceof ApiHttpError && [401, 403, 404].includes(e.status))
          setUnavailable(true)
        else setError(true)
      } finally {
        if (!disposed && !signal.aborted) timer = setTimeout(request, 15000)
      }
    }
    function pause() {
      controller?.abort()
      clearTimeout(timer)
      clearPrivate()
      if (document.visibilityState === 'visible' && navigator.onLine)
        void request()
    }
    timer = setTimeout(request, 250)
    window.addEventListener('offline', pause)
    window.addEventListener('online', pause)
    document.addEventListener('visibilitychange', pause)
    return () => {
      disposed = true
      controller?.abort()
      clearTimeout(timer)
      window.removeEventListener('offline', pause)
      window.removeEventListener('online', pause)
      document.removeEventListener('visibilitychange', pause)
    }
  }, [team, search, page, refresh, selected])

  useEffect(() => {
    if (!threadKey || !thread || thread.requiresReadmission) {
      setHistory(null)
      return
    }
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    let stopped = false
    const load = async () => {
      try {
        const next = await getChatHistory(
          team,
          thread.id,
          thread.epoch,
          null,
          controller.signal,
        )
        if (!stopped) setHistory({ key: threadKey, value: next })
      } catch {
        if (!stopped) {
          setHistory(null)
          setDraft('')
          setEditing(null)
          pending.current = null
        }
      } finally {
        if (!stopped) timer = setTimeout(load, 15000)
      }
    }
    void load()
    return () => {
      stopped = true
      clearTimeout(timer)
      controller.abort()
      olderRequest.current?.abort()
    }
  }, [team, threadKey, thread?.requiresReadmission, refresh])

  useEffect(() => {
    if (!starting) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      setRecipients(null)
      setRecipientError(false)
      void getChatRecipients(
        team,
        recipientSearch.trim(),
        recipientPage,
        controller.signal,
      )
        .then((value) => {
          if (!controller.signal.aborted) setRecipients(value)
        })
        .catch(() => {
          if (!controller.signal.aborted) setRecipientError(true)
        })
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [team, starting, recipientSearch, recipientPage])

  function choose(id: string) {
    if (busy || uncertain) return
    const row = entries.find((value) => value.id === id)
    if (!row) return
    if (selected === id) {
      if (row.requiresReadmission) setReadmission(row)
      return
    }
    olderRequest.current?.abort()
    setSelected(id)
    setHistory(null)
    setDraft('')
    setEditing(null)
    pending.current = null
    if (row.requiresReadmission) setReadmission(row)
  }
  function mutationFailed(e: unknown) {
    if (e instanceof ApiHttpError && [401, 403, 404, 409].includes(e.status)) {
      clearPrivate()
      setRefresh((value) => value + 1)
    } else {
      notifyPortal({
        title: t('Chat action not confirmed', 'Aksi chat belum terkonfirmasi'),
        variant: 'error',
      })
    }
  }
  async function start(peer: string) {
    if (!directory?.canStart || busy) return
    const version = generation.current
    setBusy(true)
    try {
      const result = await createChat(team, peer)
      if (active.current && version === generation.current) {
        setStarting(false)
        setSelected(result.id)
        setSearch('')
        setPage(1)
        setRefresh((value) => value + 1)
      }
    } catch (e) {
      if (active.current && version === generation.current) mutationFailed(e)
    } finally {
      if (active.current && version === generation.current) setBusy(false)
    }
  }
  async function confirmReadmit() {
    if (!readmission || busy) return
    const version = generation.current
    setBusy(true)
    try {
      await readmitChat(team, readmission)
      if (active.current && version === generation.current) {
        setReadmission(null)
        setHistory(null)
        setRefresh((value) => value + 1)
      }
    } catch (e) {
      if (active.current && version === generation.current) mutationFailed(e)
    } finally {
      if (active.current && version === generation.current) setBusy(false)
    }
  }
  async function commit(
    body: string | undefined,
    existing: ChatHistoryMessage | null,
  ) {
    if (
      !thread ||
      !threadKey ||
      busy ||
      (!thread.canSend && body !== undefined)
    )
      return
    const key = `${threadKey}:${existing?.id ?? ''}:${existing?.version ?? ''}:${body ?? 'delete'}`
    const operation =
      pending.current?.key === key
        ? pending.current.operation
        : chatOperationId()
    pending.current = { key, operation }
    const version = generation.current
    setBusy(true)
    try {
      await commitChatMessage(
        team,
        thread,
        operation,
        body,
        existing ?? undefined,
      )
      if (active.current && version === generation.current) {
        pending.current = null
        setDraft('')
        setEditing(null)
        setDeleting(null)
        setUncertain(false)
        setHistory(null)
        setRefresh((value) => value + 1)
      }
    } catch (e) {
      if (active.current && version === generation.current) {
        if (!(e instanceof ApiHttpError)) setUncertain(true)
        mutationFailed(e)
      }
    } finally {
      if (active.current && version === generation.current) setBusy(false)
    }
  }
  async function older() {
    if (!thread || !threadKey || !currentHistory?.cursor || olderBusy) return
    const controller = new AbortController()
    olderRequest.current?.abort()
    olderRequest.current = controller
    setOlderBusy(true)
    try {
      const next = await getChatHistory(
        team,
        thread.id,
        thread.epoch,
        currentHistory.cursor,
        controller.signal,
      )
      if (!controller.signal.aborted)
        setHistory((previous) =>
          previous?.key === threadKey
            ? {
                key: threadKey,
                value: {
                  cursor: next.cursor,
                  messages: [
                    ...next.messages.filter(
                      (row) =>
                        !previous.value.messages.some(
                          (old) => old.id === row.id,
                        ),
                    ),
                    ...previous.value.messages,
                  ],
                },
              }
            : previous,
        )
    } catch {
      if (!controller.signal.aborted) {
        setHistory(null)
        setRefresh((value) => value + 1)
      }
    } finally {
      if (!controller.signal.aborted) setOlderBusy(false)
    }
  }
  const time = new Intl.DateTimeFormat(language === 'id' ? 'id-ID' : 'en', {
    hour: 'numeric',
    minute: '2-digit',
  })
  const workspace = directory
    ? {
        state: 'ready' as const,
        authorityKey: `${session.user?.id}:${directory.authority}:${team ?? 'application'}`,
        workspace: team ? ('team' as const) : ('application' as const),
        scopeLabel,
        canStart: directory.canStart,
        conversations: entries.map((row) => ({
          id: row.id,
          kind: 'direct' as const,
          title: row.name,
          initials: row.name.slice(0, 2).toUpperCase(),
          preview: row.requiresReadmission
            ? t('Readmission required', 'Perlu akses ulang')
            : '',
          timeLabel: '',
          unread: 0,
        })),
        thread:
          thread && currentHistory && !thread.requiresReadmission
            ? {
                conversationId: thread.id,
                title: thread.name,
                kind: 'direct' as const,
                description: t('Direct conversation', 'Percakapan langsung'),
                canSend: thread.canSend,
                hasOlder: !!currentHistory.cursor,
                loadingOlder: olderBusy,
                messages: currentHistory.messages.map((row) => ({
                  id: row.id,
                  own: row.own,
                  author: row.own ? t('You', 'Anda') : thread.name,
                  timeLabel: time.format(new Date(row.createdAt)),
                  ...(row.state === 'deleted'
                    ? { state: 'deleted' as const }
                    : {
                        state: 'sent' as const,
                        body: row.body,
                        edited: row.edited,
                        canEdit: row.canEdit,
                        canDelete: row.canDelete,
                      }),
                })),
              }
            : undefined,
      }
    : {
        state:
          unavailable || error
            ? ('unavailable' as const)
            : ('loading' as const),
      }
  const composer =
    directory &&
    thread &&
    workspace.state === 'ready' &&
    currentHistory &&
    !thread.requiresReadmission
      ? {
          authorityKey: workspace.authorityKey,
          conversationId: thread.id,
          value: draft,
          limit: directory.limit,
          busy,
          editing: !!editing,
          onChange: (value: string) => {
            if (!uncertain) setDraft(value)
          },
          onSubmit: () => void commit(draft, editing),
          onCancelEdit: () => {
            if (!uncertain) {
              setEditing(null)
              setDraft('')
            }
          },
        }
      : undefined
  return (
    <div className="space-y-3">
      {uncertain && (
        <p role="alert" className="text-sm text-muted-foreground">
          {t(
            'Delivery not confirmed. Retry the same action; the original operation ID is retained.',
            'Pengiriman belum dikonfirmasi. Ulangi aksi yang sama; ID operasi sebelumnya tetap digunakan.',
          )}
        </p>
      )}
      <ChatWorkspace
        access={workspace}
        composer={composer}
        markdown={directory?.markdown ?? false}
        links={directory?.links ?? false}
        t={t}
        onSelect={choose}
        selectedId={selected}
        onBack={() => {
          if (!busy && !uncertain) {
            setSelected(null)
            setDraft('')
            setHistory(null)
            setEditing(null)
          }
        }}
        directoryControls={{
          search,
          page,
          hasMore: directory?.hasMore ?? false,
          busy: busy || uncertain,
          onSearch: (value) => {
            setSearch(value)
            setPage(1)
            clearThread()
          },
          onPage: (value) => {
            setPage(value)
            clearThread()
          },
        }}
        onStart={() => {
          setStarting(true)
          setRecipientSearch('')
          setRecipientPage(1)
        }}
        onLoadOlder={() => void older()}
        onEdit={(id) => {
          const row = currentHistory?.messages.find((value) => value.id === id)
          if (row?.state === 'active' && row.canEdit && !busy && !uncertain) {
            setEditing(row)
            setDraft(row.body)
          }
        }}
        onDelete={(id) => {
          const row = currentHistory?.messages.find((value) => value.id === id)
          if (row?.state === 'active' && row.canDelete && !busy && !uncertain)
            setDeleting(row)
        }}
      />
      <Dialog
        open={starting && !!directory?.canStart}
        onOpenChange={(open) => {
          if (!busy) setStarting(open)
        }}
      >
        <DialogContent size="md">
          <DialogHeader>
            <DialogTitle>
              {t('New direct chat', 'Chat langsung baru')}
            </DialogTitle>
            <DialogDescription>
              {t(
                'Select an eligible person in this workspace.',
                'Pilih pengguna yang memenuhi syarat di ruang kerja ini.',
              )}
            </DialogDescription>
          </DialogHeader>
          <Input
            type="search"
            aria-label={t('Find a recipient', 'Cari penerima')}
            value={recipientSearch}
            onChange={(e) => {
              setRecipientSearch(e.target.value)
              setRecipientPage(1)
              setRecipients(null)
            }}
          />
          <div className="max-h-64 space-y-1 overflow-auto">
            {recipientError
              ? t('Recipients unavailable', 'Penerima tidak tersedia')
              : !recipients
                ? t('Loading recipients…', 'Memuat penerima…')
                : recipients.recipients.length === 0
                  ? t(
                      'No eligible recipients',
                      'Tidak ada penerima yang memenuhi syarat',
                    )
                  : recipients.recipients.map((row) => (
                      <Button
                        key={row.id}
                        className="w-full justify-start"
                        variant="text"
                        disabled={busy}
                        onClick={() => void start(row.id)}
                      >
                        {row.name}
                      </Button>
                    ))}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={recipientPage === 1 || busy}
              onClick={() => {
                setRecipientPage((value) => value - 1)
                setRecipients(null)
              }}
            >
              {t('Previous', 'Sebelumnya')}
            </Button>
            <Button
              variant="outline"
              disabled={!recipients?.hasMore || busy}
              onClick={() => {
                setRecipientPage((value) => value + 1)
                setRecipients(null)
              }}
            >
              {t('Next', 'Berikutnya')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!readmission}
        onOpenChange={(open) => {
          if (!open && !busy) {
            setReadmission(null)
            setSelected(null)
          }
        }}
      >
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>
              {t('Rejoin conversation?', 'Gabung kembali ke percakapan?')}
            </DialogTitle>
            <DialogDescription>
              {t(
                'Only messages received after you rejoin can be read. Previous history will stay unavailable.',
                'Hanya pesan setelah bergabung kembali yang dapat dibaca. Riwayat lama tetap tidak tersedia.',
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                setReadmission(null)
                setSelected(null)
              }}
            >
              {t('Cancel', 'Batal')}
            </Button>
            <Button disabled={busy} onClick={() => void confirmReadmit()}>
              {t('Rejoin', 'Gabung kembali')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open && !busy && !uncertain) setDeleting(null)
        }}
      >
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>
              {t('Delete this message?', 'Hapus pesan ini?')}
            </DialogTitle>
            <DialogDescription>
              {t(
                'The message text will be removed and a deletion marker remains.',
                'Isi pesan akan dihapus dan penanda penghapusan tetap terlihat.',
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={busy || uncertain}
              onClick={() => setDeleting(null)}
            >
              {t('Cancel', 'Batal')}
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() => deleting && void commit(undefined, deleting)}
            >
              {t('Delete message', 'Hapus pesan')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
