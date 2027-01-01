import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

function source(path: string) {
  return readFileSync(
    new URL('../src/features/' + path, import.meta.url),
    'utf8',
  )
}

test('Assign access shows one target and both role editors without a continuation step', () => {
  const flow = source('users/components/user-access-assign-flow.tsx')
  assert.equal([...flow.matchAll(/<AccessTargetSummary\b/g)].length, 1)
  assert.doesNotMatch(flow, /setStage|t\('Recipient'|t\('Continue'/)
  assert.match(flow, /app\.fields/)
  assert.match(flow, /membership\.action\.children/)
  assert.match(flow, /Review changes/)
  assert.match(flow, /app\.reset\(\)\s+setScope\(v\)/)
  assert.match(flow, /Checking team access…/)
})

test('inline Team assignment requires the same current team scope, candidate, and eligible grants before fresh proof', () => {
  const flow = source('users/components/user-access-assign-flow.tsx')
  const team = source('teams/components/use-team-member-editor.tsx')
  assert.match(flow, /team\.data\.id === teamId/)
  assert.match(flow, /team\.data\.capabilities\.manage_members/)
  assert.match(
    team,
    /candidates\.data\?\.items\.some\(\(item\) => item\.id === user\)/,
  )
  assert.match(team, /roles\.every\(\(id\) => allowed\.some/)
  assert.match(
    team,
    /authorityReady &&\s+valid &&\s+!roleQuery\.isFetching &&\s+!candidates\.isFetching/,
  )
  assert.match(team, /onCommit=\{async \(\) => [\s\S]*?await assignTeamMember/)
})
