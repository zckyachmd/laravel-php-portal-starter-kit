export const nativeNoticeKinds = [
  'security',
  'export',
  'announcement',
  'chat',
  'test',
] as const
export type NativeNoticeKind = (typeof nativeNoticeKinds)[number]

export function nativeNoticeKind(value: unknown): NativeNoticeKind | null {
  return nativeNoticeKinds.find((kind) => kind === value) ?? null
}

export function notificationNativeIntent(
  value: unknown,
): NativeNoticeKind | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const event = value as Record<string, unknown>
  return Object.keys(event).length === 2 &&
    event.type === 'portal-notification-open'
    ? nativeNoticeKind(event.kind)
    : null
}

export function notificationHashIntent(hash: string): NativeNoticeKind | null {
  const prefix = '#portal-notification='
  return hash.startsWith(prefix)
    ? nativeNoticeKind(hash.slice(prefix.length))
    : null
}
