import type { ChatFocusKind } from '../chat-scope-state'
import { chatInitials, type ChatMessage } from '../chat-presentation'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  chatPendingOperation,
  type ChatPendingOperation,
  isChatDeliveryUncertain,
  unseenChatReceipts,
} from '../chat-send-state'
import {
  matchesMiniChatDraft,
  miniDraftForScope,
  miniDraftForRoom,
  type MiniChatDraft,
} from '../mini-chat-state'
import { AccessProofDialog } from '@/features/access-management/components/access-proof-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Switch } from '@/components/ui/switch'
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Hash,
  LoaderCircle,
  LockKeyhole,
  MessageCircle,
  Search,
  Users,
} from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Dialog,
  DialogContent,
  DialogBody,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { notifyPortal } from '@/components/shared/notify-portal'
import { ApiHttpError } from '@/services/api/client'
import {
  emitChatInvalidation,
  subscribeChatInvalidation,
} from '@/features/realtime/chat-invalidation'
import {
  shouldRefreshDirectOnOpen,
  isRefreshedDirectWindow,
} from '../chat-open-readmission'
import { useChatTyping } from './use-chat-typing'
import { CHAT_POLL_INTERVAL_MS, createChatPollCycle } from '../chat-poll-state'
import { ChatSpaceLifecycle } from './chat-space-lifecycle'
import { ChatWorkspace } from './chat-workspace'
import {
  chatOperationId,
  commitChatMessage,
  createChat,
  getCombinedChatDirectory,
  createChatSpace,
  joinChatSpace,
  readmitChatSpace,
  type ChatSpaceKind,
  getChatHistory,
  getChatRecipients,
  readmitChat,
  markChatRead,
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
  mini,
  focusConversation,
  focusKind,
  header,
}: {
  team?: string
  scopeLabel?: string
  authorityReady: boolean
  mini?: MiniChatControls
  focusConversation?: string
  focusKind?: ChatFocusKind
  header?: (start?: () => void) => ReactNode
}) {
  const session = useSessionIdentity()
  const { t } = useAuthLanguage()
  if (
    !authorityReady ||
    !session.user ||
    !['authenticated', 'team_workspace'].includes(session.state)
  )
    return (
      <>
        {header?.()}
        <ChatWorkspace
          access={{ state: 'unavailable' }}
          compact={!!mini}
          compactFull={mini?.fullHeight}
          quickRoom={!!mini?.roomId}
          roomControls={mini?.roomControls}
          onBack={mini?.backToList}
          markdown={false}
          links={false}
          onSelect={() => undefined}
          t={t}
        />
      </>
    )
  return (
    <CurrentDirectChat
      key={`${session.user.id}:${session.user.access_revision}:${team ?? 'application'}:${focusConversation ?? ''}:${focusKind ?? 'direct'}`}
      team={team}
      focusConversation={focusConversation}
      focusKind={focusKind}
      scopeLabel={scopeLabel}
      mini={mini}
      header={header}
    />
  )
}

type MiniChatControls = {
  /** A picker may open a new independent room; a room pins its own conversation. */
  roomId?: string
  roomKind?: ChatFocusKind
  roomControls?: { label: string; actions: ReactNode }
  fullHeight?: boolean
  openRoom?: (conversation: string, label: string, kind?: ChatFocusKind) => void
  onRoomInvalid?: () => void
  onRoomLabel?: (label: string) => void
  backToList?: () => void
  initialScrollOffset?: number
  getDraft: () => MiniChatDraft | null
  rememberDraft: (draft: MiniChatDraft | null) => void
  onState: (state: { dirty: boolean; busy: boolean }) => void
  requestDiscard: (action: () => void) => void
  openFull: () => void
}

function CurrentDirectChat({
  team,
  scopeLabel,
  mini,
  focusConversation,
  focusKind,
  header,
}: {
  team?: string
  scopeLabel?: string
  mini?: MiniChatControls
  focusConversation?: string
  focusKind?: ChatFocusKind
  header?: (start?: () => void) => ReactNode
}) {
  const session = useSessionIdentity()
  const { t, language } = useAuthLanguage()
  const unavailableConversationTitle = t(
    'Conversation unavailable',
    'Percakapan tidak tersedia',
  )
  const roomId = mini?.roomId
  const [cachedDraft] = useState(() =>
    roomId
      ? miniDraftForRoom(mini?.getDraft(), {
          scope: team ?? 'app',
          conversation: roomId,
          kind: mini?.roomKind,
        })
      : miniDraftForScope(mini?.getDraft(), team ?? 'app'),
  )
  const [directory, setDirectory] = useState<ChatDirectory | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [selected, setSelected] = useState<string | null>(
    () => roomId ?? focusConversation ?? cachedDraft?.conversation ?? null,
  )
  const [selectedKind, setSelectedKind] = useState<'direct' | ChatFocusKind>(
    () => mini?.roomKind ?? focusKind ?? cachedDraft?.kind ?? 'direct',
  )
  const [history, setHistory] = useState<{
    key: string
    value: ChatHistory
  } | null>(null)
  const [draft, setDraft] = useState(() => cachedDraft?.text ?? '')
  const [editing, setEditing] = useState<ChatHistoryMessage | null>(null)
  const [deleting, setDeleting] = useState<ChatHistoryMessage | null>(null)
  const [readmission, setReadmission] = useState<ChatDirectoryEntry | null>(
    null,
  )
  const [starting, setStarting] = useState(false)
  const newChatFieldId = useId()
  const [startPeer, setStartPeer] = useState<string | null>(null)
  const [creationError, setCreationError] = useState(false)
  const [spaceCreating, setSpaceCreating] = useState<ChatSpaceKind | null>(null)
  const [spaceName, setSpaceName] = useState('')
  const [privateChannel, setPrivateChannel] = useState(false)
  const [recipientSearch, setRecipientSearch] = useState('')
  const [recipientPage, setRecipientPage] = useState(1)
  const [recipients, setRecipients] = useState<Awaited<
    ReturnType<typeof getChatRecipients>
  > | null>(null)
  const [recipientError, setRecipientError] = useState(false)
  const [recipientAttempt, setRecipientAttempt] = useState(0)
  const [historyErrorKey, setHistoryErrorKey] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [refresh, setRefresh] = useState(0)
  const [busy, setBusy] = useState(false)
  const inFlight = useRef(false)
  const readAttempt = useRef<{
    key: string
    sequence: number
    pending: boolean
    retryAfter: number
  } | null>(null)
  const openingReadmission = useRef(false)
  const failedOpenReadmission = useRef<string | null>(null)
  const [failedOpenReadmissionKey, setFailedOpenReadmissionKey] = useState<
    string | null
  >(null)
  const [sending, setSending] = useState<{
    key: string
    message: ChatMessage
  } | null>(null)
  const [acknowledged, setAcknowledged] = useState<
    { key: string; message: ChatMessage }[]
  >([])
  const [olderBusy, setOlderBusy] = useState(false)
  const [error, setError] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const pending = useRef<ChatPendingOperation<ChatHistoryMessage> | null>(null)
  const active = useRef(true)
  const olderRequest = useRef<AbortController | null>(null)
  const generation = useRef(0)
  const advanceGeneration = useCallback(() => {
    generation.current++
  }, [])
  const focusRejected = useRef(false)
  const previousAuthority = useRef<string | null>(
    cachedDraft?.authority ?? null,
  )
  const miniGetDraft = mini?.getDraft
  const miniRememberDraft = mini?.rememberDraft
  const miniOnState = mini?.onState
  const miniOnRoomInvalid = mini?.onRoomInvalid
  const miniOnRoomLabel = mini?.onRoomLabel
  const focused =
    directory?.focused?.id === selected ? directory?.focused : undefined
  const listed = directory?.entries ?? []
  const entries =
    focused && !listed.some((row) => row.id === focused.id)
      ? [focused, ...listed]
      : listed
  const thread = entries.find(
    (row) => row.id === selected && row.kind === selectedKind,
  )
  const threadKey =
    thread && directory
      ? `${directory.authority}:${thread.kind}:${thread.id}:${thread.epoch}`
      : null
  const activeReadThreadKey = useRef<string | null>(null)
  useLayoutEffect(() => {
    activeReadThreadKey.current = threadKey
  }, [threadKey])
  const typing = useChatTyping(team, thread, directory?.authority)
  const currentHistory =
    history && history.key === threadKey ? history.value : undefined

  const clearThread = useCallback(() => {
    miniRememberDraft?.(null)
    advanceGeneration()
    olderRequest.current?.abort()
    pending.current = null
    inFlight.current = false
    setSending(null)
    setAcknowledged([])
    setSelected(roomId ?? null)
    setHistory(null)
    setHistoryErrorKey(null)
    setDraft('')
    setEditing(null)
    setDeleting(null)
    setReadmission(null)
    setStarting(false)
    setStartPeer(null)
    setCreationError(false)
    setSpaceCreating(null)
    setSpaceName('')
    setRecipients(null)
    setBusy(false)
    setOlderBusy(false)
    setUncertain(false)
  }, [advanceGeneration, miniRememberDraft, roomId])
  const clearPrivate = useCallback(() => {
    clearThread()
    setDirectory(null)
  }, [clearThread])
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
      advanceGeneration()
      olderRequest.current?.abort()
      pending.current = null
    }
  }, [advanceGeneration])
  useEffect(() => {
    let controller: AbortController | null = null
    const poll = createChatPollCycle()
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
      let nextPoll = CHAT_POLL_INTERVAL_MS
      try {
        const result = await getCombinedChatDirectory(
          team,
          search.trim(),
          page,
          signal,
          selected ?? undefined,
          selectedKind,
        )
        if (disposed || signal.aborted || openingReadmission.current) return
        const cached = miniDraftForScope(miniGetDraft?.(), team ?? 'app')
        if (
          cached &&
          !matchesMiniChatDraft(
            cached,
            result.authority,
            [result.focused, ...result.entries].find(
              (row) => row?.id === cached.conversation,
            ) ?? undefined,
          )
        )
          clearThread()
        if (
          previousAuthority.current !== null &&
          result.authority !== previousAuthority.current
        )
          clearPrivate()
        if (
          selected &&
          !result.focused &&
          !result.entries.some(
            (row) => row.id === selected && row.kind === selectedKind,
          )
        ) {
          if (focusConversation === selected && !focusRejected.current) {
            focusRejected.current = true
            notifyPortal({
              variant: 'info',
              title: unavailableConversationTitle,
            })
          }
          clearThread()
        }
        if (roomId) {
          const admitted = [result.focused, ...result.entries].find(
            (row) => row?.id === roomId && row.kind === selectedKind,
          )
          if (!admitted || admitted.requiresReadmission) {
            clearPrivate()
            miniOnRoomInvalid?.()
            return
          }
          miniOnRoomLabel?.(admitted.name)
        }
        previousAuthority.current = result.authority
        setUnavailable(false)
        setError(false)
        setDirectory(result)
        poll.verified()
      } catch (e) {
        if (disposed || signal.aborted) return
        const failure = poll.failed(e)
        nextPoll = failure.delay
        if (failure.retain) return
        const denied =
          e instanceof ApiHttpError && [401, 403, 404, 409].includes(e.status)
        if (denied) clearPrivate()
        else {
          // Hide stale private data; retain only in-memory operation until exact authority is revalidated.
          setDirectory(null)
          setHistory(null)
        }
        setUnavailable(denied)
        setError(!denied)
        if (denied && roomId) miniOnRoomInvalid?.()
      } finally {
        if (!disposed && !signal.aborted) poll.schedule(request, nextPoll)
      }
    }
    function pause() {
      controller?.abort()
      poll.clear()
      clearPrivate()
      if (document.visibilityState === 'visible' && navigator.onLine)
        void request()
    }
    poll.schedule(request, 250)
    window.addEventListener('offline', pause)
    window.addEventListener('online', pause)
    document.addEventListener('visibilitychange', pause)
    return () => {
      disposed = true
      controller?.abort()
      poll.clear()
      window.removeEventListener('offline', pause)
      window.removeEventListener('online', pause)
      document.removeEventListener('visibilitychange', pause)
    }
  }, [
    team,
    search,
    page,
    refresh,
    selected,
    selectedKind,
    clearThread,
    clearPrivate,
    miniGetDraft,
    roomId,
    miniOnRoomInvalid,
    miniOnRoomLabel,
    focusConversation,
    unavailableConversationTitle,
  ])

  const threadId = thread?.id
  const threadEpoch = thread?.epoch
  const threadReadmission = thread?.requiresReadmission
  const threadKind = thread?.kind
  const readmissionTrigger =
    !mini &&
    thread?.requiresReadmission &&
    (thread.kind === 'direct' || thread.canJoin || thread.canReadmit)
      ? JSON.stringify([thread.id, thread.epoch, thread.kind])
      : null
  const [previousReadmission, setPreviousReadmission] =
    useState(readmissionTrigger)
  if (previousReadmission !== readmissionTrigger) {
    setPreviousReadmission(readmissionTrigger)
    if (readmissionTrigger && thread) setReadmission(thread)
  }
  const historyAdmitted =
    !!threadKey && !!threadId && !!threadEpoch && !threadReadmission
  if (!historyAdmitted && history !== null) setHistory(null)

  useEffect(() => {
    if (!threadKey || !threadId || !threadEpoch || threadReadmission) return
    const controller = new AbortController()
    const poll = createChatPollCycle()
    let stopped = false
    const load = async () => {
      let nextPoll = CHAT_POLL_INTERVAL_MS
      try {
        const next = await getChatHistory(
          team,
          threadId,
          threadEpoch,
          null,
          controller.signal,
          threadKind,
        )
        if (!stopped) {
          setHistoryErrorKey(null)
          setHistory({ key: threadKey, value: next })
          poll.verified()
          const observed = new Set(next.messages.map((row) => row.id))
          setAcknowledged((previous) => {
            const remaining = unseenChatReceipts(previous, threadKey, observed)
            return remaining.length === previous.length ? previous : remaining
          })
        }
      } catch (error) {
        if (!stopped) {
          const failure = poll.failed(error)
          nextPoll = failure.delay
          if (failure.retain) return
          setHistory(null)
          setHistoryErrorKey(threadKey)
          if (
            error instanceof ApiHttpError &&
            [401, 403, 404, 409].includes(error.status)
          )
            clearPrivate()
        }
      } finally {
        if (!stopped) poll.schedule(load, nextPoll)
      }
    }
    void load()
    return () => {
      stopped = true
      poll.clear()
      controller.abort()
      olderRequest.current?.abort()
    }
  }, [
    team,
    threadKey,
    threadId,
    threadEpoch,
    threadReadmission,
    threadKind,
    clearPrivate,
    refresh,
  ])

  useEffect(() => {
    if (!starting || !directory?.canStart || spaceCreating) return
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
  }, [
    team,
    starting,
    recipientSearch,
    recipientPage,
    recipientAttempt,
    directory?.canStart,
    spaceCreating,
  ])

  useLayoutEffect(() => {
    miniOnState?.({ dirty: !!draft.trim(), busy: busy || uncertain })
  }, [miniOnState, draft, busy, uncertain])
  useLayoutEffect(() => {
    if (!miniRememberDraft || !directory || !thread || !currentHistory) return
    if (
      busy ||
      uncertain ||
      !draft.trim() ||
      !thread.canSend ||
      thread.requiresReadmission
    )
      miniRememberDraft(null)
    else
      miniRememberDraft({
        scope: team ?? 'app',
        conversation: thread.id,
        ...(thread.kind === 'direct' ? {} : { kind: thread.kind }),
        epoch: thread.epoch,
        authority: directory.authority,
        text: draft,
      })
  }, [
    miniRememberDraft,
    directory,
    thread,
    currentHistory,
    busy,
    uncertain,
    draft,
    team,
  ])

  function choose(id: string) {
    if (busy || uncertain || openingReadmission.current) return
    const row = entries.find((value) => value.id === id)
    if (!row) return
    if (
      row.kind !== 'direct' &&
      row.requiresReadmission &&
      !row.canJoin &&
      !row.canReadmit
    ) {
      notifyPortal({
        variant: 'info',
        title: t('Conversation unavailable', 'Percakapan tidak tersedia'),
      })
      return
    }
    if (
      row.kind === 'direct' &&
      shouldRefreshDirectOnOpen(row, failedOpenReadmission.current)
    ) {
      void refreshOnExplicitOpen(row)
      return
    }
    if (mini && row.requiresReadmission) {
      mini.openFull()
      return
    }
    if (mini?.openRoom) {
      mini.openRoom(
        row.id,
        row.name,
        row.kind === 'direct' ? undefined : row.kind,
      )
      return
    }
    if (roomId) return
    if (selected === id && selectedKind === row.kind) {
      if (row.requiresReadmission) setReadmission(row)
      return
    }
    olderRequest.current?.abort()
    setSelectedKind(row.kind)
    setSelected(id)
    setHistory(null)
    setDraft('')
    setEditing(null)
    setSending(null)
    setAcknowledged([])
    pending.current = null
    if (row.requiresReadmission) setReadmission(row)
  }
  async function refreshOnExplicitOpen(
    row: Extract<ChatDirectoryEntry, { kind: 'direct' }>,
  ) {
    const version = generation.current
    const key = `${row.id}:${row.epoch}`
    openingReadmission.current = true
    setBusy(true)
    setReadmission(null)
    setHistory(null)
    miniRememberDraft?.(null)
    setDraft('')
    setEditing(null)
    try {
      await readmitChat(team, row)
      if (!active.current || version !== generation.current) return
      const fresh = await getCombinedChatDirectory(
        team,
        search.trim(),
        page,
        new AbortController().signal,
        row.id,
        'direct',
      )
      if (!active.current || version !== generation.current) return
      const admitted = fresh.focused
      if (!admitted || !isRefreshedDirectWindow(row, admitted))
        throw new Error('Chat access changed')
      setDirectory(fresh)
      setRefresh((value) => value + 1)
      notifyPortal({
        variant: 'info',
        title: t('Chat access refreshed', 'Akses chat diperbarui'),
        description: t(
          'Earlier messages are not visible.',
          'Pesan sebelumnya tidak ditampilkan.',
        ),
      })
      if (mini?.openRoom) {
        mini.openRoom(row.id, admitted.name)
        return
      }
      setSelectedKind('direct')
      setSelected(row.id)
    } catch (e) {
      failedOpenReadmission.current = key
      if (active.current && version === generation.current) {
        setFailedOpenReadmissionKey(key)
        mutationFailed(e)
        setRefresh((value) => value + 1)
      }
    } finally {
      openingReadmission.current = false
      if (active.current && version === generation.current) setBusy(false)
    }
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
  function creationFailed(e: unknown) {
    if (e instanceof ApiHttpError && [401, 403, 404, 409].includes(e.status))
      mutationFailed(e)
    else setCreationError(true)
  }
  async function start(peer: string) {
    if (!directory?.canStart || busy) return
    const version = generation.current
    setStartPeer(peer)
    setCreationError(false)
    setBusy(true)
    try {
      const result = await createChat(team, peer)
      if (active.current && version === generation.current) {
        setStarting(false)
        if (mini?.openRoom) {
          setRefresh((value) => value + 1)
          mini.openRoom(result.id, t('Chat', 'Chat'))
          return
        }
        setSelectedKind('direct')
        setSelected(result.id)
        setSearch('')
        setPage(1)
        setRefresh((value) => value + 1)
      }
    } catch (e) {
      if (active.current && version === generation.current) creationFailed(e)
    } finally {
      if (active.current && version === generation.current) {
        setStartPeer(null)
        setBusy(false)
      }
    }
  }
  async function confirmReadmit() {
    if (!readmission || busy) return
    const version = generation.current
    setBusy(true)
    try {
      if (readmission.kind === 'direct') await readmitChat(team, readmission)
      else if (team && readmission.canJoin)
        await joinChatSpace(team, readmission)
      else throw new Error('Space requires identity verification')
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
      inFlight.current ||
      thread.requiresReadmission ||
      (!thread.canSend && body !== undefined)
    )
      return
    const snapshot = chatPendingOperation(
      pending.current,
      uncertain,
      threadKey,
      body,
      existing,
      chatOperationId,
    )
    if (!snapshot) return
    pending.current = snapshot
    body = snapshot.body
    existing = snapshot.existing
    if (!uncertain && !existing && body !== undefined) setDraft('')
    const { operation } = snapshot
    inFlight.current = true
    const outgoing: ChatMessage | null =
      !existing && body !== undefined
        ? {
            id: operation,
            own: true,
            author: t('You', 'Anda'),
            body,
            createdAt: new Date().toISOString(),
            timeLabel: '',
            state: 'sending',
          }
        : null
    if (outgoing) setSending({ key: threadKey, message: outgoing })
    miniRememberDraft?.(null)
    const version = generation.current
    setBusy(true)
    try {
      const receipt = await commitChatMessage(
        team,
        thread,
        operation,
        body,
        existing ?? undefined,
      )
      if (active.current && version === generation.current) {
        pending.current = null
        setSending(null)
        if (outgoing)
          setAcknowledged((previous) => [
            ...previous.filter((item) => item.key === threadKey).slice(-19),
            {
              key: threadKey,
              message: { ...outgoing, id: receipt, state: 'sent' },
            },
          ])
        if (existing && body !== undefined) setDraft('')
        setEditing(null)
        setDeleting(null)
        setUncertain(false)
        setRefresh((value) => value + 1)
      }
    } catch (e) {
      if (active.current && version === generation.current) {
        setSending(null)
        if (
          isChatDeliveryUncertain(
            e instanceof ApiHttpError ? e.status : undefined,
          )
        ) {
          setUncertain(true)
          // One actionable retry state, not an additional generic Sonner.
        } else {
          pending.current = null
          setUncertain(false)
          if (!existing && body !== undefined) setDraft((next) => next || body!)
          mutationFailed(e)
        }
      }
    } finally {
      if (active.current && version === generation.current) {
        inFlight.current = false
        setBusy(false)
      }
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
        thread.kind,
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
  function markVisibleRead(message: { id: string; sequence: number }) {
    if (
      !thread ||
      !threadKey ||
      !currentHistory ||
      thread.requiresReadmission ||
      !thread.recent ||
      document.visibilityState !== 'visible' ||
      !document.hasFocus() ||
      !currentHistory.messages.some(
        (row) =>
          row.id === message.id &&
          row.sequence === message.sequence &&
          row.state === 'active' &&
          !row.own,
      ) ||
      message.sequence <= thread.recent.readSequence
    )
      return
    const prior = readAttempt.current
    if (
      prior?.key === threadKey &&
      (prior.pending ||
        (prior.sequence >= message.sequence && Date.now() < prior.retryAfter))
    )
      return
    const attempt = {
      key: threadKey,
      sequence: message.sequence,
      pending: true,
      retryAfter: 0,
    }
    readAttempt.current = attempt
    const version = generation.current
    void markChatRead(team, thread, message)
      .then((sequence) => {
        if (
          !active.current ||
          version !== generation.current ||
          readAttempt.current !== attempt ||
          activeReadThreadKey.current !== attempt.key
        )
          return
        attempt.sequence = sequence
        attempt.retryAfter = Infinity
        // The mutation already signals peer tabs. Refresh this tab's launcher and rooms too.
        emitChatInvalidation('read')
      })
      .catch((error) => {
        if (
          !active.current ||
          version !== generation.current ||
          readAttempt.current !== attempt ||
          activeReadThreadKey.current !== attempt.key
        )
          return
        attempt.retryAfter = Date.now() + 15_000
        if (
          error instanceof ApiHttpError &&
          [401, 403, 404, 409].includes(error.status)
        )
          clearPrivate()
      })
      .finally(() => {
        attempt.pending = false
      })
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
        canStart:
          directory.canStart ||
          !!directory.spaces?.canCreateChannel ||
          !!directory.spaces?.canCreateGroup,
        conversations: entries.map((row) => ({
          id: row.id,
          kind: row.kind,
          title: row.name,
          initials: chatInitials(row.name),
          presence: row.presence,
          preview: row.requiresReadmission
            ? shouldRefreshDirectOnOpen(row, failedOpenReadmissionKey)
              ? t(
                  'Open chat · new messages only',
                  'Buka chat · hanya pesan baru',
                )
              : row.kind !== 'direct' && row.canJoin
                ? t('Join channel', 'Gabung channel')
                : t('Rejoin to continue', 'Gabung kembali untuk melanjutkan')
            : '',
          timeLabel: row.recent?.lastMessageAt
            ? time.format(new Date(row.recent.lastMessageAt))
            : '',
          unread: row.recent?.unreadCount ?? 0,
        })),
        thread:
          thread && currentHistory && !thread.requiresReadmission
            ? {
                conversationId: thread.id,
                title: thread.name,
                kind: thread.kind,
                description:
                  thread.kind === 'direct'
                    ? t('Direct conversation', 'Percakapan langsung')
                    : thread.kind === 'private_group'
                      ? t('Private group', 'Grup privat')
                      : t('Team channel', 'Channel tim'),
                presence: thread.presence,
                typing: typing.value,
                canSend: thread.canSend,
                hasOlder: !!currentHistory.cursor,
                loadingOlder: olderBusy,
                messages: [
                  ...currentHistory.messages.map((row) => ({
                    id: row.id,
                    own: row.own,
                    authorKey: row.author,
                    author: row.own
                      ? t('You', 'Anda')
                      : thread.kind === 'direct'
                        ? thread.name
                        : (row.authorLabel ??
                          t('Former participant', 'Mantan peserta')),
                    timeLabel: time.format(new Date(row.createdAt)),
                    createdAt: row.createdAt,
                    sequence: row.sequence,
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
                  ...unseenChatReceipts(
                    acknowledged,
                    threadKey,
                    new Set(currentHistory.messages.map((item) => item.id)),
                  ).map((row) => ({
                    ...row.message,
                    timeLabel: time.format(new Date(row.message.createdAt!)),
                  })),
                  ...(sending?.key === threadKey ? [sending.message] : []),
                ],
              }
            : undefined,
      }
    : {
        state: unavailable
          ? ('unavailable' as const)
          : error
            ? ('error' as const)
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
          busy: busy || (uncertain && !!deleting),
          retry: uncertain && !deleting,
          editing: !!editing,
          onChange: (value: string) => {
            if (!editing || !uncertain) {
              setDraft(value)
              if (!editing) typing.activity(!!value.trim())
            }
          },
          onBlur: () => typing.activity(false),
          onSubmit: () => {
            typing.activity(false)
            void commit(draft, editing)
          },
          onCancelEdit: () => {
            if (!uncertain) {
              setEditing(null)
              setDraft('')
            }
          },
        }
      : undefined
  async function createSpace() {
    if (
      !team ||
      !spaceCreating ||
      !directory?.spaces ||
      busy ||
      !spaceName.trim()
    )
      return
    if (
      spaceCreating === 'channel'
        ? !directory.spaces.canCreateChannel
        : !directory.spaces.canCreateGroup
    )
      return
    const version = generation.current
    setCreationError(false)
    setBusy(true)
    try {
      const result = await createChatSpace(
        team,
        spaceCreating,
        spaceName.trim(),
        spaceCreating === 'private_group' || privateChannel
          ? 'private'
          : 'team',
        directory.spaces.policyVersion,
      )
      if (active.current && version === generation.current) {
        setStarting(false)
        setSpaceCreating(null)
        setSpaceName('')
        setSearch('')
        setPage(1)
        setRefresh((value) => value + 1)
        if (mini?.openRoom)
          mini.openRoom(result.id, t('Chat', 'Chat'), spaceCreating)
        else {
          setSelectedKind(spaceCreating)
          setSelected(result.id)
        }
      }
    } catch (e) {
      if (active.current && version === generation.current) creationFailed(e)
    } finally {
      if (active.current && version === generation.current) setBusy(false)
    }
  }
  function openStart() {
    setCreationError(false)
    setStartPeer(null)
    setRecipients(null)
    setRecipientError(false)
    setStarting(true)
    setSpaceCreating(
      directory?.canStart
        ? null
        : directory?.spaces?.canCreateChannel
          ? 'channel'
          : 'private_group',
    )
    setSpaceName('')
    setPrivateChannel(false)
    setRecipientSearch('')
    setRecipientPage(1)
  }
  const selectSpace = (id: string, kind: ChatSpaceKind) => {
    if (busy || uncertain) return
    olderRequest.current?.abort()
    setSelectedKind(kind)
    setSelected(id)
    setHistory(null)
    setDraft('')
    setEditing(null)
    setAcknowledged([])
    pending.current = null
    setSearch('')
    setPage(1)
    setRefresh((value) => value + 1)
  }
  const lifecycleAuthority =
    !mini && team && workspace.state === 'ready' && directory?.spaces
      ? workspace.authorityKey
      : undefined
  const refreshSpaces = () => setRefresh((value) => value + 1)
  return (
    <div
      data-chat-runtime
      className={
        roomId
          ? mini?.fullHeight
            ? 'h-full min-w-0'
            : 'min-w-0'
          : workspace.state === 'ready' && workspace.thread
            ? 'min-w-0 space-y-3 max-md:[&>[data-page-header]]:hidden'
            : 'min-w-0 space-y-3'
      }
    >
      {header?.(
        workspace.state === 'ready' && workspace.canStart && !busy && !uncertain
          ? openStart
          : undefined,
      )}
      {uncertain && deleting && (
        <p role="alert" className="text-sm text-muted-foreground">
          {t(
            'Delivery not confirmed. Retry the same action; the original operation ID is retained.',
            'Pengiriman belum dikonfirmasi. Ulangi aksi yang sama; ID operasi sebelumnya tetap digunakan.',
          )}
        </p>
      )}
      <ChatWorkspace
        access={workspace}
        selfInitials={
          session.user?.name ? chatInitials(session.user.name) : undefined
        }
        compact={!!mini}
        compactFull={mini?.fullHeight}
        quickRoom={!!roomId}
        roomControls={mini?.roomControls}
        directoryActions={
          lifecycleAuthority &&
          team &&
          directory?.spaces && (
            <ChatSpaceLifecycle
              team={team}
              authorityKey={lifecycleAuthority}
              disabled={busy || uncertain}
              onRefresh={refreshSpaces}
              onSelect={selectSpace}
              canViewChannels={directory.spaces.canViewChannels}
              canViewGroups={directory.spaces.canViewGroups}
            />
          )
        }
        threadActions={
          lifecycleAuthority &&
          team &&
          thread &&
          thread.kind !== 'direct' &&
          !thread.requiresReadmission && (
            <ChatSpaceLifecycle
              team={team}
              authorityKey={lifecycleAuthority}
              disabled={busy || uncertain}
              onRefresh={refreshSpaces}
              onSelect={selectSpace}
              entry={thread}
              canViewChannels={false}
              canViewGroups={false}
            />
          )
        }
        composer={composer}
        onRetryConnection={() => {
          setError(false)
          setRefresh((value) => value + 1)
        }}
        threadError={!!threadKey && historyErrorKey === threadKey}
        onRetryThread={() => {
          setHistoryErrorKey(null)
          setRefresh((value) => value + 1)
        }}
        markdown={directory?.markdown ?? false}
        links={directory?.links ?? false}
        t={t}
        onSelect={choose}
        selectedId={selected}
        visibleThreadKey={
          currentHistory && thread && !thread.requiresReadmission
            ? `${team ?? 'app'}:${thread.id}:${thread.kind}`
            : undefined
        }
        backDisabled={busy || uncertain}
        initialScrollOffset={mini?.initialScrollOffset}
        onBack={() => {
          if (busy || uncertain) return
          if (roomId) {
            mini?.backToList?.()
            return
          }
          const back = () => {
            miniRememberDraft?.(null)
            setSelected(null)
            setDraft('')
            setHistory(null)
            setEditing(null)
            setAcknowledged([])
          }
          if (mini && draft.trim()) mini.requestDiscard(back)
          else back()
        }}
        directoryControls={{
          search,
          page,
          hasMore: directory?.hasMore ?? false,
          busy: busy || uncertain,
          onSearch: (value) => {
            setSearch(value)
            setPage(1)
          },
          onPage: (value) => {
            setPage(value)
          },
        }}
        onStart={header ? undefined : openStart}
        onLoadOlder={() => void older()}
        onVisibleRead={markVisibleRead}
        onEdit={
          mini
            ? undefined
            : (id) => {
                const row = currentHistory?.messages.find(
                  (value) => value.id === id,
                )
                if (
                  row?.state === 'active' &&
                  row.canEdit &&
                  !busy &&
                  !uncertain
                ) {
                  setEditing(row)
                  setDraft(row.body)
                }
              }
        }
        onDelete={
          mini
            ? undefined
            : (id) => {
                const row = currentHistory?.messages.find(
                  (value) => value.id === id,
                )
                if (
                  row?.state === 'active' &&
                  row.canDelete &&
                  !busy &&
                  !uncertain
                )
                  setDeleting(row)
              }
        }
      />
      <Dialog
        open={starting && workspace.state === 'ready' && !!workspace.canStart}
        onOpenChange={(open) => {
          if (!busy) setStarting(open)
        }}
      >
        <DialogContent
          size="sm"
          showCloseButton={false}
          className="gap-4 p-4 sm:p-5"
          onOpenAutoFocus={(event) => {
            if (!(event.target instanceof HTMLElement)) return
            event.preventDefault()
            const input = event.target.querySelector<HTMLInputElement>(
              'input:not([type="hidden"])',
            )
            ;(input ?? event.target).focus({ preventScroll: true })
          }}
        >
          <DialogHeader className="gap-1">
            <DialogTitle>{t('New chat', 'Chat baru')}</DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              {scopeLabel
                ? t('Start a conversation in', 'Mulai percakapan di') +
                  ' ' +
                  scopeLabel +
                  '.'
                : t(
                    'Start a conversation in this workspace.',
                    'Mulai percakapan di ruang kerja ini.',
                  )}
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-3 overflow-visible p-0 md:px-0">
            {directory?.spaces &&
              (directory.spaces.canCreateChannel ||
                directory.spaces.canCreateGroup) && (
                <ToggleGroup
                  type="single"
                  value={spaceCreating ?? 'direct'}
                  onValueChange={(value) => {
                    if (!value) return
                    setCreationError(false)
                    setSpaceCreating(
                      value === 'direct' ? null : (value as ChatSpaceKind),
                    )
                  }}
                  disabled={busy}
                  aria-label={t('Conversation type', 'Jenis percakapan')}
                  className="flex w-full items-stretch gap-1 rounded-lg bg-muted p-1"
                >
                  {directory.canStart && (
                    <ToggleGroupItem
                      value="direct"
                      className="h-auto min-h-11 min-w-0 flex-1 shrink px-1 py-1 text-xs whitespace-normal sm:min-h-10 data-[state=on]:bg-background data-[state=on]:shadow-sm aria-pressed:bg-background"
                    >
                      <MessageCircle aria-hidden className="size-4 shrink-0" />
                      {t('Direct', 'Langsung')}
                    </ToggleGroupItem>
                  )}
                  {directory.spaces.canCreateChannel && (
                    <ToggleGroupItem
                      value="channel"
                      className="h-auto min-h-11 min-w-0 flex-1 shrink px-1 py-1 text-xs whitespace-normal sm:min-h-10 data-[state=on]:bg-background data-[state=on]:shadow-sm aria-pressed:bg-background"
                    >
                      <Hash aria-hidden className="size-4 shrink-0" />
                      {t('Channel', 'Channel')}
                    </ToggleGroupItem>
                  )}
                  {directory.spaces.canCreateGroup && (
                    <ToggleGroupItem
                      value="private_group"
                      className="h-auto min-h-11 min-w-0 flex-1 shrink px-1 py-1 text-xs whitespace-normal sm:min-h-10 data-[state=on]:bg-background data-[state=on]:shadow-sm aria-pressed:bg-background"
                    >
                      <Users aria-hidden className="size-4 shrink-0" />
                      {t('Private group', 'Grup privat')}
                    </ToggleGroupItem>
                  )}
                </ToggleGroup>
              )}
            {spaceCreating ? (
              <form
                id={newChatFieldId + '-form'}
                onSubmit={(event) => {
                  event.preventDefault()
                  void createSpace()
                }}
                className="space-y-3"
              >
                <label className="block space-y-1.5 text-sm font-medium">
                  <span>
                    {spaceCreating === 'channel'
                      ? t('Channel name', 'Nama channel')
                      : t('Group name', 'Nama grup')}
                  </span>
                  <Input
                    value={spaceName}
                    maxLength={80}
                    placeholder={
                      spaceCreating === 'channel'
                        ? t('e.g. weekly-updates', 'mis. update-mingguan')
                        : t('e.g. Project leads', 'mis. Tim proyek')
                    }
                    onChange={(e) => {
                      setCreationError(false)
                      setSpaceName(e.target.value)
                    }}
                    disabled={busy}
                    className="min-h-11 sm:min-h-9"
                  />
                </label>
                {spaceCreating === 'channel' ? (
                  <label className="flex min-h-12 items-center gap-3 rounded-lg border px-3 py-2">
                    <LockKeyhole
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">
                        {t('Private channel', 'Channel privat')}
                      </span>
                      <span
                        id={newChatFieldId + '-privacy'}
                        className="block text-xs text-muted-foreground"
                      >
                        {privateChannel
                          ? t('Invitation only', 'Hanya dengan undangan')
                          : t(
                              'Eligible team members can join',
                              'Anggota tim yang memenuhi syarat dapat bergabung',
                            )}
                      </span>
                    </span>
                    <Switch
                      checked={privateChannel}
                      onCheckedChange={(checked) => {
                        setCreationError(false)
                        setPrivateChannel(checked)
                      }}
                      disabled={busy}
                      aria-label={t('Private channel', 'Channel privat')}
                      aria-describedby={newChatFieldId + '-privacy'}
                    />
                  </label>
                ) : (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <LockKeyhole className="size-3.5 shrink-0" aria-hidden />
                    {t(
                      'Members join by invitation only.',
                      'Anggota bergabung hanya dengan undangan.',
                    )}
                  </div>
                )}
              </form>
            ) : (
              directory?.canStart && (
                <>
                  <InputGroup className="min-h-11 sm:min-h-9">
                    <InputGroupAddon align="inline-start">
                      <Search aria-hidden />
                    </InputGroupAddon>
                    <InputGroupInput
                      type="search"
                      aria-label={t('Find a recipient', 'Cari penerima')}
                      placeholder={t('Search people…', 'Cari orang…')}
                      value={recipientSearch}
                      disabled={busy}
                      onChange={(e) => {
                        setCreationError(false)
                        setRecipientSearch(e.target.value)
                        setRecipientPage(1)
                        setRecipients(null)
                        setRecipientError(false)
                      }}
                    />
                  </InputGroup>
                  <div
                    className="max-h-[min(15rem,38dvh)] space-y-0.5 overflow-y-auto overscroll-contain"
                    aria-busy={!recipients && !recipientError}
                  >
                    {recipientError ? (
                      <div
                        role="alert"
                        className="grid min-h-20 place-content-center justify-items-center gap-2 p-3 text-center text-sm text-muted-foreground"
                      >
                        {t(
                          'Could not load recipients',
                          'Gagal memuat penerima',
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setRecipientError(false)
                            setRecipients(null)
                            setRecipientAttempt((v) => v + 1)
                          }}
                        >
                          {t('Retry', 'Coba lagi')}
                        </Button>
                      </div>
                    ) : !recipients ? (
                      <div
                        className="space-y-0.5"
                        aria-label={t('Loading recipients', 'Memuat penerima')}
                      >
                        {[0, 1].map((i) => (
                          <div
                            key={i}
                            className="flex min-h-12 items-center gap-2.5 px-2 py-2"
                          >
                            <Skeleton className="size-9 shrink-0 rounded-full" />
                            <Skeleton className="h-4 w-2/3" />
                          </div>
                        ))}
                      </div>
                    ) : recipients.recipients.length === 0 ? (
                      <div className="grid min-h-20 place-content-center p-3 text-center text-sm text-muted-foreground">
                        {recipientSearch.trim()
                          ? t(
                              'No matching recipients',
                              'Penerima tidak ditemukan',
                            )
                          : t(
                              'No eligible recipients',
                              'Tidak ada penerima yang memenuhi syarat',
                            )}
                      </div>
                    ) : (
                      recipients.recipients.map((row) => (
                        <Button
                          key={row.id}
                          className="h-auto min-h-12 w-full justify-start gap-2.5 px-2 py-1.5 text-left whitespace-normal"
                          variant="ghost"
                          disabled={busy}
                          aria-busy={busy && startPeer === row.id}
                          onClick={() => void start(row.id)}
                        >
                          <span
                            aria-hidden="true"
                            className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-xs text-muted-foreground"
                          >
                            {chatInitials(row.name)}
                          </span>
                          <span className="min-w-0 flex-1 wrap-anywhere">
                            {row.name}
                          </span>
                          {busy && startPeer === row.id ? (
                            <LoaderCircle
                              className="size-4 shrink-0 motion-safe:animate-spin"
                              aria-hidden
                            />
                          ) : (
                            <ArrowRight
                              className="size-4 shrink-0 text-muted-foreground"
                              aria-hidden
                            />
                          )}
                        </Button>
                      ))
                    )}
                  </div>
                </>
              )
            )}
            {creationError && (
              <p role="alert" className="text-sm text-destructive">
                {t(
                  'Could not confirm this conversation. Please try again.',
                  'Percakapan belum terkonfirmasi. Silakan coba lagi.',
                )}
              </p>
            )}
          </DialogBody>
          <DialogFooter
            layout="attached"
            className="flex-row items-center justify-end -mx-4 border-t bg-transparent px-4 pt-3 pb-0 md:px-5 md:pb-0 sm:-mx-5"
          >
            {!spaceCreating && (recipientPage > 1 || recipients?.hasMore) && (
              <div className="mr-auto flex items-center gap-1">
                <Button
                  variant="outline"
                  size="icon-sm"
                  className="min-h-9 min-w-9"
                  aria-label={t('Previous', 'Sebelumnya')}
                  disabled={recipientPage === 1 || busy}
                  onClick={() => {
                    setRecipientPage((v) => v - 1)
                    setRecipients(null)
                  }}
                >
                  <ChevronLeft aria-hidden />
                </Button>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {recipientPage}
                </span>
                <Button
                  variant="outline"
                  size="icon-sm"
                  className="min-h-9 min-w-9"
                  aria-label={t('Next', 'Berikutnya')}
                  disabled={!recipients?.hasMore || busy}
                  onClick={() => {
                    setRecipientPage((v) => v + 1)
                    setRecipients(null)
                  }}
                >
                  <ChevronRight aria-hidden />
                </Button>
              </div>
            )}
            <Button
              variant="outline"
              className="min-h-11 sm:min-h-9"
              disabled={busy}
              onClick={() => setStarting(false)}
            >
              {t('Cancel', 'Batal')}
            </Button>
            {spaceCreating && (
              <Button
                type="submit"
                form={newChatFieldId + '-form'}
                className="min-h-11 sm:min-h-9"
                disabled={busy || !spaceName.trim()}
                aria-busy={busy}
              >
                {busy && (
                  <LoaderCircle
                    className="size-4 motion-safe:animate-spin"
                    aria-hidden
                  />
                )}
                {busy
                  ? t('Creating…', 'Membuat…')
                  : spaceCreating === 'channel'
                    ? t('Create channel', 'Buat channel')
                    : t('Create group', 'Buat grup')}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {team &&
        readmission &&
        readmission.kind !== 'direct' &&
        !readmission.canJoin &&
        readmission.canReadmit && (
          <AccessProofDialog
            accountId={session.user?.id ?? ''}
            title={t('Rejoin conversation', 'Gabung kembali')}
            description={t(
              'Only new messages will be available after you rejoin.',
              'Hanya pesan baru tersedia setelah bergabung kembali.',
            )}
            summary={<p className="text-sm">{readmission.name}</p>}
            actionLabel={t('Rejoin', 'Gabung kembali')}
            authorityReady={entries.some(
              (row) =>
                row.id === readmission.id &&
                row.kind === readmission.kind &&
                row.epoch === readmission.epoch &&
                row.canReadmit &&
                row.roster === readmission.roster,
            )}
            onClose={() => {
              setReadmission(null)
              setSelected(null)
            }}
            onCommit={async () => {
              const version = generation.current
              await readmitChatSpace(team, readmission)
              if (active.current && generation.current === version) {
                setReadmission(null)
                setHistory(null)
                setRefresh((value) => value + 1)
              }
            }}
            onError={() => {}}
          />
        )}
      <Dialog
        open={
          !!readmission &&
          (readmission.kind === 'direct' || readmission.canJoin)
        }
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
              {readmission?.kind !== 'direct' && readmission?.canJoin
                ? t('Join channel?', 'Gabung channel?')
                : t('Rejoin conversation?', 'Gabung kembali ke percakapan?')}
            </DialogTitle>
            <DialogDescription>
              {readmission?.kind !== 'direct' && readmission?.canJoin
                ? t(
                    'You can read messages from the time you join.',
                    'Anda dapat membaca pesan sejak bergabung.',
                  )
                : t(
                    'You can read new messages after rejoining. Earlier messages remain unavailable.',
                    'Anda dapat membaca pesan baru setelah bergabung kembali. Pesan sebelumnya tetap tidak tersedia.',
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
              {readmission?.kind !== 'direct' && readmission?.canJoin
                ? t('Join', 'Gabung')
                : t('Rejoin', 'Gabung kembali')}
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
