import { useRef, useState, type RefObject } from 'react'
import {
  ArrowDown,
  ArrowUp,
  CornerDownLeft,
  BookOpen,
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

interface CommandEntry {
  id: string
  label: string
  context: string
  icon: LucideIcon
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
      ? navEntries(item.children, context + ' / ' + item.label, onNavigate)
      : [
          {
            id: item.id,
            label: item.label,
            context,
            icon: item.icon,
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
  triggerRef,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  groups: readonly PortalNavGroup[]
  onNavigate: (id: string) => void
  guide: { label: string; onOpen: () => void }
  triggerRef: RefObject<HTMLButtonElement | null>
}) {
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const focusOrigin = useRef<HTMLElement | null>(null)
  const entries = groups.flatMap((group) =>
    navEntries(group.items, group.label, onNavigate),
  )
  const sections = [
    { heading: 'Navigation', items: entries },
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
  function close() {
    setQuery('')
    onOpenChange(false)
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
          if (origin?.isConnected && origin !== document.body)
            origin.focus({ preventScroll: true })
          else triggerRef.current?.focus({ preventScroll: true })
          setQuery('')
        }}
      >
        <DialogTitle className="sr-only">Search commands</DialogTitle>
        <DialogDescription className="sr-only">
          Find a permitted destination in your workspace.
        </DialogDescription>
        <Command label="Workspace commands" loop>
          <div className="portal-command-header">
            <CommandInput
              ref={inputRef}
              aria-label="Search menu"
              placeholder="Search commands…"
              value={query}
              onValueChange={setQuery}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="portal-command-cancel"
              onClick={close}
              aria-label="Close command search"
            >
              <span className="portal-command-escape">Esc</span>
              <span className="portal-command-cancel-label">Cancel</span>
            </Button>
          </div>
          <CommandList className="portal-command-list">
            <CommandEmpty>
              <SearchX className="mx-auto mb-3 size-6" aria-hidden="true" />
              <p className="font-medium text-foreground">
                No matching commands
              </p>
              <p className="mt-1 text-xs">Try another page or topic.</p>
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
                    <entry.icon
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
          </CommandList>
          <footer className="portal-command-footer" aria-hidden="true">
            <span className="flex items-center gap-2">
              <kbd>
                <ArrowUp />
                <ArrowDown />
              </kbd>{' '}
              Navigate
            </span>
            <span className="flex items-center gap-2">
              <kbd>
                <CornerDownLeft />
              </kbd>{' '}
              Open
            </span>
            <span className="ml-auto">Workspace navigation</span>
          </footer>
        </Command>
      </DialogContent>
    </Dialog>
  )
}
