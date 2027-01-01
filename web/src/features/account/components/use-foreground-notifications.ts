import { useLayoutEffect, useRef, type RefObject } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate, useRouter } from '@tanstack/react-router'
import { toast } from 'sonner'
import { notifyPortal } from '@/components/shared/notify-portal'
import { useAuthLanguage } from '@/features/auth'
import {
  authBoundaryIdentity,
  sessionKey,
  type Session,
} from '@/features/auth/api/session-state'
import { subscribeForegroundNotificationInvalidation } from '@/features/realtime/foreground-notification-invalidation'
import { usePolicyRealtimeStatus } from '@/features/realtime/policy-realtime-status'
import {
  getJson,
  assertPortalPrefix,
  ApiResponseError,
} from '@/services/api/client'
import { sessionMutation } from '@/services/api/session-mutation'
import { accountInboxPrefix } from '../api/account-inbox-query'
import { markAccountNotificationsRead } from '../api/account-notifications'
import {
  notificationRouteOpened,
  type ChatNoticeQuickOpen,
} from '../api/notification-action-state'
import { announcementScopeLabel } from '../api/notification-content'
import {
  createForegroundNoticeTracker,
  decodeForegroundNotice,
  decodeForegroundNotices,
  foregroundAllowed,
  foregroundFocusEligible,
  foregroundRoomKey,
  sameForegroundDestination,
  type ForegroundNotice,
} from '../api/foreground-notification-state'

const CHAT_TOAST = 'foreground.chat'
const ANNOUNCEMENT_TOAST = 'foreground.announcement'

function roomVisible(item: ForegroundNotice) {
  const key = foregroundRoomKey(item)
  if (!key) return false
  return [
    ...document.querySelectorAll<HTMLElement>('[data-chat-visible-thread]'),
  ].some((element) => {
    if (element.dataset.chatVisibleThread !== key) return false
    const rect = element.getBoundingClientRect()
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      rect.bottom > 0 &&
      rect.right > 0 &&
      rect.top < window.innerHeight &&
      rect.left < window.innerWidth &&
      getComputedStyle(element).visibility === 'visible'
    )
  })
}

async function claimForegroundNotice(id: string, signal: AbortSignal) {
  const response = await sessionMutation(
    `/api/v1/account/notifications/${id}/foreground`,
    'POST',
    undefined,
    [200],
    signal,
  )
  assertPortalPrefix(response)
  if (
    response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !==
    'application/json'
  )
    throw new ApiResponseError('Expected a foreground notification response')
  return decodeForegroundNotice(await response.json())
}

type Context = {
  kind: 'console' | 'team'
  teamId?: string
  chatScopes: readonly string[]
}

export function useForegroundNotifications(
  identity: string,
  context: Context,
  quickChatOpen: RefObject<ChatNoticeQuickOpen | null>,
) {
  const { t } = useAuthLanguage()
  const client = useQueryClient()
  const navigate = useNavigate()
  const router = useRouter()
  const realtime = usePolicyRealtimeStatus()
  const scopeKey = JSON.stringify([...new Set(context.chatScopes)].sort())
  const current = useRef({ t, navigate, router, quickChatOpen })
  useLayoutEffect(() => {
    current.current = { t, navigate, router, quickChatOpen }
  }, [t, navigate, router, quickChatOpen])
  const contextKind = context.kind
  const teamId = context.teamId

  useLayoutEffect(() => {
    if (!identity || realtime !== 'connected') return
    const admitted: Context = {
      kind: contextKind,
      teamId,
      chatScopes: JSON.parse(scopeKey),
    }
    let disposed = false
    let active: AbortController | undefined
    let tracker = createForegroundNoticeTracker()
    let loading = false
    let pending = false
    let baselineReady = false
    const focused = () =>
      foregroundFocusEligible({
        visible: document.visibilityState === 'visible',
        focused: document.hasFocus(),
        online: navigator.onLine,
        checkingSession:
          document.documentElement.dataset.portalCheckingSession === 'true',
      })
    const currentSession = () => client.getQueryData<Session>(sessionKey)
    const stillCurrent = (epoch: AbortController) =>
      !disposed &&
      active === epoch &&
      !epoch.signal.aborted &&
      focused() &&
      authBoundaryIdentity(currentSession()) === identity
    const allowed = (item: ForegroundNotice) => {
      if (!foregroundAllowed(item, admitted)) return false
      const session = currentSession()
      if (item.type === 'account.chat_message')
        return item.teamId === null
          ? session?.chat_access?.application === true
          : session?.chat_access?.teams.includes(item.teamId) === true
      return true
    }

    async function open(item: ForegroundNotice, epoch: AbortController) {
      if (!stillCurrent(epoch) || !allowed(item)) return
      const { navigate, router, quickChatOpen } = current.current
      if (item.type === 'account.chat_message') {
        const scope = item.teamId ?? 'app'
        const kind = item.kind === 'direct' ? undefined : item.kind
        const target = {
          scope,
          teamId: item.teamId,
          conversation: item.conversation,
          kind,
        }
        if (quickChatOpen.current?.(target)) return
        if (contextKind === 'console')
          await navigate({
            to: '/chat',
            search: {
              team: item.teamId ?? undefined,
              conversation: item.conversation,
              kind,
            },
          })
        else if (item.teamId)
          await navigate({
            to: '/workspace/$teamId/chat',
            params: { teamId: item.teamId },
            search: { conversation: item.conversation, kind },
          })
        return
      }
      const search = { id: item.announcement }
      const accountId = currentSession()?.user?.id
      let path: string
      if (item.teamId) {
        const params = { teamId: item.teamId }
        path = router.buildLocation({
          to: '/workspace/$teamId/announcements',
          params,
          search,
        }).pathname
        await navigate({
          to: '/workspace/$teamId/announcements',
          params,
          search,
        })
      } else {
        if (currentSession()?.state !== 'authenticated') return
        path = router.buildLocation({ to: '/announcements', search }).pathname
        await navigate({ to: '/announcements', search })
      }
      if (
        accountId &&
        authBoundaryIdentity(currentSession()) === identity &&
        notificationRouteOpened(path, search, router.state.location)
      ) {
        await markAccountNotificationsRead(item.id)
        await client.invalidateQueries({
          queryKey: accountInboxPrefix(accountId),
        })
      }
    }

    function display(item: ForegroundNotice, epoch: AbortController) {
      const { t } = current.current
      const chat = item.type === 'account.chat_message'
      notifyPortal({
        operationId: chat ? CHAT_TOAST : ANNOUNCEMENT_TOAST,
        variant: 'info',
        title: chat
          ? t('New chat message', 'Pesan chat baru')
          : (item.title ?? t('New announcement', 'Pengumuman baru')),
        description: chat ? undefined : announcementScopeLabel(item.scope, t),
        actionLayout: 'compact',
        closeButton: false,
        action: {
          label: chat
            ? t('Open chat', 'Buka chat')
            : t('Read announcement', 'Baca pengumuman'),
          onSelect: () => {
            void open(item, epoch).catch(() => undefined)
          },
        },
      })
    }

    async function reconcile(epoch: AbortController) {
      if (!stillCurrent(epoch) || loading) return
      loading = true
      const baseline = !baselineReady
      pending = false
      try {
        const items = await getJson(
          '/api/v1/account/notifications/foreground',
          decodeForegroundNotices,
          epoch.signal,
          'no-store',
        )
        if (!stillCurrent(epoch)) return
        const candidates = tracker.observe(items, baseline)
        baselineReady = true
        const displayed = new Set<string>()
        for (const item of candidates) {
          if (!stillCurrent(epoch)) return
          if (!allowed(item)) continue
          try {
            const won = await claimForegroundNotice(item.id, epoch.signal)
            if (!stillCurrent(epoch)) return
            if (!sameForegroundDestination(item, won) || !allowed(won)) continue
            if (roomVisible(won) || displayed.has(won.type)) continue
            displayed.add(won.type)
            display(won, epoch)
          } catch {
            // Already claimed (including by native delivery), stale authority,
            // transport failure: do not retry or invent a local notification.
          }
        }
      } catch {
        // Leave the next WebSocket event to establish a fresh baseline.
        if (stillCurrent(epoch)) {
          baselineReady = false
          tracker = createForegroundNoticeTracker()
        }
      } finally {
        if (active === epoch) {
          loading = false
          if (pending && stillCurrent(epoch)) void reconcile(epoch)
        }
      }
    }
    function suspend() {
      active?.abort()
      active = undefined
      loading = false
      pending = false
      baselineReady = false
      tracker = createForegroundNoticeTracker()
      toast.dismiss(CHAT_TOAST)
      toast.dismiss(ANNOUNCEMENT_TOAST)
    }
    function resume() {
      if (!focused()) {
        suspend()
        return
      }
      if (active && stillCurrent(active)) return
      suspend()
      active = new AbortController()
      if (stillCurrent(active)) void reconcile(active)
    }
    function invalidated() {
      if (!active || !stillCurrent(active)) {
        resume()
        return
      }
      if (loading) pending = true
      else void reconcile(active)
    }
    const unsubscribe = subscribeForegroundNotificationInvalidation(invalidated)
    const observer = new MutationObserver(resume)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-portal-checking-session'],
    })
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('focus', resume)
    window.addEventListener('blur', suspend)
    window.addEventListener('online', resume)
    window.addEventListener('offline', suspend)
    resume()
    return () => {
      disposed = true
      suspend()
      unsubscribe()
      observer.disconnect()
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('focus', resume)
      window.removeEventListener('blur', suspend)
      window.removeEventListener('online', resume)
      window.removeEventListener('offline', suspend)
    }
  }, [identity, realtime, scopeKey, contextKind, teamId, client])
}
