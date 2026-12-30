export const shellShortcuts = [
  { id: 'sidebar', key: 'S', label: ['Toggle sidebar', 'Alihkan navigasi'] },
  {
    id: 'fullscreen',
    key: 'F',
    label: ['Toggle fullscreen', 'Alihkan layar penuh'],
  },
  {
    id: 'focus',
    key: 'K',
    label: ['Toggle focus mode (kiosk)', 'Alihkan mode fokus (kiosk)'],
  },
  {
    id: 'appearance',
    key: 'A',
    label: ['Toggle appearance', 'Alihkan tampilan'],
  },
  {
    id: 'notifications',
    key: 'N',
    label: ['Open notifications', 'Buka notifikasi'],
  },
  {
    id: 'search-table',
    key: 'T',
    label: ['Search this table', 'Cari pada tabel ini'],
  },
  { id: 'help', key: 'H', label: ['Keyboard shortcuts', 'Pintasan keyboard'] },
] as const
export type ShellShortcutId = (typeof shellShortcuts)[number]['id']
export type ShellShortcut = (typeof shellShortcuts)[number]
export type ShellCommand = {
  id: ShellShortcutId
  label: string
  run: () => void
  afterClose?: boolean
}

export function shortcutModifier(platform: string) {
  return /Mac|iPad|iPhone|iPod/i.test(platform) ? '⌘' : 'Ctrl'
}

export type ShortcutKey = Pick<
  KeyboardEvent,
  | 'key'
  | 'metaKey'
  | 'ctrlKey'
  | 'altKey'
  | 'shiftKey'
  | 'repeat'
  | 'isComposing'
  | 'defaultPrevented'
>
export function bareShortcut(event: ShortcutKey) {
  return (
    !event.defaultPrevented &&
    !event.repeat &&
    !event.isComposing &&
    !event.altKey &&
    !event.shiftKey &&
    !event.ctrlKey &&
    !event.metaKey
  )
}
export function isPaletteShortcut(event: ShortcutKey, modifier: string) {
  return (
    !event.defaultPrevented &&
    !event.repeat &&
    !event.isComposing &&
    !event.altKey &&
    !event.shiftKey &&
    (modifier === '⌘'
      ? event.metaKey && !event.ctrlKey
      : event.ctrlKey && !event.metaKey) &&
    event.key.toLowerCase() === 'k'
  )
}
export function isEditableShortcutTarget(target: EventTarget | null) {
  return (
    target instanceof Element &&
    !!target.closest(
      'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="combobox"],[role="searchbox"],[role="spinbutton"],[role="slider"]',
    )
  )
}

// Radix/Vaul own Escape and focus for their mounted layers. Observe before
// dispatch so a primitive that closes synchronously cannot cascade to the shell.
const ownedLayers = [
  'dialog',
  'alert-dialog',
  'sheet',
  'drawer',
  'popover',
  'select',
  'dropdown-menu',
  'dropdown-menu-sub',
  'context-menu',
  'context-menu-sub',
  'hover-card',
]
  .map((slot) => '[data-slot="' + slot + '-content"][data-state="open"]')
  .join(',')
export function hasOwnedLayer(doc: Document) {
  return !!doc.querySelector(ownedLayers)
}
