import {
  useRef,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react'

interface ActivationFlags {
  defaultPrevented: boolean
  button?: number
  altKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
}
export function unmodifiedPrimary(flags: ActivationFlags) {
  return (
    !flags.defaultPrevented &&
    (flags.button === undefined || flags.button === 0) &&
    !flags.altKey &&
    !flags.ctrlKey &&
    !flags.metaKey &&
    !flags.shiftKey
  )
}
export function rowPointerMoved(
  start: { x: number; y: number },
  next: { x: number; y: number },
) {
  return Math.hypot(next.x - start.x, next.y - start.y) > 8
}
/** Consumer-provided primary actions are deliberately separate from row context actions. */
export function resolveRowPrimary<
  T,
  A extends { destructive?: boolean; available?: (row: T) => boolean },
>(row: T, busy: boolean, getRowAction?: (row: T) => A | undefined) {
  const action = busy ? undefined : getRowAction?.(row)
  return action &&
    !action.destructive &&
    (!action.available || action.available(row))
    ? action
    : undefined
}
const interactiveSelector = [
  'button',
  'a[href]',
  'input',
  'select',
  'textarea',
  'label',
  'summary',
  '[contenteditable]:not([contenteditable="false"])',
  '[role="button"]',
  '[role="link"]',
  '[role="menuitem"]',
  '[role="checkbox"]',
  '[role="switch"]',
  '[role="combobox"]',
  '[role="option"]',
  '[aria-haspopup]',
  '[data-slot="tooltip-trigger"]',
  '[data-row-action-ignore]',
  '[tabindex]:not([tabindex="-1"])',
].join(',')
function isNestedInteraction(
  target: EventTarget | null,
  container: HTMLElement,
) {
  if (!(target instanceof Element) || !container.contains(target)) return true
  const interactive = target.closest(interactiveSelector)
  return (
    !!interactive &&
    interactive !== container &&
    container.contains(interactive)
  )
}
function selectedTextWithin(container: HTMLElement) {
  const selection = container.ownerDocument.getSelection()
  if (!selection || selection.isCollapsed) return false
  return (
    (!!selection.anchorNode && container.contains(selection.anchorNode)) ||
    (!!selection.focusNode && container.contains(selection.focusNode)) ||
    selection.containsNode(container, true)
  )
}
interface PointerPress {
  id: number
  x: number
  y: number
  cancelled: boolean
}
/** Opt-in row activation. No action is inferred from cells or context menus.
 * Native table rows retain their semantics; nested controls own their events.
 * A mobile primary button can use the same gesture checks with native keyboard click.
 */
export function useRowPrimaryAction() {
  const presses = useRef(new WeakMap<HTMLElement, PointerPress>())
  return function rowPrimaryHandlers(
    activate: ((element: HTMLElement) => void) | undefined,
    { nativeButton = false }: { nativeButton?: boolean } = {},
  ) {
    if (!activate) return {}
    return {
      onPointerDown(event: PointerEvent<HTMLElement>) {
        const element = event.currentTarget
        if (
          !unmodifiedPrimary(event) ||
          !event.isPrimary ||
          isNestedInteraction(event.target, element)
        ) {
          presses.current.delete(element)
          return
        }
        presses.current.set(element, {
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          cancelled: false,
        })
      },
      onPointerMove(event: PointerEvent<HTMLElement>) {
        const press = presses.current.get(event.currentTarget)
        if (
          press &&
          press.id === event.pointerId &&
          rowPointerMoved(press, { x: event.clientX, y: event.clientY })
        )
          press.cancelled = true
      },
      onPointerUp(event: PointerEvent<HTMLElement>) {
        const press = presses.current.get(event.currentTarget)
        if (
          press &&
          press.id === event.pointerId &&
          rowPointerMoved(press, { x: event.clientX, y: event.clientY })
        )
          press.cancelled = true
      },
      onPointerCancel(event: PointerEvent<HTMLElement>) {
        presses.current.delete(event.currentTarget)
      },
      onClick(event: MouseEvent<HTMLElement>) {
        const element = event.currentTarget,
          press = presses.current.get(element)
        presses.current.delete(element)
        if (
          !unmodifiedPrimary(event) ||
          isNestedInteraction(event.target, element) ||
          selectedTextWithin(element)
        )
          return
        if (event.detail === 0) {
          if (nativeButton) activate(element)
          return
        }
        if (
          !press ||
          press.cancelled ||
          rowPointerMoved(press, { x: event.clientX, y: event.clientY })
        )
          return
        activate(element)
      },
      onKeyDown(event: KeyboardEvent<HTMLElement>) {
        if (
          nativeButton ||
          event.target !== event.currentTarget ||
          event.key !== 'Enter' ||
          event.repeat ||
          !unmodifiedPrimary(event)
        )
          return
        event.preventDefault()
        activate(event.currentTarget)
      },
    }
  }
}
