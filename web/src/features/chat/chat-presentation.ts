/** View-only projections. Backend admission, current membership and exact capabilities must be verified before supplying these. */
export type ChatConversation = {
  id: string
  kind: 'channel' | 'direct'
  title: string
  initials?: string
  preview: string
  timeLabel: string
  unread: number
}

type MessageBase = {
  id: string
  own: boolean
  author: string
  timeLabel: string
  dayLabel?: string
}

export type ChatMessage =
  | (MessageBase & { state: 'deleted' })
  | (MessageBase & {
      state: 'sent' | 'sending' | 'failed'
      body: string
      edited?: boolean
      canEdit?: boolean
      canDelete?: boolean
    })

export type ChatThread = {
  conversationId: string
  title: string
  kind: 'channel' | 'direct'
  description: string
  messages: readonly ChatMessage[]
  unreadBeforeId?: string
  hasOlder?: boolean
  loadingOlder?: boolean
  canSend: boolean
  muted?: boolean
}

export type ChatAccess =
  | { state: 'loading' }
  | { state: 'unavailable' }
  | { state: 'error' }
  | {
      state: 'ready'
      /** Future adapter changes this on identity, scope, security/access/policy revision or selected participant epoch change. */
      authorityKey: string
      workspace: 'application' | 'team'
      scopeLabel?: string
      conversations: readonly ChatConversation[]
      thread?: ChatThread
      canStart?: boolean
    }

export type ChatTranslate = (en: string, id: string) => string
