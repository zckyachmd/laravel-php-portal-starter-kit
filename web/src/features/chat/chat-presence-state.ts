import {
  decodePresence,
  type PresenceState,
} from '../realtime/presence-state.ts'

export type ChatPresence = Exclude<PresenceState, 'unknown'>
/** Optional server projection. Missing, unknown, or stale admission never becomes offline. */
export function decodeChatPresence(
  value: unknown,
  requiresReadmission: boolean,
): ChatPresence | undefined {
  if (value === undefined) return undefined
  const state = decodePresence(value)
  return requiresReadmission || state === 'unknown' ? undefined : state
}
