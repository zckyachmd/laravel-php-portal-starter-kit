import assert from 'node:assert/strict'
import test from 'node:test'
import {
  eligibleChatWorkspaces,
  withCommunicationNavigation,
} from '../src/components/shared/addon-navigation.ts'
import type {
  PortalNavGroup,
  PortalNavItem,
} from '../src/components/shared/portal-shell.tsx'

const item = (id: string): PortalNavItem => ({
  id,
  label: id,
  icon: undefined!,
})
const t = (en: string) => en

test('communication group follows dashboard without changing configured group order or empty projections', () => {
  const groups: PortalNavGroup[] = [
    { id: 'a', label: 'Custom', items: [item('/users')] },
    { id: 'b', label: 'Home', items: [item('/dashboard')] },
    { id: 'c', label: 'System', items: [item('/logs')] },
  ]
  const projected = withCommunicationNavigation(
    groups,
    [item('/announcements'), item('/chat')],
    '/dashboard',
    t,
  )
  assert.deepEqual(
    projected.map((g) => g.id),
    ['a', 'b', 'navigation-group:communication-addons', 'c'],
  )
  assert.deepEqual(
    projected[2].items.map((i) => i.id),
    ['/announcements', '/chat'],
  )
  assert.deepEqual(
    withCommunicationNavigation(groups, [], '/dashboard', t),
    groups,
  )
  assert.deepEqual(
    groups.map((g) => g.id),
    ['a', 'b', 'c'],
  )
})
test('Chat team affordance requires both workspace and Chat authorization, never unlisted team labels', () => {
  const teams = [
    { id: 'one', name: 'Team one' },
    { id: 'two', name: 'Team two' },
  ]
  assert.deepEqual(eligibleChatWorkspaces(teams, ['two', 'unavailable']), [
    teams[1],
  ])
  assert.deepEqual(eligibleChatWorkspaces(undefined, ['two']), [])
  assert.deepEqual(eligibleChatWorkspaces(teams, []), [])
})

test('SMTP-authorized Email Delivery joins one Communication group with Chat and Announcements', () => {
  const groups: PortalNavGroup[] = [
    { id: 'workspace', label: 'Workspace', items: [item('/dashboard')] },
    {
      id: 'navigation-group:communication',
      label: 'Communication',
      items: [item('/email-delivery')],
    },
    { id: 'operations', label: 'System', items: [item('/logs')] },
  ]
  const result = withCommunicationNavigation(
    groups,
    [item('/announcements/manage'), item('/chat')],
    '/dashboard',
    t,
  )
  assert.equal(
    result.filter((group) => group.label === 'Communication').length,
    1,
  )
  assert.deepEqual(
    result[1].items.map((i) => i.id),
    ['/announcements/manage', '/chat', '/email-delivery'],
  )
  assert.deepEqual(
    withCommunicationNavigation(groups, [], '/dashboard', t),
    groups,
  )
})
