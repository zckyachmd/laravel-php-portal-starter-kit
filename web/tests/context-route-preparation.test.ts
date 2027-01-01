import assert from 'node:assert/strict'
import { test } from 'node:test'
import { QueryClient } from '@tanstack/react-query'
import {
  authBoundaryIdentity,
  sessionKey,
  type Session,
} from '../src/features/auth/api/session-state.ts'
import { workspaceKey } from '../src/features/team-workspace/workspace-state.ts'
import { matchesPreparedRead } from '../src/features/team-workspace/prepared-read.ts'
import {
  prepareWorkspaceRoute,
  workspaceDetailKey,
} from '../src/features/team-workspace/route-read-preparation.ts'
import { ApiHttpError } from '../src/services/api/client.ts'

const teamId = '018f8b23-6eaa-7abc-8123-789012345678'
const other = '018f8b23-6eaa-7abc-8123-789012345679'
const accountId = '01957d3c-d955-7a2d-9a2e-9d782e123456'
const session = {
  state: 'authenticated',
  user: { id: accountId },
  capabilities: ['admin.console.enter'],
} as Session
const member = {
  id: teamId,
  name: 'Synthetic team',
  team_admin: true,
  roles: [],
}
const scopeDetail = { id: teamId, name: member.name, active: true }
const unavailable = async () => {
  throw new ApiHttpError(403)
}
function fixture() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  client.setQueryData(sessionKey, session)
  return client
}
function readers(
  overrides: Partial<NonNullable<Parameters<typeof prepareWorkspaceRoute>[3]>>,
) {
  return {
    list: async () => [member],
    detail: async () => scopeDetail,
    operations: unavailable,
    navigation: unavailable,
    access: unavailable,
    ...overrides,
  } as NonNullable<Parameters<typeof prepareWorkspaceRoute>[3]>
}
test('fresh membership and exact detail/optional visibility reads prepare only the requested scope', async () => {
  const client = fixture()
  const calls: string[] = []
  try {
    client.setQueryData(workspaceKey(accountId), [{ ...member, name: 'stale' }])
    const result = await prepareWorkspaceRoute(
      client,
      teamId,
      new AbortController().signal,
      readers({
        list: async () => {
          calls.push('list')
          return [member]
        },
        detail: async (id) => {
          calls.push(id)
          return scopeDetail as never
        },
        operations: async (scope) => {
          calls.push(scope!.teamId)
          throw new ApiHttpError(403)
        },
      }),
    )
    assert.equal(result?.identity, authBoundaryIdentity(session))
    assert.deepEqual(calls, ['list', teamId, teamId])
    assert.equal(
      matchesPreparedRead(
        client.getQueryState(workspaceKey(accountId))!,
        result?.list,
      ),
      true,
    )
    assert.equal(
      matchesPreparedRead(
        client.getQueryState(workspaceDetailKey(accountId, teamId))!,
        result?.detail,
      ),
      true,
    )
    assert.equal(result?.operations?.status, 'error')
  } finally {
    client.clear()
  }
})
test('revoked membership cannot read target detail or other scope, even with cached stale data', async () => {
  const client = fixture()
  let called = false
  try {
    client.setQueryData(workspaceKey(accountId), [member])
    client.setQueryData(workspaceDetailKey(accountId, teamId), scopeDetail)
    const result = await prepareWorkspaceRoute(
      client,
      teamId,
      new AbortController().signal,
      readers({
        list: async () => [{ ...member, id: other }],
        detail: async () => {
          called = true
          throw Error('must not fetch')
        },
      }),
    )
    assert.equal(called, false)
    assert.equal(result?.detail, undefined)
    assert.equal(result?.list.status, 'success')
    assert.equal(
      client.getQueryData<(typeof member)[]>(workspaceKey(accountId))?.[0].id,
      other,
    )
  } finally {
    client.clear()
  }
})
test('changed account identity during fresh read discards the preparation before detail fetch', async () => {
  const client = fixture()
  let called = false
  try {
    const result = await prepareWorkspaceRoute(
      client,
      teamId,
      new AbortController().signal,
      readers({
        list: async () => {
          client.setQueryData(sessionKey, {
            ...session,
            user: { id: '01957d3c-d955-7a2d-9a2e-9d782e123457' },
          })
          return [member]
        },
        detail: async () => {
          called = true
          throw Error('must not fetch')
        },
      }),
    )
    assert.equal(result, undefined)
    assert.equal(called, false)
  } finally {
    client.clear()
  }
})

import { QueryObserver } from '@tanstack/react-query'
import { preparedReadFreshness } from '../src/features/team-workspace/prepared-read.ts'

test('changing a mounted observer to an exactly prepared key does not refetch; invalidation remains stale', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  })
  const old = ['team-workspace', 'fixture', other, 'detail'],
    next = ['team-workspace', 'fixture', teamId, 'detail']
  client.setQueryData(old, 'old')
  client.setQueryData(next, 'fresh')
  const q = client.getQueryState(next)!
  const stamp = {
    status: q.status,
    dataUpdatedAt: q.dataUpdatedAt,
    errorUpdatedAt: q.errorUpdatedAt,
  }
  let nextReads = 0
  const observer = new QueryObserver(client, {
    queryKey: old,
    queryFn: async () => 'old',
    staleTime: Infinity,
  })
  const unsubscribe = observer.subscribe(() => {})
  try {
    observer.setOptions({
      queryKey: next,
      queryFn: async () => {
        nextReads++
        return 'fresh'
      },
      staleTime: (query) => preparedReadFreshness(query.state, stamp),
      refetchOnWindowFocus: 'always',
    })
    await new Promise((r) => setTimeout(r, 20))
    assert.equal(nextReads, 0)
    assert.equal(preparedReadFreshness({ ...q, isInvalidated: true }, stamp), 0)
    client.getQueryCache().onFocus()
    await new Promise((r) => setTimeout(r, 20))
    assert.equal(nextReads, 1)
  } finally {
    unsubscribe()
    client.clear()
  }
})
