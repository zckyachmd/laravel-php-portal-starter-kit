type InboxActionState = {
  unreadCount?: number
  pending: boolean
  failed: boolean
}

/** Only the server's own-account total can authorize the bulk-read control. */
export function showMarkAllAsRead(inbox?: InboxActionState): boolean {
  return (
    !!inbox &&
    !inbox.pending &&
    !inbox.failed &&
    typeof inbox.unreadCount === 'number' &&
    Number.isSafeInteger(inbox.unreadCount) &&
    inbox.unreadCount > 0
  )
}
