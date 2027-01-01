import { ApiResponseError } from '../../services/api/client.ts'

const TOPICS = [
  'access-policy',
  'mfa-policy',
  'application-policy',
  'operations-policy',
] as const
export type PolicyTopic = (typeof TOPICS)[number]
export const POLICY_PERMISSION: Record<PolicyTopic, string> = {
  'application-policy': 'settings.application.view',
  'operations-policy': 'settings.operations.view',
  'access-policy': 'settings.access.view',
  'mfa-policy': 'settings.authentication.view',
}
export type WireTransport = {
  key: string
  host: string
  port: number
  scheme: 'http' | 'https'
  path: string
}
export type RealtimeDiscovery =
  | { enabled: false; channel: null; transport: null }
  | { enabled: true; channel: string; transport: WireTransport }

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}
function exact(value: Record<string, unknown>, keys: string[]) {
  return (
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key))
  )
}
const loopback = new Set(['localhost', '127.0.0.1'])

export function decodeDiscovery(
  value: unknown,
  origin: string,
): RealtimeDiscovery {
  const v = record(value)
  if (!v || !exact(v, ['enabled', 'channel', 'transport']))
    throw new ApiResponseError('Invalid realtime descriptor')
  if (v.enabled === false && v.channel === null && v.transport === null)
    return { enabled: false, channel: null, transport: null }
  const endpoint = record(v.transport)
  if (
    v.enabled !== true ||
    typeof v.channel !== 'string' ||
    !/^private-portal\.[a-f0-9]{64}$/.test(v.channel) ||
    !endpoint ||
    !exact(endpoint, ['key', 'host', 'port', 'scheme', 'path'])
  )
    throw new ApiResponseError('Invalid realtime descriptor')
  const { key, host, port, scheme, path } = endpoint
  if (
    typeof key !== 'string' ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(key) ||
    typeof host !== 'string' ||
    !/^[a-z0-9.-]+$/.test(host) ||
    typeof port !== 'number' ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    (scheme !== 'http' && scheme !== 'https') ||
    typeof path !== 'string' ||
    (path !== '' && !/^(?:\/[a-z0-9][a-z0-9_-]*)+$/.test(path))
  )
    throw new ApiResponseError('Invalid realtime endpoint')
  const app = new URL(origin)
  if (
    app.protocol !== `${scheme}:` ||
    (loopback.has(app.hostname)
      ? !loopback.has(host)
      : scheme !== 'https' ||
        host !== app.hostname ||
        port !== Number(app.port || '443'))
  )
    throw new ApiResponseError(
      'Realtime endpoint is not the current installation',
    )
  return {
    enabled: true,
    channel: v.channel,
    transport: { key, host, port, scheme, path },
  }
}

export function decodeAuthorizationRevision(value: unknown): number | null {
  const v = record(value)
  return v &&
    exact(v, ['topic', 'version']) &&
    v.topic === 'authorization' &&
    typeof v.version === 'number' &&
    Number.isSafeInteger(v.version) &&
    v.version > 0
    ? v.version
    : null
}

/** Neutral private-channel invalidation; no content, team or account identifiers. */
export function decodeChatInvalidation(value: unknown): boolean {
  const v = record(value)
  return !!v && exact(v, ['topic']) && v.topic === 'chat'
}

/** Public presentation revision only; never a management policy grant. */
export function decodeApplicationPresentation(value: unknown): number | null {
  const v = record(value)
  return v &&
    exact(v, ['topic', 'version']) &&
    v.topic === 'application-presentation' &&
    typeof v.version === 'number' &&
    Number.isSafeInteger(v.version) &&
    v.version > 0
    ? v.version
    : null
}

export function decodeAnnouncementInvalidation(value: unknown): number | null {
  const v = record(value)
  return v &&
    exact(v, ['topic', 'version']) &&
    v.topic === 'news' &&
    typeof v.version === 'number' &&
    Number.isSafeInteger(v.version) &&
    v.version > 0
    ? v.version
    : null
}

export function decodePolicyEvent(
  value: unknown,
  capabilities: readonly string[],
) {
  const v = record(value)
  if (
    !v ||
    !exact(v, ['topic', 'version']) ||
    typeof v.topic !== 'string' ||
    typeof v.version !== 'number' ||
    !Number.isSafeInteger(v.version) ||
    v.version < 1
  )
    return null
  const topic = TOPICS.find((candidate) => candidate === v.topic)
  return topic && capabilities.includes(POLICY_PERMISSION[topic])
    ? { topic, version: v.version }
    : null
}

/** A policy revision is monotonic within its existing CAS resource. */
export function acceptPolicyVersion(
  highest: Map<PolicyTopic, number>,
  event: { topic: PolicyTopic; version: number },
) {
  if (event.version <= (highest.get(event.topic) ?? 0)) return false
  highest.set(event.topic, event.version)
  return true
}

export function policyQueryKey(accountId: string, topic: PolicyTopic) {
  return [
    'settings',
    accountId,
    topic === 'access-policy'
      ? 'access-registration'
      : topic === 'mfa-policy'
        ? 'authentication'
        : topic === 'application-policy'
          ? 'application'
          : 'operations',
  ] as const
}

export function nextRetryDelay(attempt: number) {
  return Math.min(30_000, 1_000 * 2 ** Math.min(attempt, 5))
}
