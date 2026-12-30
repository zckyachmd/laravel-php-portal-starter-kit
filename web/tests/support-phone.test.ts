import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  canonicalSupportPhone,
  normalizeSupportPhone,
  supportPhoneLink,
} from '../src/features/settings/api/support-phone.ts'
test('public international number normalizes only permitted phone formatting', () => {
  assert.equal(normalizeSupportPhone('+1 (202) 555-0142'), '+12025550142')
  assert.equal(normalizeSupportPhone('+628123456789'), '+628123456789')
  for (const value of [
    '',
    '+0000000',
    '+123',
    '08123456789',
    '+12025550142;ext=9',
    'tel:+12025550142',
    '+12025550142?x=1',
    '+12025550142\n',
    '+1234567890123456',
  ])
    assert.equal(normalizeSupportPhone(value), null)
})
test('tel link uses only canonical server number and never an arbitrary URI', () => {
  assert.equal(supportPhoneLink('+12025550142'), 'tel:+12025550142')
  assert.equal(canonicalSupportPhone('+1 (202) 555-0142'), false)
  for (const value of [
    null,
    undefined,
    'javascript:alert(1)',
    'tel:+12025550142',
    '+12025550142\n',
    '+12025550142;ext=9',
  ])
    assert.equal(supportPhoneLink(value), undefined)
})
