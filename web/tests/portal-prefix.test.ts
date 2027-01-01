import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { portalBase } from '../src/lib/portal-prefix.ts'
import { assertPortalPrefix } from '../src/services/api/client.ts'
import {
  ownsAuthFlowPath,
  permitsSessionPath,
} from '../src/features/auth/api/session-state.ts'

test('URL prefix is canonical and avoids root transport endpoints', () => {
  assert.equal(portalBase(''), '/')
  assert.equal(portalBase('/portal'), '/portal/')
  assert.equal(portalBase('/workspace/portal'), '/workspace/portal/')
  for (const prefix of [
    '/',
    'portal',
    '/portal/',
    '//evil.example',
    '/api',
    '/api/nested',
    '/sanctum',
    '/up',
    '/a/../b',
    '/portal%2Ffoo',
    '/portal?x=1',
    '/portal#x',
    '/portal\n',
    '/Uppercase',
    'https://evil.example',
  ])
    assert.throws(() => portalBase(prefix))
})

test('router uses logical paths for access guards and never adds a second prefix', async () => {
  for (const prefix of ['', '/portal']) {
    const root = createRootRoute()
    const login = createRoute({ getParentRoute: () => root, path: '/login' })
    const dashboard = createRoute({
      getParentRoute: () => root,
      path: '/dashboard',
    })
    const router = createRouter({
      routeTree: root.addChildren([login, dashboard]),
      basepath: portalBase(prefix),
      history: createMemoryHistory({ initialEntries: [prefix + '/login'] }),
    })
    await router.load()
    assert.equal(router.state.location.pathname, '/login')
    assert.equal(ownsAuthFlowPath(router.state.location.pathname), true)
    assert.equal(
      permitsSessionPath('guest', router.state.location.pathname),
      true,
    )
    assert.equal(
      router.buildLocation({ to: '/dashboard' }).publicHref,
      prefix + '/dashboard',
    )
  }
})

test('prefix mismatch and missing header fail closed before auth transport', () => {
  const withPrefix = (prefix: string) =>
    new Response(null, { headers: { 'X-Portal-Url-Prefix': prefix } })
  assert.doesNotThrow(() => assertPortalPrefix(withPrefix('/'), '/'))
  assert.doesNotThrow(() =>
    assertPortalPrefix(withPrefix('/portal'), '/portal/'),
  )
  assert.throws(
    () => assertPortalPrefix(withPrefix('/'), '/portal/'),
    /prefix mismatch/,
  )
  assert.throws(
    () => assertPortalPrefix(new Response(null), '/'),
    /prefix mismatch/,
  )
})
