import { useEffect, useRef, useState, type RefObject } from 'react'
import {
  ArrowDown,
  ArrowUp,
  CornerDownLeft,
  BookOpen,
  Keyboard,
  SearchX,
  type LucideIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import type { PortalNavGroup, PortalNavItem } from './portal-shell'
import { NavigationIcon } from './navigation-icon'
import {
  bareShortcut,
  shellShortcuts,
  type ShellCommand,
} from './keyboard-shortcuts'

interface CommandEntry {
  id: string
  label: string
  context: string
  icon: LucideIcon
  iconKey?: string
  keywords: string[]
  action: () => void
}

function navEntries(
  items: readonly PortalNavItem[],
  context: string,
  onNavigate: (id: string) => void,
): CommandEntry[] {
  return items.flatMap((item) =>
    item.children?.length
      ? navEntries(
          item.children,
          [context, item.label].filter(Boolean).join(' / '),
          onNavigate,
        )
      : [
          {
            id: item.id,
            label: item.label,
            context,
            icon: item.icon,
            iconKey: item.iconKey,
            keywords: [context],
            action: () => onNavigate(item.id),
          },
        ],
  )
}

export function PortalCommand({
  open,
  onOpenChange,
  groups,
  onNavigate,
  guide,
  translate,
  triggerRef,
  commands,
  modifier,
  shortcutsEnabled,
  onShortcutsEnabled,
  initialMode,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  groups: readonly PortalNavGroup[]
  onNavigate: (id: string) => void
  guide?: { label: string; onOpen: () => void }
  translate?: (en: string, id: string) => string
  triggerRef: RefObject<HTMLButtonElement | null>
  commands: readonly ShellCommand[]
  modifier: string
  shortcutsEnabled: boolean
  onShortcutsEnabled: (enabled: boolean) => void
  initialMode: boolean
}) {
  const t = translate ?? ((en: string) => en)
  const [query, setQuery] = useState('')
  const typed = useRef(false)
  const [mode, setMode] = useState(initialMode)
  const shortcutPanel = useRef<HTMLDivElement>(null)
  const deferred = useRef<(() => void) | null>(null)
  useEffect(() => {
    if (open) setMode(initialMode)
  }, [open, initialMode])
  useEffect(() => {
    if (open && mode) shortcutPanel.current?.focus({ preventScroll: true })
  }, [open, mode])
  const inputRef = useRef<HTMLInputElement>(null)
  const focusOrigin = useRef<HTMLElement | null>(null)
  const entries = groups.flatMap((group) =>
    navEntries(
      group.items,
      group.label || t('Workspace', 'Ruang kerja'),
      onNavigate,
    ),
  )
  const sections = [
    { heading: t('Navigation', 'Navigasi'), items: entries },
    ...(guide
      ? [
          {
            heading: 'Help',
            items: [
              {
                id: 'portal-guide',
                label: guide.label,
                context: 'Help & guidance',
                icon: BookOpen,
                keywords: ['help', 'support', 'guide'],
                action: guide.onOpen,
              },
            ],
          },
        ]
      : []),
  ]
  function close() {
    typed.current = false
    setQuery('')
    setMode(false)
    onOpenChange(false)
  }
  function invoke(command: ShellCommand) {
    if (command.afterClose) deferred.current = command.run
    close()
    if (!command.afterClose) command.run()
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) close()
        else onOpenChange(true)
      }}
    >
      <DialogContent
        className="portal-command-dialog !gap-0 !p-0 sm:!max-w-[560px]"
        showCloseButton={false}
        onEscapeKeyDown={(event) => {
          if (event.isComposing || event.repeat) {
            event.preventDefault()
            return
          }
          if (!mode) return
          event.preventDefault()
          setMode(false)
          requestAnimationFrame(() =>
            inputRef.current?.focus({ preventScroll: true }),
          )
        }}
        onOpenAutoFocus={(event) => {
          focusOrigin.current =
            document.activeElement instanceof HTMLElement
              ? document.activeElement
              : null
          event.preventDefault()
          // Avoid unexpected virtual keyboard on touch; a tap in the field opens it.
          if (window.matchMedia('(pointer: coarse)').matches) {
            document
              .querySelector<HTMLElement>(
                '[data-slot="dialog-content"].portal-command-dialog',
              )
              ?.focus({ preventScroll: true })
          } else inputRef.current?.focus({ preventScroll: true })
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          const origin = focusOrigin.current
          if (
            origin?.isConnected &&
            origin !== document.body &&
            origin.getClientRects().length
          )
            origin.focus({ preventScroll: true })
          else if (triggerRef.current?.getClientRects().length)
            triggerRef.current.focus({ preventScroll: true })
          else
            document
              .querySelector<HTMLElement>(
                '.portal-shell:not(.portal-session-pending)',
              )
              ?.focus({ preventScroll: true })
          setQuery('')
          const action = deferred.current
          deferred.current = null
          if (action) requestAnimationFrame(action)
        }}
      >
        <DialogTitle className="sr-only">
          {t('Search commands', 'Cari perintah')}
        </DialogTitle>
        <DialogDescription className="sr-only">
          {t(
            'Find a permitted destination in your workspace.',
            'Cari tujuan yang tersedia di ruang kerja Anda.',
          )}
        </DialogDescription>
        {mode ? (
          <div
            ref={shortcutPanel}
            tabIndex={-1}
            className="min-w-0 outline-none"
            role="group"
            aria-label={t(
              'Direct keyboard controls',
              'Kontrol keyboard langsung',
            )}
            data-keyboard-shortcut-mode
            onKeyDown={(event) => {
              if (
                !bareShortcut(event.nativeEvent) ||
                !shortcutsEnabled ||
                event.target instanceof HTMLInputElement
              )
                return
              const entry = shellShortcuts.find(
                (item) => item.key === event.key.toUpperCase(),
              )
              const command = commands.find((item) => item.id === entry?.id)
              if (!command) return
              event.preventDefault()
              event.stopPropagation()
              invoke(command)
            }}
          >
            <div className="flex items-center justify-between gap-2 border-b p-3">
              <span className="font-semibold">
                {t('Keyboard shortcuts', 'Pintasan keyboard')}
              </span>
              <Button
                variant="text"
                size="sm"
                onClick={() => {
                  setMode(false)
                  requestAnimationFrame(() =>
                    inputRef.current?.focus({ preventScroll: true }),
                  )
                }}
              >
                {t('Back', 'Kembali')} <kbd>Esc</kbd>
              </Button>
            </div>
            <div className="space-y-1 overflow-y-auto max-h-[55dvh] p-3">
              <p className="text-xs text-muted-foreground pb-2">
                {t(
                  'Press a shortcut key in this list to run the action.',
                  'Tekan tombol pintasan dalam daftar ini untuk menjalankan tindakan.',
                )}
              </p>
              {shellShortcuts.map((item) => {
                const command = commands.find((c) => c.id === item.id)
                return command ? (
                  <Button
                    key={item.id}
                    variant="ghost"
                    className="min-h-11 w-full justify-between gap-2"
                    onClick={() => invoke(command)}
                    aria-keyshortcuts={shortcutsEnabled ? item.key : undefined}
                  >
                    <span className="min-w-0 whitespace-normal text-left">
                      {command.label}
                    </span>
                    {shortcutsEnabled && (
                      <kbd className="shrink-0">{item.key}</kbd>
                    )}
                  </Button>
                ) : null
              })}
              <p className="text-xs text-muted-foreground pt-2">
                {shortcutsEnabled
                  ? modifier + ' K · Space · ' + t('key', 'tombol')
                  : t(
                      'Keyboard shortcuts are disabled on this device.',
                      'Pintasan keyboard dinonaktifkan pada perangkat ini.',
                    )}
              </p>
              <Button
                variant="outline"
                className="w-full min-h-11"
                aria-pressed={!shortcutsEnabled}
                onClick={() => onShortcutsEnabled(!shortcutsEnabled)}
              >
                {shortcutsEnabled
                  ? t(
                      'Disable keyboard shortcuts',
                      'Nonaktifkan pintasan keyboard',
                    )
                  : t(
                      'Enable keyboard shortcuts',
                      'Aktifkan pintasan keyboard',
                    )}
              </Button>
            </div>
          </div>
        ) : (
          <Command label={t('Workspace commands', 'Perintah ruang kerja')} loop>
            <div className="portal-command-header">
              <CommandInput
                ref={inputRef}
                aria-label={t('Search menu', 'Cari menu')}
                placeholder={t('Search commands…', 'Cari perintah…')}
                value={query}
                onValueChange={(value) => {
                  typed.current = true
                  setQuery(value)
                }}
                onKeyDown={(event) => {
                  if (
                    shortcutsEnabled &&
                    !query &&
                    !typed.current &&
                    event.key === ' ' &&
                    bareShortcut(event.nativeEvent)
                  ) {
                    event.preventDefault()
                    event.stopPropagation()
                    setMode(true)
                  }
                }}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="portal-command-cancel"
                onClick={close}
                aria-label={t('Close command search', 'Tutup pencarian')}
              >
                <span className="portal-command-escape">Esc</span>
                <span className="portal-command-cancel-label">
                  {t('Cancel', 'Batal')}
                </span>
              </Button>
            </div>
            <CommandList className="portal-command-list">
              <CommandEmpty>
                <SearchX className="mx-auto mb-3 size-6" aria-hidden="true" />
                <p className="font-medium text-foreground">
                  {t('No matching commands', 'Perintah tidak ditemukan')}
                </p>
                <p className="mt-1 text-xs">
                  {t(
                    'Try another page or topic.',
                    'Coba halaman atau topik lain.',
                  )}
                </p>
              </CommandEmpty>
              {sections.map((section) => (
                <CommandGroup key={section.heading} heading={section.heading}>
                  {section.items.map((entry) => (
                    <CommandItem
                      key={entry.id}
                      value={entry.id + ' ' + entry.label}
                      keywords={entry.keywords}
                      onSelect={() => {
                        close()
                        entry.action()
                      }}
                    >
                      <NavigationIcon
                        iconKey={entry.iconKey}
                        fallback={entry.icon}
                        className="text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span className="portal-command-item-copy">
                        <span className="truncate font-medium">
                          {entry.label}
                        </span>
                        <span className="portal-command-context">
                          {entry.context}
                        </span>
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ))}
              <CommandGroup heading={t('App controls', 'Kontrol aplikasi')}>
                <CommandItem
                  value="shortcut-list"
                  keywords={[t('Keyboard shortcuts', 'Pintasan keyboard')]}
                  onSelect={() => setMode(true)}
                >
                  <Keyboard
                    aria-hidden
                    className="size-4 text-muted-foreground"
                  />
                  <span className="min-w-0 flex-1">
                    {t('Show shortcut list', 'Tampilkan daftar pintasan')}
                  </span>
                  {shortcutsEnabled && <kbd>Space</kbd>}
                </CommandItem>
                {commands.map((command) => (
                  <CommandItem
                    key={command.id}
                    value={command.id + ' ' + command.label}
                    keywords={
                      shellShortcuts
                        .find((item) => item.id === command.id)
                        ?.label.slice() ?? []
                    }
                    onSelect={() => invoke(command)}
                  >
                    <Keyboard
                      aria-hidden
                      className="size-4 text-muted-foreground"
                    />
                    <span className="min-w-0 flex-1">{command.label}</span>
                    {shortcutsEnabled && (
                      <kbd>
                        {
                          shellShortcuts.find((item) => item.id === command.id)
                            ?.key
                        }
                      </kbd>
                    )}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
            <footer className="portal-command-footer" aria-hidden="true">
              <span className="flex items-center gap-2">
                <kbd>
                  <ArrowUp />
                  <ArrowDown />
                </kbd>{' '}
                {t('Navigate', 'Navigasi')}
              </span>
              <span className="flex items-center gap-2">
                <kbd>
                  <CornerDownLeft />
                </kbd>{' '}
                {t('Open', 'Buka')}
              </span>
              <span className="ml-auto">
                {t('Workspace navigation', 'Navigasi ruang kerja')}
              </span>
            </footer>
          </Command>
        )}
      </DialogContent>
    </Dialog>
  )
}
