import { useEffect, useLayoutEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { Session } from '@/features/auth/api/session-state'
import { sessionKey } from '@/features/auth/api/session-state'
import {
  setTabSyncScope,
  subscribeTabSignals,
  tabSignalMatches,
  validTabScope,
  type TabScope,
  type TabSignal,
  type TabSyncTopic,
} from '@/services/api/tab-sync'
import { emitChatInvalidation } from './chat-invalidation'

function scopeOf(session?: Session): TabScope | null {
  if (
    !session?.user ||
    !['authenticated', 'team_workspace'].includes(session.state)
  )
    return null
  const scope = {
    account: session.user.id,
    revision: session.user.access_revision,
  }
  return validTabScope(scope) ? scope : null
}

/** AuthFlow owns the one-tab scope and peer reads. Route/team/drafts remain exclusively local. */
export function usePortalTabSync(session: Session | undefined) {
  const client = useQueryClient()
  const account = scopeOf(session)?.account
  const revision = scopeOf(session)?.revision
  useLayoutEffect(() => {
    setTabSyncScope(account && revision ? { account, revision } : null)
    return () => setTabSyncScope(null)
  }, [account, revision])
  useEffect(() => {
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let running = false
    const queued = new Map<TabSyncTopic, TabSignal>()
    const current = () => scopeOf(client.getQueryData<Session>(sessionKey))
    function schedule() {
      if (!stopped && !running && !timer)
        timer = setTimeout(() => void flush(), 80)
    }
    async function flush() {
      timer = undefined
      if (stopped || running) return
      running = true
      const events = [...queued.values()]
      queued.clear()
      try {
        // Shared auth cookie changes require a server recheck, even when a tab was a guest.
        // Existing auth boundary hides/inerts private content during the query and purges on identity change.
        if (events.some((event) => event.topic === 'session'))
          await client.invalidateQueries({ queryKey: sessionKey, exact: true })
        if (stopped) return
        const application = events.some(
          (event) => event.topic === 'application',
        )
        if (application)
          await client.invalidateQueries(
            {
              queryKey: ['application', 'presentation'],
              exact: true,
              refetchType: 'active',
            },
            { cancelRefetch: false },
          )
        const active = current()
        if (!active) return
        const selected = new Set(
          events
            .filter(
              (event) =>
                event.topic !== 'session' && tabSignalMatches(event, active),
            )
            .map((event) => event.topic),
        )
        const keys: string[][] = []
        if (application) {
          keys.push(
            ['account', active.account, 'preferences'],
            ['account', active.account, 'profile'],
          )
          if (
            client
              .getQueryData<Session>(sessionKey)
              ?.capabilities.includes('settings.application.view')
          )
            keys.push(['settings', active.account, 'application'])
        }
        if (selected.has('preferences'))
          keys.push(['account', active.account, 'preferences'])
        if (selected.has('delivery'))
          keys.push(
            ['account', active.account, 'notification-preferences'],
            ['account', active.account, 'web-push'],
          )
        if (selected.has('inbox'))
          keys.push(['account', active.account, 'notifications'])
        if (selected.has('chat')) emitChatInvalidation()
        await Promise.all(
          keys.map((queryKey) =>
            client.invalidateQueries(
              { queryKey, refetchType: 'active' },
              { cancelRefetch: false },
            ),
          ),
        )
      } catch {
        // Read failures are represented by the existing query boundary; no tab event grants authority.
      } finally {
        running = false
        if (queued.size) schedule()
      }
    }
    const unsubscribe = subscribeTabSignals((event) => {
      if (stopped || !tabSignalMatches(event, current())) return
      queued.set(event.topic, event)
      schedule()
    })
    return () => {
      stopped = true
      clearTimeout(timer)
      queued.clear()
      unsubscribe()
    }
  }, [client])
}
