import type { QueryClient, QueryKey } from '@tanstack/react-query'
import {
  authBoundaryIdentity,
  sessionKey,
  type Session,
} from '../auth/api/session-state.ts'
import { validTeamId } from '../access-management/route-state.ts'
import {
  eligibleWorkspace,
  getWorkspaces,
  workspaceKey,
} from './workspace-state.ts'
import { getTeam } from '../teams/api/teams-client.ts'
import {
  getOperationsAccess,
  operationsKey,
} from '../operations/api/operations-client.ts'
import { getAccess } from '../access/api/get-access.ts'
import {
  authorizedNavigationKey,
  decodeAuthorizedNavigation,
} from '../account/api/authorized-navigation.ts'
import { getJson } from '../../services/api/client.ts'
import { contextSwitchTracker } from './context-switch-feedback.ts'

import type { PreparedRead } from './prepared-read.ts'

type WorkspacePreparation = {
  kind: 'workspace'
  identity: string
  teamId: string
  list: PreparedRead
  detail?: PreparedRead
  operations?: PreparedRead
}

type ConsolePreparation = {
  kind: 'console'
  identity: string
  navigation: PreparedRead
  access: PreparedRead
}

export type ContextPreparation = WorkspacePreparation | ConsolePreparation

export function workspacePreparation(
  value: unknown,
  session: Session,
  teamId: unknown,
): WorkspacePreparation | undefined {
  if (
    !value ||
    typeof value !== 'object' ||
    !('kind' in value) ||
    value.kind !== 'workspace'
  )
    return
  const receipt = value as WorkspacePreparation
  if (
    receipt.teamId === teamId &&
    receipt.identity === authBoundaryIdentity(session)
  )
    return receipt
}

export function consolePreparation(
  value: unknown,
  session: Session,
): ConsolePreparation | undefined {
  if (
    !value ||
    typeof value !== 'object' ||
    !('kind' in value) ||
    value.kind !== 'console'
  )
    return
  const receipt = value as ConsolePreparation
  if (receipt.identity === authBoundaryIdentity(session)) return receipt
}

export const workspaceDetailKey = (accountId: string, teamId: string) =>
  ['team-workspace', accountId, teamId, 'detail'] as const
const accessKey = (accountId: string) => ['access', accountId] as const

const readers = {
  list: getWorkspaces,
  detail: (id: string, signal?: AbortSignal) =>
    getTeam(id, signal, 'workspace'),
  operations: getOperationsAccess,
  navigation: (signal?: AbortSignal) =>
    getJson(
      '/api/v1/navigation',
      decodeAuthorizedNavigation,
      signal,
      'no-store',
    ),
  access: getAccess,
}

type Readers = typeof readers

/** An actual settled response stamp, not a stale-time grace window. Capture
 * successful or denied/failed reads so the committed page owns the same result. */
async function freshRead<T>(
  client: QueryClient,
  key: QueryKey,
  read: (signal: AbortSignal) => Promise<T>,
): Promise<PreparedRead | undefined> {
  // TanStack may reuse a pending no-data promise even with cancelRefetch.
  // Explicitly cancel before the new authority read.
  await client.cancelQueries({ queryKey: key, exact: true })
  let succeeded = false
  try {
    await client.fetchQuery({
      queryKey: key,
      queryFn: ({ signal }) => read(signal),
      retry: false,
      staleTime: 0,
    })
    succeeded = true
  } catch {
    // The existing page reads this exact authoritative denied/error result.
  }
  const state = client.getQueryState(key)
  if (
    !state ||
    state.fetchStatus !== 'idle' ||
    (succeeded ? state.status !== 'success' : state.status !== 'error')
  )
    return
  return {
    status: state.status,
    dataUpdatedAt: state.dataUpdatedAt,
    errorUpdatedAt: state.errorUpdatedAt,
  }
}

function currentIdentity(
  client: QueryClient,
  identity: string,
  signal: AbortSignal,
) {
  return (
    !signal.aborted &&
    authBoundaryIdentity(client.getQueryData<Session>(sessionKey)) === identity
  )
}

export async function prepareWorkspaceRoute(
  client: QueryClient,
  teamId: string,
  signal: AbortSignal,
  read: Readers = readers,
): Promise<WorkspacePreparation | undefined> {
  const session = client.getQueryData<Session>(sessionKey)
  if (
    !session?.user ||
    !['authenticated', 'team_workspace'].includes(session.state) ||
    !validTeamId(teamId) ||
    signal.aborted
  )
    return
  const identity = authBoundaryIdentity(session),
    accountId = session.user.id
  const listKey = workspaceKey(accountId)
  const list = await freshRead(client, listKey, read.list)
  if (!list || !currentIdentity(client, identity, signal)) return
  const result: WorkspacePreparation = {
    kind: 'workspace',
    identity,
    teamId,
    list,
  }
  if (list.status !== 'success') return result
  const own = eligibleWorkspace(
    client.getQueryData<Awaited<ReturnType<Readers['list']>>>(listKey) ?? [],
    teamId,
  )
  if (!own) return result
  const detailKey = workspaceDetailKey(accountId, teamId)
  const detail = await freshRead(client, detailKey, (signal) =>
    read.detail(teamId, signal),
  )
  if (!detail || !currentIdentity(client, identity, signal)) return
  result.detail = detail
  if (detail.status !== 'success') return result
  const team =
    client.getQueryData<Awaited<ReturnType<Readers['detail']>>>(detailKey)
  if (!team || team.id !== teamId || !team.active) return result
  const scope = {
    teamId: team.id,
    teamName: team.name,
    context: 'workspace' as const,
  }
  result.operations = await freshRead(
    client,
    [...operationsKey(accountId, scope), 'access'],
    (signal) => read.operations(scope, signal),
  )
  return currentIdentity(client, identity, signal) ? result : undefined
}

export async function prepareConsoleRoute(
  client: QueryClient,
  signal: AbortSignal,
  read: Readers = readers,
): Promise<ConsolePreparation | undefined> {
  const session = client.getQueryData<Session>(sessionKey)
  if (
    !session?.user ||
    session.state !== 'authenticated' ||
    signal.aborted ||
    !contextSwitchTracker.pending(session.user.id, 'console')
  )
    return
  const identity = authBoundaryIdentity(session),
    accountId = session.user.id
  const [navigation, access] = await Promise.all([
    freshRead(client, authorizedNavigationKey(accountId), read.navigation),
    freshRead(client, accessKey(accountId), read.access),
  ])
  if (!navigation || !access || !currentIdentity(client, identity, signal))
    return
  return { kind: 'console', identity, navigation, access }
}
