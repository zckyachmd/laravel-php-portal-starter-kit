import * as React from 'react'
import { cn } from 'cn'
import { Dialog as DialogPrimitive } from 'radix-ui'

import { Button } from '@/components/ui/button'
import { XIcon } from 'lucide-react'

function Dialog({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        'fixed inset-0 isolate z-50 bg-scrim duration-100 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0',
        className,
      )}
      {...props}
    />
  )
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  size = 'standard',
  layout,
  onOpenAutoFocus,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full' | 'compact' | 'standard' | 'wide'
  layout?: 'default' | 'scroll'
}) {
  const resolvedLayout = size === 'full' ? 'scroll' : (layout ?? 'default')
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        data-size={size}
        data-layout={resolvedLayout}
        onOpenAutoFocus={
          onOpenAutoFocus ??
          ((event) => {
            if (event.target instanceof HTMLElement) {
              event.preventDefault()
              event.target.focus({ preventScroll: true })
            }
          })
        }
        className={cn(
          'fixed z-50 grid w-full max-w-[calc(100%-2rem)] gap-4 rounded-inspector bg-popover p-5 shadow-inspector text-sm text-popover-foreground ring-1 ring-foreground/10 duration-100 outline-none max-h-[calc(100dvh-32px)] overflow-y-auto data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0',
          size !== 'full' &&
            'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 data-open:zoom-in-95 data-closed:zoom-out-95',
          (size === 'compact' || size === 'sm') &&
            'max-w-[min(var(--portal-dialog-sm),calc(100%_-_2rem))]',
          (size === 'standard' || size === 'md') &&
            'max-w-[min(var(--portal-dialog-md),calc(100%_-_2rem))]',
          size === 'lg' &&
            'max-w-[min(var(--portal-dialog-lg),calc(100%_-_2rem))]',
          size === 'wide' &&
            'max-w-[min(var(--portal-dialog-wide),calc(100%_-_2rem))]',
          size === 'xl' &&
            'max-w-[min(var(--portal-dialog-xl),calc(100%_-_2rem))]',
          size === 'full' && 'portal-dialog-full',
          resolvedLayout === 'scroll' &&
            'portal-dialog-scroll flex max-h-[calc(100dvh-32px)] flex-col gap-0 overflow-hidden p-0',
          className,
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close data-slot="dialog-close" asChild>
            <Button
              variant="ghost"
              className="absolute top-2 right-2"
              size="icon-sm"
            >
              <XIcon />
              <span className="sr-only">Close</span>
            </Button>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="dialog-header"
      className={cn('flex flex-col gap-2', className)}
      {...props}
    />
  )
}

function DialogBody({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="dialog-body"
      className={cn(
        'min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 md:px-5',
        className,
      )}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  layout = 'default',
  children,
  ...props
}: React.ComponentProps<'div'> & {
  showCloseButton?: boolean
  layout?: 'default' | 'attached'
}) {
  return (
    <div
      data-slot="dialog-footer"
      data-layout={layout}
      className={cn(
        'flex flex-col-reverse gap-2 border-t bg-muted/50 sm:flex-row sm:justify-end',
        layout === 'attached'
          ? 'mx-0 mb-0 shrink-0 rounded-none px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-5 md:pb-3'
          : '-mx-5 -mb-5 rounded-b-xl p-5',
        className,
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close asChild>
          <Button variant="outline">Close</Button>
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(
        'font-heading text-lg leading-tight font-semibold',
        className,
      )}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        'text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground',
        className,
      )}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
