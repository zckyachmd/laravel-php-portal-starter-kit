/** A transport timeout or 5xx may have happened after commit. Retrying must not mint a new operation. */
export function isChatDeliveryUncertain(status: number | undefined): boolean {
  return status === undefined || status === 408 || status >= 500
}

export type ChatOperation = { key: string; operation: string }
export function chatRetryOperation(
  previous: ChatOperation | null,
  key: string,
  create: () => string,
): ChatOperation {
  return previous?.key === key ? previous : { key, operation: create() }
}

export function unseenChatReceipts<
  T extends { key: string; message: { id: string } },
>(
  receipts: readonly T[],
  key: string | null,
  observed: ReadonlySet<string>,
): T[] {
  return receipts.filter(
    (row) => row.key === key && !observed.has(row.message.id),
  )
}

export type ChatPendingOperation<T> = ChatOperation & {
  threadKey: string
  body: string | undefined
  existing: T | null
}

export function chatPendingOperation<T extends { id: string; version: number }>(
  previous: ChatPendingOperation<T> | null,
  retry: boolean,
  threadKey: string,
  body: string | undefined,
  existing: T | null,
  create: () => string,
): ChatPendingOperation<T> | null {
  if (retry) return previous?.threadKey === threadKey ? previous : null
  const key = `${threadKey}:${existing?.id ?? ''}:${existing?.version ?? ''}:${body ?? 'delete'}`
  return { ...chatRetryOperation(null, key, create), threadKey, body, existing }
}
