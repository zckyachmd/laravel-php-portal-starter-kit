import assert from 'node:assert/strict'
import test from 'node:test'
import {
  bareShortcut,
  globalShortcutId,
  globalShortcutLabel,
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

test('global modifier combinations are exact, platform-aware and avoid reserved command keys', () => {
  const ids = [
    'sidebar',
    'fullscreen',
    'focus',
    'appearance',
    'notifications',
    'help',
  ]
  const letters = ['s', 'f', 'k', 'a', 'n', 'h']
  for (let i = 0; i < ids.length; i++) {
    const mac = {
      ...key,
      key: letters[i].toUpperCase(),
      code: 'Key' + letters[i].toUpperCase(),
      ctrlKey: true,
      shiftKey: true,
    }
    const win = {
      ...key,
      key: '!',
      code: 'Digit' + (i + 1),
      ctrlKey: true,
      shiftKey: true,
    }
    assert.equal(globalShortcutId(mac, '⌘'), ids[i])
    assert.equal(globalShortcutId(win, 'Ctrl'), ids[i])
    assert.equal(globalShortcutId(mac, 'Ctrl'), undefined)
    assert.equal(globalShortcutId(win, '⌘'), undefined)
    for (const flag of [
      'altKey',
      'metaKey',
      'repeat',
      'isComposing',
      'defaultPrevented',
    ] as const)
      assert.equal(globalShortcutId({ ...mac, [flag]: true }, '⌘'), undefined)
    assert.equal(globalShortcutId({ ...mac, ctrlKey: false }, '⌘'), undefined)
    assert.equal(globalShortcutId({ ...mac, shiftKey: false }, '⌘'), undefined)
    assert.equal(
      globalShortcutId({ ...mac, getModifierState: () => true }, '⌘'),
      undefined,
    )
    assert.equal(globalShortcutId({ ...mac, key: 'Process' }, '⌘'), undefined)
    assert.equal(
      globalShortcutLabel(
        shellShortcuts.find((x) => x.id === ids[i])!,
        '⌘',
      ),
      'Ctrl + Shift + ' + letters[i].toUpperCase(),
    )
  }
  assert.equal(
    globalShortcutId(
      { ...key, key: 'T', code: 'KeyT', ctrlKey: true, shiftKey: true },
      '⌘',
    ),
    undefined,
  )
  assert.equal(
    globalShortcutId(
      { ...key, key: '0', code: 'Digit0', ctrlKey: true, shiftKey: true },
      'Ctrl',
    ),
    undefined,
  )
  assert.equal(
    globalShortcutLabel(
      shellShortcuts.find((x) => x.id === 'search-table')!,
      'Ctrl',
    ),
    'Ctrl + Shift + 7',
  )
})
