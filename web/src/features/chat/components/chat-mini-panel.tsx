import type { ChatFocusKind } from '../chat-scope-state'
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  MessageSquare,
  MessagesSquare,
  Minus,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogHeader,
  DialogBody,
} from '@/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from '@/components/ui/alert-dialog'
import { SearchableOptionSelect } from '@/components/shared/option-select'
import {
  hasOwnedLayer,
  bareShortcut,
} from '@/components/shared/keyboard-shortcuts'
import { useAuthLanguage } from '@/features/auth'
import { subscribeChatInvalidation } from '@/features/realtime/chat-invalidation'
import { notifyPortal } from '@/components/shared/notify-portal'
import type { ChatNoticeQuickOpen } from '@/features/account/api/notification-action-state'
import { selectedChatTeam } from '../chat-scope-state'
import {
  backToQuickChatList,
  dismissQuickChatRoom,
  quickChatScrollOffset,
  miniDraftForRoom,
  openQuickChatRoom,
  quickChatCapacity,
  quickChatRoomKey,
  QUICK_CHAT_ROOM_LIMIT,
  setQuickChatExpanded,
  visibleQuickChatRooms,
  type MiniChatDraft,
  type QuickChatRoom,
} from '../mini-chat-state'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

const ChatDirectRuntime = lazy(() =>
  import('./chat-direct-runtime').then((module) => ({
    default: module.ChatDirectRuntime,
  })),
)
const subscribe = (notify: () => void) => {
  window.addEventListener('resize', notify)
  return () => window.removeEventListener('resize', notify)
}
const snapshot = () => quickChatCapacity(window.innerWidth)
const nullDraft = () => null
const ignoreDraft = () => undefined

type RuntimeState = { dirty: boolean; busy: boolean }
const cleanRuntime: RuntimeState = { dirty: false, busy: false }

/** Only room IDs, transient labels and validated unsent drafts outlive a collapsed runtime. */
export function ChatMiniPanel({
  visible,
  application,
  teams,
  openFull,
  unreadCount = 0,
  noticeOpenRef,
}: {
  visible: boolean
  application: boolean
  teams: readonly { id: string; name: string }[]
  openFull: (team?: string, conversation?: string, kind?: ChatFocusKind) => void
  unreadCount?: number
  noticeOpenRef?: RefObject<ChatNoticeQuickOpen | null>
}) {
  const { t } = useAuthLanguage()
  const capacity = useSyncExternalStore(subscribe, snapshot, () => 1)
  const mobile = capacity === 1
  const [picker, setPicker] = useState(false)
  const [pickerState, setPickerState] = useState(cleanRuntime)
  const [selectedTeam, setSelectedTeam] = useState<string>()
  const [rooms, setRooms] = useState<QuickChatRoom[]>([])
  const [runtime, setRuntime] = useState<Record<string, RuntimeState>>({})
  const drafts = useRef(new Map<string, MiniChatDraft>())
  const [scrollOffsets, setScrollOffsets] = useState<Record<string, number>>({})
  const pickerTitle = useRef<HTMLHeadingElement>(null)
  const launcher = useRef<HTMLButtonElement>(null)
  const [confirmation, setConfirmation] = useState<{
    keys: string[]
    action: () => void
  } | null>(null)
  const team = selectedChatTeam(teams, selectedTeam)
  const scope = application ? 'app' : team?.id
  const shown = visible && (application || teams.length > 0)
  const [previousScope, setPreviousScope] = useState(scope)
  const [previousShown, setPreviousShown] = useState(shown)
  if (previousScope !== scope) {
    setPreviousScope(scope)
    setScrollOffsets({})
    setRooms([])
    setRuntime({})
    setConfirmation(null)
  }
  if (previousShown !== shown) {
    setPreviousShown(shown)
    if (!shown) {
      setPicker(false)
      setPickerState(cleanRuntime)
    }
  }
  const scopeRooms = rooms.filter((room) => room.scope === scope)
  const visibleRooms =
    shown && !(mobile && picker)
      ? visibleQuickChatRooms(scopeRooms, scope, capacity)
      : []
  const expandedKeys = new Set(visibleRooms.map(quickChatRoomKey))
  // Opening the mobile index temporarily hides an expanded room, not an intentional minimize.
  const liveRoomKeys = new Set(
    visibleQuickChatRooms(scopeRooms, scope, capacity).map(quickChatRoomKey),
  )
  const chips = scopeRooms.filter(
    (room) => !liveRoomKeys.has(quickChatRoomKey(room)),
  )
  const anyBusy =
    pickerState.busy ||
    scopeRooms.some((room) => runtime[quickChatRoomKey(room)]?.busy)
  const scopeRef = useRef(scope)

  useEffect(() => {
    if (scopeRef.current === scope) return
    scopeRef.current = scope
    drafts.current.clear()
  }, [scope])
  useEffect(() => {
    // Collapsed rooms have no reader. A fresh admitted directory read restores the label.
    const scrubLabels = () => {
      setScrollOffsets({})
      setRooms((current) =>
        current.map((room) =>
          room.label === null ? room : { ...room, label: null },
        ),
      )
    }
    const visibility = () => {
      if (document.visibilityState !== 'visible') scrubLabels()
    }
    const unsubscribe = subscribeChatInvalidation((reason) => {
      if (reason !== 'read') scrubLabels()
    })
    window.addEventListener('offline', scrubLabels)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      unsubscribe()
      window.removeEventListener('offline', scrubLabels)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [])
  useEffect(() => {
    const guard = (event: Event) => {
      if (
        drafts.current.size ||
        Object.values(runtime).some((state) => state.dirty || state.busy)
      )
        event.preventDefault()
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [runtime])

  const rememberDraft = useCallback(
    (room: QuickChatRoom, draft: MiniChatDraft | null) => {
      const key = quickChatRoomKey(room)
      if (scopeRef.current !== room.scope) return
      const valid = miniDraftForRoom(draft, room)
      if (valid) drafts.current.set(key, valid)
      else drafts.current.delete(key)
    },
    [],
  )
  const getDraft = useCallback(
    (room: QuickChatRoom) =>
      miniDraftForRoom(drafts.current.get(quickChatRoomKey(room)), room),
    [],
  )
  const onState = useCallback((key: string, state: RuntimeState) => {
    setRuntime((previous) =>
      previous[key]?.dirty === state.dirty && previous[key]?.busy === state.busy
        ? previous
        : { ...previous, [key]: state },
    )
  }, [])
  const updateLabel = useCallback((key: string, label: string) => {
    setRooms((previous) =>
      previous.map((room) =>
        quickChatRoomKey(room) === key && room.label !== label
          ? { ...room, label }
          : room,
      ),
    )
  }, [])
  const remove = useCallback((key: string) => {
    drafts.current.delete(key)
    setScrollOffsets((previous) => {
      const next = { ...previous }
      delete next[key]
      return next
    })
    setRooms((previous) =>
      previous.filter((room) => quickChatRoomKey(room) !== key),
    )
    setRuntime((previous) => {
      const next = { ...previous }
      delete next[key]
      return next
    })
  }, [])
  function dismiss(key: string) {
    if (runtime[key]?.busy) return
    // Removing the tray entry is not deleting the conversation or its draft.
    setRooms((previous) => dismissQuickChatRoom(previous, key))
    setRuntime((previous) => {
      const next = { ...previous }
      delete next[key]
      return next
    })
    setScrollOffsets((previous) => {
      const next = { ...previous }
      delete next[key]
      return next
    })
  }
  const minimize = useCallback(
    (key: string, offset?: number, focusRestore = false) => {
      if (offset !== undefined)
        setScrollOffsets((previous) => ({ ...previous, [key]: offset }))
      setRooms((previous) => setQuickChatExpanded(previous, key, false))
      if (focusRestore)
        requestAnimationFrame(() => {
          const chip = Array.from(
            document.querySelectorAll<HTMLButtonElement>(
              '[data-chat-restore-key]',
            ),
          ).find((button) => button.dataset.chatRestoreKey === key)
          ;(chip ?? launcher.current)?.focus({ preventScroll: true })
        })
    },
    [],
  )
  function backToList(key: string, offset: number | undefined) {
    if (!scope || !scopeRooms.some((room) => quickChatRoomKey(room) === key))
      return
    if (offset !== undefined)
      setScrollOffsets((previous) => ({ ...previous, [key]: offset }))
    setRooms((previous) => backToQuickChatList(previous, scope, key))
    setPicker(true)
  }
  function focusPicker(event: Event) {
    event.preventDefault()
    pickerTitle.current?.focus({ preventScroll: true })
  }
  function requestDiscard(keys: string[], action: () => void) {
    if (keys.some((key) => runtime[key]?.busy)) return
    if (keys.some((key) => runtime[key]?.dirty || drafts.current.has(key)))
      setConfirmation({ keys, action })
    else action()
  }
  function changePicker(open: boolean) {
    if (open || !pickerState.busy) setPicker(open)
  }
  function goFull(conversation?: string, kind?: ChatFocusKind) {
    if (anyBusy) return
    setPicker(false)
    setRooms((current) => current.map((room) => ({ ...room, expanded: false })))
    openFull(team?.id, conversation, kind)
  }
  function openRoom(conversation: string, label: string, kind?: ChatFocusKind) {
    if (!scope) return
    const newRoom = { scope, conversation, label, ...(kind ? { kind } : {}) }
    if (
      scopeRooms.length >= QUICK_CHAT_ROOM_LIMIT &&
      !scopeRooms.some(
        (room) => quickChatRoomKey(room) === quickChatRoomKey(newRoom),
      )
    ) {
      notifyPortal({
        variant: 'info',
        title: t(
          'Remove a minimized room from the Chat list before opening another.',
          'Hapus ruang yang diminimalkan dari daftar Chat sebelum membuka yang lain.',
        ),
      })
      return
    }
    setRooms((previous) =>
      openQuickChatRoom(
        previous.filter((room) => room.scope === scope),
        newRoom,
      ),
    )
    setPicker(false)
    setPickerState(cleanRuntime)
  }
  useEffect(() => {
    if (!noticeOpenRef) return
    const openNotice: ChatNoticeQuickOpen = (target) => {
      if (!shown || scope !== target.scope) return false
      if (anyBusy) {
        notifyPortal({
          variant: 'info',
          title: t(
            'Finish the current chat action first.',
            'Selesaikan aksi chat saat ini terlebih dahulu.',
          ),
        })
        return true
      }
      // A notice contributes only the exact conversation ID; the admitted directory supplies any label.
      openRoom(target.conversation, t('Chat', 'Chat'), target.kind)
      return true
    }
    noticeOpenRef.current = openNotice
    return () => {
      if (noticeOpenRef.current === openNotice) noticeOpenRef.current = null
    }
  })
  function restore(key: string) {
    setRooms((previous) => setQuickChatExpanded(previous, key, true))
    setPicker(false)
  }
  const pickerHeader = (
    <header className="flex min-h-14 items-center justify-between gap-2 border-b px-3 py-1.5">
      <div className="min-w-0 flex-1">
        <h2
          ref={pickerTitle}
          tabIndex={-1}
          className="text-sm font-semibold outline-none"
        >
          {t('Chats', 'Chat')}
        </h2>
        {!application && teams.length === 1 && team && (
          <p className="truncate text-xs text-muted-foreground">{team.name}</p>
        )}
      </div>
      <div className="flex items-center gap-1">
        <Button
          size="icon"
          className="size-11 shrink-0"
          variant="text"
          aria-label={t('Open full Chat', 'Buka Chat lengkap')}
          disabled={anyBusy || !scope}
          onClick={() => goFull()}
        >
          <ArrowUpRight aria-hidden="true" />
        </Button>
        <Button
          size="icon"
          className="size-11 shrink-0"
          variant="text"
          aria-label={t('Minimize quick chat', 'Minimalkan chat cepat')}
          disabled={pickerState.busy}
          onClick={() => changePicker(false)}
        >
          <Minus aria-hidden="true" />
        </Button>
      </div>
    </header>
  )
  const pickerBody = (
    <>
      {!application && teams.length > 1 && (
        <div className="border-b p-3">
          <SearchableOptionSelect
            label={t('Chat team', 'Tim chat')}
            hideLabel
            value={team?.id ?? ''}
            options={teams.map((x) => ({ value: x.id, label: x.name }))}
            compact
            allowClear={false}
            disabled={scopeRooms.length > 0}
            onChange={(id) => {
              if (!scopeRooms.length && teams.some((x) => x.id === id))
                requestDiscard([...drafts.current.keys()], () =>
                  setSelectedTeam(id),
                )
            }}
          />
          {scopeRooms.length > 0 && teams.length > 1 && (
            <p className="mt-2 text-xs text-muted-foreground">
              {t(
                'Remove tracked rooms before changing teams.',
                'Hapus ruang tercatat sebelum mengganti tim.',
              )}
            </p>
          )}
        </div>
      )}
      {scope ? (
        <Suspense fallback={<Skeleton className="m-3 h-52" />}>
          <ChatDirectRuntime
            key={scope}
            team={application ? undefined : team?.id}
            scopeLabel={team?.name}
            authorityReady={true}
            mini={{
              getDraft: nullDraft,
              rememberDraft: ignoreDraft,
              onState: setPickerState,
              requestDiscard: (action) => action(),
              openRoom,
              openFull: () => goFull(),
              fullHeight: mobile,
            }}
          />
        </Suspense>
      ) : (
        <p className="p-6 text-center text-sm text-muted-foreground">
          {t(
            'Choose a team to open its conversations.',
            'Pilih tim untuk membuka percakapan.',
          )}
        </p>
      )}
    </>
  )

  const launcherLabel =
    unreadCount > 0
      ? t(
          `Open chat, ${unreadCount} unread messages`,
          `Buka chat, ${unreadCount} pesan belum dibaca`,
        )
      : t('Open quick chat', 'Buka chat cepat')
  const launcherContent = (
    <>
      <MessagesSquare className="size-5" aria-hidden="true" />
      {unreadCount > 0 && (
        <span
          aria-hidden="true"
          data-chat-launcher-badge
          className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full border-2 border-card bg-primary px-1 text-[10px] font-semibold leading-none text-primary-foreground"
        >
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </>
  )

  return (
    <>
      {shown && (
        <div
          className="fixed bottom-16 right-4 z-30 flex max-w-[calc(100vw-2rem)] items-end gap-2 sm:right-6"
          data-quick-chat-controls
        >
          {chips.length > 0 && (
            <div
              className="flex max-w-[calc(100vw-6rem)] items-center gap-1 overflow-x-auto rounded-xl border bg-card p-1 shadow-md"
              aria-label={t('Minimized chats', 'Chat diminimalkan')}
            >
              {chips.map((room, index) => {
                const key = quickChatRoomKey(room)
                return (
                  <div
                    key={key}
                    className="flex shrink-0 items-center rounded-lg bg-muted/50"
                  >
                    <Button
                      size="sm"
                      variant="text"
                      className="max-w-44 min-h-11 justify-start rounded-r-none sm:min-h-9"
                      aria-label={t(
                        `Restore ${room.label ?? `chat ${index + 1}`}`,
                        `Pulihkan ${room.label ?? `chat ${index + 1}`}`,
                      )}
                      data-chat-restore-key={key}
                      onClick={() => restore(key)}
                    >
                      <MessageSquare aria-hidden="true" />
                      <span className="truncate">
                        {room.label ??
                          t(`Chat ${index + 1}`, `Chat ${index + 1}`)}
                      </span>
                      {runtime[key]?.dirty && (
                        <span
                          className="size-1.5 shrink-0 rounded-full bg-warning"
                          aria-label={t('Unsent draft', 'Draf belum dikirim')}
                        />
                      )}
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="text"
                      className="size-11 shrink-0 rounded-l-none text-muted-foreground sm:size-8"
                      disabled={runtime[key]?.busy}
                      aria-label={t(
                        `Dismiss minimized ${room.label ?? `chat ${index + 1}`}`,
                        `Tutup chat diminimalkan ${room.label ?? index + 1}`,
                      )}
                      onClick={(event) => {
                        dismiss(key)
                        if (event.detail === 0)
                          requestAnimationFrame(() =>
                            launcher.current?.focus({ preventScroll: true }),
                          )
                      }}
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                )
              })}
            </div>
          )}
          {mobile ? (
            <Button
              ref={launcher}
              type="button"
              size="icon"
              className="relative size-12 shrink-0 rounded-full shadow-md"
              aria-label={launcherLabel}
              onClick={() => setPicker(true)}
            >
              {launcherContent}
            </Button>
          ) : (
            <Popover open={picker} onOpenChange={changePicker}>
              <PopoverTrigger asChild>
                <Button
                  ref={launcher}
                  type="button"
                  size="icon"
                  className="relative size-12 shrink-0 rounded-full shadow-md"
                  aria-label={launcherLabel}
                >
                  {launcherContent}
                </Button>
              </PopoverTrigger>
              <PopoverContent
                onOpenAutoFocus={focusPicker}
                side="top"
                align="end"
                sideOffset={12}
                collisionPadding={12}
                aria-label={t('Quick chat', 'Chat cepat')}
                className="w-[min(23rem,calc(100vw-2rem))] max-h-[calc(100dvh-8rem)] gap-0 overflow-y-auto p-0 motion-reduce:animate-none"
              >
                {pickerHeader}
                {pickerBody}
              </PopoverContent>
            </Popover>
          )}
        </div>
      )}
      {shown && mobile && picker && (
        <Dialog open onOpenChange={changePicker}>
          <DialogContent
            size="full"
            showCloseButton={false}
            onOpenAutoFocus={focusPicker}
          >
            <DialogHeader className="sr-only">
              <DialogTitle>{t('Quick chat', 'Chat cepat')}</DialogTitle>
              <DialogDescription>
                {t('Choose a conversation', 'Pilih percakapan')}
              </DialogDescription>
            </DialogHeader>
            {pickerHeader}
            <DialogBody className="p-0">{pickerBody}</DialogBody>
          </DialogContent>
        </Dialog>
      )}
      <div
        className={cn(
          'pointer-events-none fixed z-30 flex max-w-[calc(100vw-2rem)] items-end gap-2',
          mobile
            ? 'bottom-32 right-4'
            : chips.length > 0
              ? 'bottom-32 right-6'
              : 'bottom-16 right-20',
        )}
        data-quick-chat-rooms
      >
        {scopeRooms.map((room) => {
          const key = quickChatRoomKey(room)
          const expanded = expandedKeys.has(key)
          const state = runtime[key] ?? cleanRuntime
          if (!expanded && !state.busy) return null
          return (
            <QuickRoomPanel
              key={key}
              room={room}
              team={application ? undefined : team?.id}
              scopeLabel={team?.name}
              expanded={expanded}
              mobile={mobile}
              busy={state.busy}
              getDraft={getDraft}
              rememberDraft={rememberDraft}
              onState={onState}
              onLabel={updateLabel}
              onInvalid={remove}
              onMinimize={minimize}
              onBack={backToList}
              initialScrollOffset={scrollOffsets[key]}
              openFull={() => goFull(room.conversation, room.kind)}
              requestDiscard={(action) => requestDiscard([key], action)}
            />
          )
        })}
      </div>
      {confirmation && shown && (
        <AlertDialog
          open
          onOpenChange={(open) => {
            if (!open) setConfirmation(null)
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {t(
                  'Discard unsent messages?',
                  'Buang pesan yang belum dikirim?',
                )}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {t(
                  'The selected chat drafts will be removed. Other rooms are not affected.',
                  'Draf chat yang dipilih akan dihapus. Ruang lainnya tidak terpengaruh.',
                )}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>
                {t('Keep drafts', 'Simpan draf')}
              </AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  if (confirmation.keys.some((key) => runtime[key]?.busy))
                    return
                  confirmation.keys.forEach((key) => drafts.current.delete(key))
                  const action = confirmation.action
                  setConfirmation(null)
                  action()
                }}
              >
                {t('Discard', 'Buang')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  )
}

function QuickRoomPanel({
  room,
  team,
  scopeLabel,
  expanded,
  mobile,
  busy,
  getDraft,
  rememberDraft,
  onState,
  onLabel,
  onInvalid,
  onMinimize,
  onBack,
  initialScrollOffset,
  openFull,
  requestDiscard,
}: {
  room: QuickChatRoom
  team?: string
  scopeLabel?: string
  expanded: boolean
  mobile: boolean
  busy: boolean
  getDraft: (room: QuickChatRoom) => MiniChatDraft | null
  rememberDraft: (room: QuickChatRoom, draft: MiniChatDraft | null) => void
  onState: (key: string, state: RuntimeState) => void
  onLabel: (key: string, label: string) => void
  onInvalid: (key: string) => void
  onMinimize: (key: string, offset?: number, focusRestore?: boolean) => void
  onBack: (key: string, offset: number | undefined) => void
  initialScrollOffset?: number
  openFull: () => void
  requestDiscard: (action: () => void) => void
}) {
  const { t } = useAuthLanguage()
  const { scope, conversation } = room
  const key = quickChatRoomKey(room)
  const identity = useRef({
    scope,
    conversation,
    kind: room.kind,
    label: null,
    expanded: true,
  })
  const cached = useCallback(() => getDraft(identity.current), [getDraft])
  const remember = useCallback(
    (draft: MiniChatDraft | null) => rememberDraft(identity.current, draft),
    [rememberDraft],
  )
  const changed = useCallback(
    (state: RuntimeState) => onState(key, state),
    [onState, key],
  )
  const label = useCallback(
    (name: string) => onLabel(key, name),
    [onLabel, key],
  )
  const invalid = useCallback(() => onInvalid(key), [onInvalid, key])
  const panel = useRef<HTMLElement>(null)
  function historyOffset() {
    const history = panel.current?.querySelector<HTMLElement>(
      '[data-chat-message-history]',
    )
    return history
      ? quickChatScrollOffset(
          history.scrollHeight,
          history.clientHeight,
          history.scrollTop,
        )
      : undefined
  }
  function back() {
    onBack(key, historyOffset())
  }
  function collapse(focusRestore = false) {
    onMinimize(key, historyOffset(), focusRestore)
  }
  useEffect(() => {
    if (mobile && expanded) panel.current?.focus({ preventScroll: true })
  }, [mobile, expanded])
  const roomActions = (
    <div className="flex shrink-0 items-center gap-0.5">
      <Button
        variant="text"
        size="icon"
        className={cn('shrink-0', mobile ? 'size-11' : 'size-8')}
        aria-label={t('Minimize chat', 'Minimalkan chat')}
        disabled={busy}
        onClick={(event) => collapse(event.detail === 0)}
      >
        <Minus aria-hidden="true" />
      </Button>
      <Button
        variant="text"
        size="icon"
        className={cn('shrink-0', mobile ? 'size-11' : 'size-8')}
        aria-label={t('Open full Chat', 'Buka Chat lengkap')}
        disabled={busy}
        onClick={openFull}
      >
        <ArrowUpRight aria-hidden="true" />
      </Button>
    </div>
  )
  return (
    <section
      ref={panel}
      tabIndex={-1}
      role={mobile && expanded ? 'dialog' : undefined}
      aria-modal={mobile && expanded ? true : undefined}
      aria-label={room.label ?? t('Quick conversation', 'Percakapan cepat')}
      data-quick-chat-room
      className={cn(
        'pointer-events-auto min-w-0 overflow-hidden border bg-card shadow-inspector motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-150 motion-reduce:transition-none',
        mobile
          ? 'fixed inset-0 z-40 flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]'
          : 'w-[22rem] max-w-[calc(100vw-2rem)] rounded-xl',
        !expanded && 'hidden',
      )}
      onKeyDown={(event) => {
        if (
          mobile &&
          expanded &&
          event.key === 'Tab' &&
          !event.defaultPrevented &&
          !hasOwnedLayer(document)
        ) {
          const targets = Array.from(
            event.currentTarget.querySelectorAll<HTMLElement>(
              'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]',
            ),
          ).filter((element) => element.getClientRects().length > 0)
          const first = targets[0],
            last = targets.at(-1)
          if (
            first &&
            last &&
            (event.shiftKey
              ? document.activeElement === first ||
                document.activeElement === event.currentTarget
              : document.activeElement === last)
          ) {
            event.preventDefault()
            ;(event.shiftKey ? last : first).focus()
          }
        }
        if (
          event.key !== 'Escape' ||
          event.defaultPrevented ||
          !expanded ||
          !bareShortcut(event.nativeEvent) ||
          event.nativeEvent.isComposing ||
          event.nativeEvent.keyCode === 229 ||
          hasOwnedLayer(document) ||
          !(event.target instanceof Node) ||
          !event.currentTarget.contains(event.target)
        )
          return
        event.preventDefault()
        event.stopPropagation()
        if (
          !busy &&
          !event.currentTarget.querySelector(
            '[data-chat-composer-layout] button[type="submit"][aria-busy="true"]',
          )
        )
          collapse(true)
      }}
    >
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        <Suspense
          fallback={
            <>
              <header className="flex min-h-12 items-center gap-1 border-b px-2">
                {mobile && (
                  <Button
                    variant="text"
                    size="icon"
                    type="button"
                    className="size-11 shrink-0"
                    aria-label={t(
                      'Back to conversations',
                      'Kembali ke percakapan',
                    )}
                    disabled={busy}
                    onClick={back}
                  >
                    <ArrowLeft aria-hidden="true" />
                  </Button>
                )}
                <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">
                  {room.label ?? t('Chat', 'Chat')}
                </h2>
                {roomActions}
              </header>
              <Skeleton className="m-3 h-52" />
            </>
          }
        >
          <ChatDirectRuntime
            team={team}
            scopeLabel={scopeLabel}
            authorityReady={expanded || busy}
            mini={{
              roomId: conversation,
              roomKind: room.kind,
              roomControls: {
                label: room.label ?? t('Chat', 'Chat'),
                actions: roomActions,
              },
              fullHeight: mobile,
              getDraft: cached,
              rememberDraft: remember,
              onState: changed,
              onRoomLabel: label,
              onRoomInvalid: invalid,
              backToList: back,
              initialScrollOffset,
              requestDiscard,
              openFull,
            }}
          />
        </Suspense>
      </div>
    </section>
  )
}
