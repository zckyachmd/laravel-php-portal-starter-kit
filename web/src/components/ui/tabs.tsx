import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from 'cn'
import { Tabs as TabsPrimitive } from 'radix-ui'
import './tabs.css'

function Tabs({
  className,
  orientation = 'horizontal',
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      data-orientation={orientation}
      className={cn(
        'group/tabs flex gap-2 data-horizontal:flex-col',
        className,
      )}
      {...props}
    />
  )
}

const tabsListVariants = cva(
  'group/tabs-list inline-flex w-fit items-center justify-center rounded-lg p-[3px] text-muted-foreground group-data-vertical/tabs:h-fit group-data-vertical/tabs:flex-col data-[variant=line]:rounded-none',
  {
    variants: {
      variant: {
        default: 'bg-muted group-data-horizontal/tabs:h-8',
        line: 'gap-1 bg-transparent group-data-horizontal/tabs:h-auto group-data-horizontal/tabs:min-h-11 group-data-horizontal/tabs:items-stretch group-data-horizontal/tabs:py-0',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
)

function TabsList({
  className,
  variant = 'default',
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List> &
  VariantProps<typeof tabsListVariants>) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      data-variant={variant}
      className={cn(tabsListVariants({ variant }), className)}
      {...props}
    />
  )
}

function TabsTrigger({
  className,
  onPointerDownCapture,
  onPointerUpCapture,
  onPointerCancelCapture,
  onMouseDownCapture,
  onKeyDownCapture,
  onBlurCapture,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  // Radix focuses its trigger synchronously on mouse down. Some browsers
  // report that programmatic focus as focus-visible even for a pointer click.
  // Keep focus and roving tab semantics; only track the visual origin.
  function markPointer(event: React.MouseEvent<HTMLButtonElement>) {
    if (event.button === 0 && !event.ctrlKey && !event.defaultPrevented)
      event.currentTarget.dataset.pointerFocus = 'true'
  }
  function clearUnfocusedPointer(event: React.PointerEvent<HTMLButtonElement>) {
    if (event.currentTarget.ownerDocument.activeElement !== event.currentTarget)
      delete event.currentTarget.dataset.pointerFocus
  }
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        "relative inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-1.5 py-0.5 text-sm font-medium whitespace-nowrap text-foreground/60 transition-[color,background-color,border-color,box-shadow] motion-reduce:transition-none group-data-vertical/tabs:w-full group-data-vertical/tabs:justify-start hover:text-foreground disabled:pointer-events-none disabled:opacity-50 has-data-[icon=inline-end]:pr-1 has-data-[icon=inline-start]:pl-1 dark:text-muted-foreground dark:hover:text-foreground group-data-[variant=default]/tabs-list:data-active:shadow-sm group-data-[variant=line]/tabs-list:data-active:shadow-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        'group-data-horizontal/tabs:group-data-[variant=line]/tabs-list:h-auto group-data-horizontal/tabs:group-data-[variant=line]/tabs-list:self-stretch group-data-[variant=line]/tabs-list:bg-transparent group-data-[variant=line]/tabs-list:data-active:bg-transparent dark:group-data-[variant=line]/tabs-list:data-active:border-transparent dark:group-data-[variant=line]/tabs-list:data-active:bg-transparent',
        'data-active:bg-background data-active:text-foreground dark:data-active:border-input dark:data-active:bg-input/30 dark:data-active:text-foreground',
        'after:absolute after:bg-foreground after:opacity-0 after:transition-opacity group-data-horizontal/tabs:after:inset-x-0 group-data-horizontal/tabs:after:bottom-0 group-data-horizontal/tabs:after:h-0.5 group-data-vertical/tabs:after:inset-y-0 group-data-vertical/tabs:after:-right-1 group-data-vertical/tabs:after:w-0.5 group-data-[variant=line]/tabs-list:data-active:after:opacity-100',
        className,
      )}
      {...props}
      onPointerDownCapture={(event) => {
        onPointerDownCapture?.(event)
        markPointer(event)
      }}
      onPointerUpCapture={(event) => {
        onPointerUpCapture?.(event)
        clearUnfocusedPointer(event)
      }}
      onPointerCancelCapture={(event) => {
        onPointerCancelCapture?.(event)
        clearUnfocusedPointer(event)
      }}
      onMouseDownCapture={(event) => {
        onMouseDownCapture?.(event)
        // Also covers the compatibility mouse event after a touch tap.
        markPointer(event)
      }}
      onKeyDownCapture={(event) => {
        delete event.currentTarget.dataset.pointerFocus
        onKeyDownCapture?.(event)
      }}
      onBlurCapture={(event) => {
        delete event.currentTarget.dataset.pointerFocus
        onBlurCapture?.(event)
      }}
    />
  )
}

function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn('flex-1 text-sm outline-none', className)}
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTrigger, TabsContent }
