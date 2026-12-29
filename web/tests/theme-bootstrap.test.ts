import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { permitsSessionPath } from '../src/features/auth/api/session-state.ts'

const source = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
const script = source.match(/<script>([\s\S]*?)<\/script>/)?.[1]
assert.ok(script)

type Mode = 'light' | 'dark' | 'system' | string
function bootstrap(
  pathname: string,
  account: Mode | null,
  personal: Mode | null,
  app: Mode | null,
  systemDark: boolean,
  blocked = false,
) {
  const dataset: Record<string, string> = {}
  const style: Record<string, string> = {}
  let dark = false
  const window = {
    localStorage: {
      getItem: (key: string) => {
        if (blocked) throw Error()
        return key === 'portal-appearance' ? personal : app
      },
    },
    sessionStorage: {
      getItem: () => {
        if (blocked) throw Error()
        return account
      },
    },
  }
  runInNewContext(script!, {
    window,
    location: { pathname },
    document: {
      documentElement: {
        dataset,
        style,
        classList: {
          toggle: (_: string, value: boolean) => {
            dark = value
          },
        },
      },
    },
    matchMedia: () => ({ matches: systemDark }),
  })
  return { dark, dataset, style }
}

test('verified account presentation hints are used only on known protected paths, not guest or health', () => {
  const paths = [
    '/dashboard',
    '/modules',
    '/guide',
    '/account/profile',
    '/account/profile/edit',
    '/account/preferences',
    '/account/security',
    '/account/security/totp',
    '/account/security/passkeys/add',
    '/settings/application',
    '/settings/operations',
    '/logs',
    '/analytics',
    '/settings/authentication',
    '/settings/access-registration',
  ]
  for (const path of paths) {
    assert.equal(permitsSessionPath('authenticated', path), true)
    const state = bootstrap(path, 'light', 'dark', 'dark', true)
    assert.equal(state.dark, false, path)
    assert.equal(state.dataset.portalBootAccount, 'light', path)
    assert.equal(state.style.colorScheme, 'light', path)
    assert.equal(
      bootstrap('/prefix' + path + '/', 'dark', 'light', 'light', false).dark,
      true,
    )
  }
  for (const path of [
    '/login',
    '/register',
    '/help',
    '/',
    '/health',
    '/two-factor-challenge',
    '/account/unknown',
    '/settings/unknown',
  ]) {
    assert.equal(permitsSessionPath('authenticated', path), false)
    const state = bootstrap(path, 'light', 'dark', 'light', false)
    assert.equal(state.dark, true, path)
    assert.equal(state.dataset.portalBootAccount, undefined, path)
  }
})

test('visual hints validate enum, respect system, and tolerate blocked storage', () => {
  assert.equal(
    bootstrap('/dashboard', 'invalid', null, 'dark', false).dark,
    true,
  )
  assert.equal(
    bootstrap('/dashboard', 'system', 'dark', 'dark', false).dark,
    false,
  )
  assert.equal(bootstrap('/login', null, 'system', 'light', true).dark, true)
  assert.equal(bootstrap('/login', 'dark', null, 'light', true).dark, false)
  assert.equal(
    bootstrap('/dashboard', 'light', 'light', 'light', true, true).dark,
    true,
  )
  assert.equal(
    bootstrap('/dashboard', 'light', 'light', 'light', true, true).dataset
      .portalBootAccount,
    undefined,
  )
})
