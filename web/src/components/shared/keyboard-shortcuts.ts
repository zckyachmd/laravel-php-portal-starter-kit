export const shellShortcuts = [
  {
    id: 'sidebar',
    windowsKey: '1',
    key: 'S',
    label: ['Toggle sidebar', 'Alihkan navigasi'],
    detail: [
      'Expand or collapse desktop navigation, or open the mobile navigation sheet.',
      'Buka atau ciutkan navigasi desktop, atau buka panel navigasi seluler.',
    ],
  },
  {
    id: 'fullscreen',
    windowsKey: '2',
    key: 'F',
    label: ['Toggle fullscreen', 'Alihkan layar penuh'],
    detail: [
      'Enter or leave browser fullscreen when supported by the current device.',
      'Masuk atau keluar layar penuh browser jika didukung perangkat saat ini.',
    ],
  },
  {
    id: 'focus',
    windowsKey: '3',
    key: 'K',
    label: ['Toggle focus mode (kiosk)', 'Alihkan mode fokus (kiosk)'],
    detail: [
      'Hide navigation chrome without changing the current page or permissions.',
      'Sembunyikan navigasi tanpa mengubah halaman aktif atau izin Anda.',
    ],
  },
  {
    id: 'appearance',
    windowsKey: '4',
    key: 'A',
    label: ['Toggle appearance', 'Alihkan tampilan'],
    detail: [
      'Switch light and dark appearance if your account can change it.',
      'Alihkan tampilan terang dan gelap jika akun Anda dapat mengubahnya.',
    ],
  },
  {
    id: 'notifications',
    windowsKey: '5',
    key: 'N',
    label: ['Open notifications', 'Buka notifikasi'],
    detail: [
      'Open the same notification panel available from the bell.',
      'Buka panel notifikasi yang sama dengan tombol lonceng.',
    ],
  },
  {
    id: 'search-table',
    windowsKey: '7',
    key: 'T',
    label: ['Search this table', 'Cari pada tabel ini'],
    detail: [
      'Focus the existing search field when exactly one supported table search is present.',
      'Fokuskan pencarian yang ada jika hanya satu pencarian tabel yang didukung tersedia.',
    ],
  },
  {
    id: 'help',
    windowsKey: '6',
    key: 'H',
    label: ['Keyboard shortcuts guide', 'Panduan pintasan keyboard'],
    detail: [
      'Open the authorized Guide article about shortcut keys and their behavior.',
      'Buka artikel Panduan yang tersedia mengenai tombol pintasan dan perilakunya.',
    ],
  },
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
function combinationKey(
  event: ShortcutKey &
    Pick<KeyboardEvent, 'code'> & {
      getModifierState?: (key: string) => boolean
    },
): boolean {
  if (
    event.defaultPrevented ||
    event.repeat ||
    event.isComposing ||
    event.key === 'Process' ||
    event.key === 'Dead' ||
    event.metaKey ||
    event.altKey ||
    !event.ctrlKey ||
    !event.shiftKey ||
    event.getModifierState?.('AltGraph')
  )
    return false
  return true
}

export function globalShortcutId(
  event: ShortcutKey &
    Pick<KeyboardEvent, 'code'> & {
      getModifierState?: (key: string) => boolean
    },
  modifier: string,
): ShellShortcutId | undefined {
  if (!combinationKey(event)) return
  const item = shellShortcuts.find(
    (item) =>
      item.id !== 'search-table' &&
      (modifier === '⌘'
        ? event.key.toUpperCase() === item.key
        : event.code === 'Digit' + item.windowsKey),
  )
  return item?.id
}
export function globalShortcutLabel(
  item: ShellShortcut,
  modifier: string,
  aria = false,
) {
  const key = modifier === '⌘' ? item.key : item.windowsKey
  return (aria ? 'Control+Shift+' : 'Ctrl + Shift + ') + key
}
export function contextSearchTarget(event: KeyboardEvent, modifier: string) {
  if (
    !combinationKey(event) ||
    (modifier === '⌘'
      ? event.key.toUpperCase() !== 'T'
      : event.code !== 'Digit7') ||
    !(event.target instanceof Element) ||
    isEditableShortcutTarget(event.target)
  )
    return
  const scope = event.target.closest('[data-portal-shortcut-context]')
  if (!scope) return
  const targets = [
    ...scope.querySelectorAll<HTMLInputElement>(
      '[data-portal-shortcut-search]',
    ),
  ].filter((el) => !el.disabled && !!el.getClientRects().length)
  return targets.length === 1 ? targets[0] : undefined
}
export function isEditableShortcutTarget(target: EventTarget | null) {
  return (
    target instanceof Element &&
    !!target.closest(
      'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="combobox"],[role="searchbox"],[role="spinbutton"],[role="slider"]',
    )
  )
}

// Radix/Vaul and Base UI own Escape and focus for their mounted layers.
// Include tooltip's real Radix states and the open attributes of each shared
// primitive; don't match every aria-expanded control or closed exit animation.
const radixLayers = [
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
  'menubar',
  'menubar-sub',
  'navigation-menu',
].map((slot) => '[data-slot="' + slot + '-content"][data-state="open"]')
const ownedLayers = [
  ...radixLayers,
  '[data-slot="navigation-menu-viewport"][data-state="open"]',
  '[data-slot="tooltip-content"][data-state="delayed-open"]',
  '[data-slot="tooltip-content"][data-state="instant-open"]',
  '[data-slot="tooltip-content"][data-state="open"]',
  '[data-slot="combobox-content"][data-open]:not([data-closed])',
  '[data-slot="combobox-content"][data-state="open"]',
  '[data-vaul-drawer][data-state="open"]',
  'dialog[open]',
].join(',')
export function hasOwnedLayer(doc: Document) {
  if (doc.querySelector(ownedLayers)) return true
  // Native popover support differs by browser. Let the browser handle it
  // instead of guessing from aria-expanded or blocking an ordinary disclosure.
  try {
    return !!doc.querySelector(':popover-open')
  } catch {
    return false
  }
}

// A fullscreen change can precede delivery of the same physical Escape.
// Compare event timestamps, not a blanket cooldown, so a new Esc works normally.
export function escapeMatchesNativeFullscreenExit(
  escapeAt: number,
  exitAt: number | null,
) {
  return (
    exitAt !== null &&
    Number.isFinite(escapeAt) &&
    escapeAt > 0 &&
    escapeAt <= exitAt &&
    exitAt - escapeAt <= 250
  )
}
