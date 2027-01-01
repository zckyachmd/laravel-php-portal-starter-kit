import test from 'node:test'
import assert from 'node:assert/strict'
import { registrationAvailability } from '../src/features/auth/api/registration-availability.ts'

test('registration only returns to sign in for confirmed disabled policy', () => {
  const closed = { registration_enabled: false }
  const open = { registration_enabled: true }
  assert.equal(
    registrationAvailability({
      isFetching: false,
      isError: false,
      data: closed,
    }),
    'closed',
  )
  assert.equal(
    registrationAvailability({ isFetching: false, isError: false, data: open }),
    'open',
  )
  assert.equal(
    registrationAvailability({
      isFetching: true,
      isError: false,
      data: closed,
    }),
    'pending',
  )
  assert.equal(
    registrationAvailability({ isFetching: true, isError: false, data: open }),
    'pending',
  )
  assert.equal(
    registrationAvailability({
      isFetching: false,
      isError: true,
      data: closed,
    }),
    'error',
  )
  assert.equal(
    registrationAvailability({ isFetching: false, isError: true, data: open }),
    'error',
  )
  assert.equal(
    registrationAvailability({ isFetching: false, isError: false }),
    'pending',
  )
})
