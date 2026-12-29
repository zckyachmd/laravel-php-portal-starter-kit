let pending: { userId: string; expiresAt: number } | null = null

export function requestRecoveryView(userId: string) {
  pending = { userId, expiresAt: Date.now() + 60_000 }
}

export function consumeRecoveryView(userId: string) {
  const intent = pending
  pending = null
  return intent?.userId === userId && intent.expiresAt > Date.now()
}

export function clearRecoveryViewIntent() {
  pending = null
}
