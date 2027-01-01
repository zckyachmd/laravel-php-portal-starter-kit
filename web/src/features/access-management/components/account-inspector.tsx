import { useRef, type ReactNode } from 'react'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetBody,
} from '@/components/ui/sheet'

/** Shared account inspector presentation. Callers own their exact scoped query
 * and permissions; this component does not fetch or infer account authority.
 */
export function AccountInspector({
  title,
  description,
  identity,
  children,
  onClose,
  onRestoreFocus,
}: {
  title: string
  description: string
  identity?: ReactNode
  children: ReactNode
  onClose: () => void
  onRestoreFocus?: () => void
}) {
  const openingFocus = useRef<HTMLDivElement>(null)
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <SheetContent
        presentation="inspector"
        size="xl"
        className="min-w-0 gap-0 [&>[data-slot=sheet-close]]:size-11"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          openingFocus.current?.focus({ preventScroll: true })
        }}
        onCloseAutoFocus={(event) => {
          if (onRestoreFocus) {
            event.preventDefault()
            requestAnimationFrame(onRestoreFocus)
          }
        }}
      >
        <SheetHeader
          ref={openingFocus}
          tabIndex={-1}
          className="min-h-20 justify-center border-b pr-14 outline-none"
        >
          <SheetTitle className={identity ? 'sr-only' : undefined}>
            {title}
          </SheetTitle>
          <SheetDescription className={identity ? 'sr-only' : undefined}>
            {description}
          </SheetDescription>
          {identity}
        </SheetHeader>
        <SheetBody className="bg-muted/25 py-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {children}
        </SheetBody>
      </SheetContent>
    </Sheet>
  )
}
export function InspectorFacts({
  items,
}: {
  items: readonly { label: string; value: ReactNode }[]
}) {
  return (
    <dl className="divide-y rounded-xl border bg-card text-sm">
      {items.map((item) => (
        <div
          key={item.label}
          className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-3 p-3"
        >
          <dt className="text-muted-foreground">{item.label}</dt>
          <dd className="min-w-0 break-words font-medium">{item.value}</dd>
        </div>
      ))}
    </dl>
  )
}
