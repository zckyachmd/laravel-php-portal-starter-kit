import assert from 'node:assert/strict'
import test from 'node:test'
import {
  bareShortcut,
  isPaletteShortcut,
  shellShortcuts,
  shortcutModifier,
} from '../src/components/shared/keyboard-shortcuts.ts'
import {
  validateHelpSearch,
  validatePublicHelpSearch,
} from '../src/features/auth/api/session-state.ts'

const key = {
  key: 'k',
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  repeat: false,
  isComposing: false,
  defaultPrevented: false,
}

test('platform chord is exact and never accepts alternate modifiers, IME or repeat', () => {
  assert.equal(shortcutModifier('MacIntel'), '⌘')
  assert.equal(shortcutModifier('Win32'), 'Ctrl')
  assert.equal(shortcutModifier('Linux x86_64'), 'Ctrl')
  assert.ok(isPaletteShortcut({ ...key, metaKey: true }, '⌘'))
  assert.ok(isPaletteShortcut({ ...key, ctrlKey: true }, 'Ctrl'))
  for (const flag of [
    'altKey',
    'shiftKey',
    'repeat',
    'isComposing',
    'defaultPrevented',
    'metaKey',
  ] as const)
    assert.equal(
      isPaletteShortcut({ ...key, ctrlKey: true, [flag]: true }, 'Ctrl'),
      false,
    )
  assert.equal(isPaletteShortcut({ ...key, metaKey: true }, 'Ctrl'), false)
  assert.ok(bareShortcut(key))
  assert.equal(bareShortcut({ ...key, repeat: true }), false)
})

test('registered keys are unique and no mutation or destructive action is registered', () => {
  assert.equal(
    new Set(shellShortcuts.map((item) => item.key)).size,
    shellShortcuts.length,
  )
  assert.deepEqual(
    shellShortcuts.map((item) => item.id),
    [
      'sidebar',
      'fullscreen',
      'focus',
      'appearance',
      'notifications',
      'search-table',
      'help',
    ],
  )
  assert.equal(
    validateHelpSearch({ topic: 'keyboard-shortcuts' }).topic,
    'keyboard-shortcuts',
  )
  assert.equal(
    validatePublicHelpSearch({ topic: 'keyboard-shortcuts' }).topic,
    undefined,
  )
})
