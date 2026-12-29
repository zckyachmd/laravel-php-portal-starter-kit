import assert from 'node:assert/strict'
import { test } from 'node:test'
import { connectivityState } from '../src/features/health/api/connectivity-state.ts'

test('API and browser availability dominate real private subscription state', () => {
  assert.equal(
    connectivityState({
      browserOnline: false,
      api: 'available',
      realtime: 'connected',
    }),
    'offline',
  )
  assert.equal(
    connectivityState({
      browserOnline: true,
      api: 'unavailable',
      realtime: 'connected',
    }),
    'unavailable',
  )
  assert.equal(
    connectivityState({
      browserOnline: true,
      api: 'checking',
      realtime: 'connected',
    }),
    'checking',
  )
  assert.equal(
    connectivityState({
      browserOnline: true,
      api: 'available',
      realtime: 'checking',
    }),
    'checking',
  )
  assert.equal(
    connectivityState({
      browserOnline: true,
      api: 'available',
      realtime: 'connected',
    }),
    'connected',
  )
  assert.equal(
    connectivityState({
      browserOnline: true,
      api: 'available',
      realtime: 'degraded',
    }),
    'delayed',
  )
  assert.equal(
    connectivityState({
      browserOnline: true,
      api: 'available',
      realtime: 'connecting',
    }),
    'checking',
  )
  assert.equal(
    connectivityState({
      browserOnline: true,
      api: 'available',
      realtime: 'not-applicable',
    }),
    'online',
  )
})
