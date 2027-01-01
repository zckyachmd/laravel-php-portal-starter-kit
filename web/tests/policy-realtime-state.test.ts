import assert from 'node:assert/strict'
import test from 'node:test'
import {
  acceptPolicyVersion,
  decodeDiscovery,
  decodePolicyEvent,
  decodeApplicationPresentation,
  nextRetryDelay,
  policyQueryKey,
} from '../src/features/realtime/policy-realtime-state.ts'

const channel = `private-portal.${'a'.repeat(64)}`
const descriptor = {
  enabled: true,
  channel,
  transport: {
    key: 'public-key',
    host: '127.0.0.1',
    port: 8080,
    scheme: 'http',
    path: '',
  },
}
test('realtime discovery trusts only the exact reviewed same-installation endpoint', () => {
  assert.deepEqual(
    decodeDiscovery(descriptor, 'http://localhost:5173'),
    descriptor,
  )
  assert.deepEqual(
    decodeDiscovery(
      { enabled: false, channel: null, transport: null },
      'http://localhost:5173',
    ),
    { enabled: false, channel: null, transport: null },
  )
  for (const patch of [
    { host: 'other.example.test' },
    { scheme: 'https' },
    { port: 65536 },
    { path: '//outside' },
    { key: '<bad>' },
    { secret: 'never' },
  ]) {
    assert.throws(() =>
      decodeDiscovery(
        { ...descriptor, transport: { ...descriptor.transport, ...patch } },
        'http://localhost:5173',
      ),
    )
  }
  assert.throws(() =>
    decodeDiscovery(
      { ...descriptor, channel: 'public' },
      'http://localhost:5173',
    ),
  )
  const production = {
    ...descriptor,
    transport: {
      ...descriptor.transport,
      host: 'portal.example.test',
      port: 443,
      scheme: 'https',
      path: '/reverb',
    },
  }
  assert.deepEqual(
    decodeDiscovery(production, 'https://portal.example.test'),
    production,
  )
  assert.throws(() =>
    decodeDiscovery(
      { ...production, transport: { ...production.transport, port: 8080 } },
      'https://portal.example.test',
    ),
  )
  assert.throws(() =>
    decodeDiscovery(
      { ...production, transport: { ...production.transport, scheme: 'http' } },
      'http://portal.example.test',
    ),
  )
})
test('only topic/version messages for the current permission are recognized', () => {
  const access = ['settings.access.view']
  assert.deepEqual(
    decodePolicyEvent({ topic: 'access-policy', version: 2 }, access),
    { topic: 'access-policy', version: 2 },
  )
  assert.equal(
    decodePolicyEvent({ topic: 'mfa-policy', version: 2 }, access),
    null,
  )
  assert.equal(
    decodePolicyEvent(
      { topic: 'access-policy', version: 2, raw: 'unexpected' },
      access,
    ),
    null,
  )
  assert.equal(
    decodePolicyEvent({ topic: 'access-policy', version: 0 }, access),
    null,
  )
  assert.equal(
    decodePolicyEvent({ topic: 'account-inbox', version: 2 }, access),
    null,
  )
  assert.deepEqual(policyQueryKey('synthetic-account', 'access-policy'), [
    'settings',
    'synthetic-account',
    'access-registration',
  ])
  assert.deepEqual(policyQueryKey('synthetic-account', 'mfa-policy'), [
    'settings',
    'synthetic-account',
    'authentication',
  ])
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5, 6, 20].map(nextRetryDelay),
    [1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000],
  )
})

test('duplicates and older revisions do not trigger another refresh, independently per topic', () => {
  const highest = new Map<
    import('../src/features/realtime/policy-realtime-state.ts').PolicyTopic,
    number
  >()
  assert.equal(
    acceptPolicyVersion(highest, { topic: 'access-policy', version: 5 }),
    true,
  )
  assert.equal(
    acceptPolicyVersion(highest, { topic: 'access-policy', version: 5 }),
    false,
  )
  assert.equal(
    acceptPolicyVersion(highest, { topic: 'access-policy', version: 4 }),
    false,
  )
  assert.equal(
    acceptPolicyVersion(highest, { topic: 'mfa-policy', version: 1 }),
    true,
  )
  assert.equal(
    acceptPolicyVersion(highest, { topic: 'access-policy', version: 6 }),
    true,
  )
})

test('application presentation hint is neutral, never accepted as management authority', () => {
  assert.equal(
    decodeApplicationPresentation({
      topic: 'application-presentation',
      version: 8,
    }),
    8,
  )
  assert.equal(
    decodeApplicationPresentation({
      topic: 'application-presentation',
      version: 8,
      palette: 'unexpected',
    }),
    null,
  )
  assert.equal(
    decodePolicyEvent({ topic: 'application-presentation', version: 8 }, [
      'settings.application.view',
    ]),
    null,
  )
})
