import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  decodeDashboardSummary,
  decodeWorkspaceDashboardSummary,
  dashboardSummaryKey,
  workspaceDashboardSummaryKey,
} from '../src/features/dashboard/api/dashboard-client.ts'
import { presenceQueryMatches } from '../src/features/realtime/presence-state.ts'
import { isPrivateQueryKey } from '../src/features/auth/api/session-state.ts'
import {
  resolveTeamTab,
  validateTeamTabSearch,
} from '../src/features/teams/team-tab-state.ts'
const team = '01932100-0000-7000-8000-000000000001'
const other = '01932100-0000-7000-8000-000000000002'
const summary = {
  accounts: { total: 4, active: 3, online: null },
  teams: null,
  pending_invitations: 0,
  can_review_requests: false,
}
test('dashboard unknown remains null, zero is a complete count and impossible or ungranted fields are rejected', () => {
  assert.deepEqual(decodeDashboardSummary(summary), summary)
  assert.throws(() =>
    decodeDashboardSummary({
      ...summary,
      accounts: { total: 4, active: 3, online: 4 },
    }),
  )
  assert.throws(() => decodeDashboardSummary({ ...summary, accounts: null }))
  assert.throws(() => decodeDashboardSummary({ ...summary, actor: 'private' }))
  assert.deepEqual(
    decodeDashboardSummary({
      ...summary,
      accounts: null,
      pending_invitations: null,
    }),
    { ...summary, accounts: null, pending_invitations: null },
  )
})
test('workspace dashboard verifies exact team, count bounds and absence of extra data', () => {
  const scoped = { team_id: team, members: 3, online: 1 }
  assert.deepEqual(decodeWorkspaceDashboardSummary(scoped, team), scoped)
  assert.throws(() => decodeWorkspaceDashboardSummary(scoped, other))
  assert.throws(() =>
    decodeWorkspaceDashboardSummary({ ...scoped, online: 4 }, team),
  )
  assert.throws(() =>
    decodeWorkspaceDashboardSummary({ ...scoped, account_ids: [] }, team),
  )
})
test('dashboard reads remain private and presence invalidation targets only the current account', () => {
  const app = dashboardSummaryKey('actor', 'revision')
  const own = workspaceDashboardSummaryKey('actor', team, 'revision')
  assert.equal(isPrivateQueryKey(app), true)
  assert.equal(isPrivateQueryKey(own), true)
  assert.equal(presenceQueryMatches(app, 'actor', ['users.view']), true)
  assert.equal(presenceQueryMatches(app, 'actor', []), false)
  assert.equal(presenceQueryMatches(own, 'actor', []), true)
  assert.equal(presenceQueryMatches(own, 'other', []), false)
  assert.equal(validateTeamTabSearch({ tab: 'details' }).tab, 'details')
  assert.equal(resolveTeamTab('details', ['overview', 'details']), 'details')
  assert.equal(resolveTeamTab('details', ['members']), 'members')
})
