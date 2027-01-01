import type { WebPushStatus } from '@/services/api/generated/webPushStatus'

export function canRenewWebPush(
  status: WebPushStatus | undefined,
  account: string,
  revision: number | undefined,
  permission: NotificationPermission,
  localExists: boolean,
): status is WebPushStatus & { public_key: string } {
  return (
    !!status &&
    status.account_id === account &&
    status.access_revision === revision &&
    status.available &&
    !status.subscribed &&
    status.renewable &&
    !!status.public_key &&
    permission === 'granted' &&
    localExists
  )
}

/** A browser subscription under another application key never proves same-device consent. */
export function matchesPushApplicationKey(
  actual: ArrayBuffer | null,
  expected: Uint8Array,
) {
  if (!actual) return false
  const key = new Uint8Array(actual)
  return (
    key.length === expected.length &&
    key.every((byte, index) => byte === expected[index])
  )
}

export type PushRenewalAttempt = {
  key: string
  count: number
  nextAt: number
  terminal: boolean
}
export function nextPushRenewalAttempt(
  previous: PushRenewalAttempt | null,
  key: string,
  now: number,
): PushRenewalAttempt | null {
  const current = previous?.key === key ? previous : null
  if (
    current &&
    (current.terminal || current.count >= 2 || now < current.nextAt)
  )
    return null
  return {
    key,
    count: (current?.count ?? 0) + 1,
    terminal: false,
    nextAt: now + 30000,
  }
}
