import type { ComponentProps, ReactNode } from 'react'
import {
  DropdownMenuContent,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu'
import {
  ContextMenuContent,
  ContextMenuItem,
} from '@/components/ui/context-menu'
import { cn } from '@/lib/utils'

const menuWidth =
  'w-max min-w-[min(10rem,calc(100vw-24px))] max-w-[min(15rem,calc(100vw-24px))]'
const itemStyle =
  'min-h-9 max-md:min-h-11 min-w-0 gap-2 whitespace-nowrap px-2.5'

export function RowActionMenuContent({
  className,
  ...props
}: ComponentProps<typeof DropdownMenuContent>) {
  return (
    <DropdownMenuContent
      align="end"
      collisionPadding={12}
      {...props}
      className={cn(menuWidth, className)}
    />
  )
}

export function RowActionMenuItem({
  label,
  children,
  className,
  ...props
}: Omit<ComponentProps<typeof DropdownMenuItem>, 'children'> & {
  label: string
  children?: ReactNode
}) {
  return (
    <DropdownMenuItem
      {...props}
      aria-label={label}
      textValue={label}
      title={label}
      className={cn(itemStyle, className)}
    >
      {children}
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </DropdownMenuItem>
  )
}

export function RowActionContextContent({
  className,
  ...props
}: ComponentProps<typeof ContextMenuContent>) {
  return (
    <ContextMenuContent
      collisionPadding={12}
      {...props}
      className={cn(menuWidth, className)}
    />
  )
}

export function RowActionContextItem({
  label,
  children,
  className,
  ...props
}: Omit<ComponentProps<typeof ContextMenuItem>, 'children'> & {
  label: string
  children?: ReactNode
}) {
  return (
    <ContextMenuItem
      {...props}
      aria-label={label}
      textValue={label}
      title={label}
      className={cn(itemStyle, className)}
    >
      {children}
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </ContextMenuItem>
  )
}
