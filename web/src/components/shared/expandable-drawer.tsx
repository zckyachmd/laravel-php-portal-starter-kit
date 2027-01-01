import type { ComponentProps } from 'react'
import type { useExpandableDrawer } from './use-expandable-drawer'
import { DrawerContent, DrawerHandle } from '@/components/ui/drawer'
import { cn } from '@/lib/utils'

export function ExpandableDrawerContent({
  state,
  expandLabel,
  collapseLabel,
  children,
  className,
  ...props
}: ComponentProps<typeof DrawerContent> & {
  state: ReturnType<typeof useExpandableDrawer>
  expandLabel: string
  collapseLabel: string
}) {
  const { expanded, setExpanded, handlePointerDown, handleClick } = state
  return (
    <DrawerContent
      {...props}
      showHandle={false}
      className={cn('portal-expandable-drawer', className)}
    >
      <div className="portal-expandable-surface">
        <DrawerHandle
          preventCycle
          role="button"
          tabIndex={0}
          aria-hidden={false}
          aria-label={expanded ? collapseLabel : expandLabel}
          aria-expanded={expanded}
          className="portal-expandable-handle"
          onPointerDownCapture={handlePointerDown}
          onClick={handleClick}
          onKeyDown={(event) => {
            if (!['Enter', ' ', 'ArrowUp', 'ArrowDown'].includes(event.key))
              return
            event.preventDefault()
            if (event.key === 'ArrowUp') setExpanded(true)
            else if (event.key === 'ArrowDown') setExpanded(false)
            else setExpanded((value) => !value)
          }}
        />
        {children}
      </div>
    </DrawerContent>
  )
}
