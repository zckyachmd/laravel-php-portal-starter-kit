import test from 'node:test'
import assert from 'node:assert/strict'
import {
  filterSelectOptions,
  optionCategories,
} from '../src/components/shared/option-value.ts'
const options = [
  {
    value: '1',
    label: 'Customer Support',
    category: 'Operations',
    description: 'Handle escalations',
  },
  {
    value: '2',
    label: 'Product Support',
    category: 'Product',
    description: 'Handle requests',
  },
  { value: '3', label: 'Développeur', category: 'Product', disabled: true },
  { value: '4', label: 'Member' },
]
test('category filter and option search compose without changing data or selection', () => {
  assert.deepEqual(optionCategories(options), ['Operations', 'Product'])
  assert.deepEqual(
    filterSelectOptions(options, ' support ', 'Product').map(
      (option) => option.value,
    ),
    ['2'],
  )
  assert.deepEqual(
    filterSelectOptions(options, 'handle product').map(
      (option) => option.value,
    ),
    ['2'],
  )
  assert.deepEqual(filterSelectOptions(options, 'escalations', 'Product'), [])
  assert.deepEqual(filterSelectOptions(options, ''), options)
  assert.equal(filterSelectOptions(options, 'developpeur')[0].disabled, true)
})
