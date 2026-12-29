import { useLayoutEffect } from 'react'
import { router } from './router'
import './route-entry-motion.css'

const motionClass = 'portal-route-enter'

// No outgoing snapshot or transition tree. Animate only freshly committed
// content when the exact existing guest/admitted shell is still mounted.
function visible(element: Element | null): element is HTMLElement {
  return (
    element instanceof HTMLElement &&
    element.getClientRects().length > 0 &&
    !element.closest('[hidden],[inert],[aria-hidden="true"]')
  )
}

function renderedShell() {
  const guest = document.querySelector('[data-portal-guest-frame]')
  const admitted = document.querySelector(
    '.portal-shell:not(.portal-session-pending)',
  )
  return visible(guest) ? guest : visible(admitted) ? admitted : null
}

function contentTargets(shell: HTMLElement) {
  if (shell.hasAttribute('data-portal-guest-frame')) {
    const form = shell.querySelector('.auth-review-form,.auth-review-card-body')
    return visible(form) ? [form] : []
  }
  const main = shell.querySelector('.portal-main')
  if (!visible(main)) return []
  // Account's page heading and persistent logical tab row stay stationary.
  const accountSections = main.querySelector('[data-portal-account-sections]')
  if (accountSections) {
    const following: HTMLElement[] = []
    let next = accountSections.nextElementSibling
    while (next) {
      if (visible(next)) following.push(next)
      next = next.nextElementSibling
    }
    return following
  }
  return Array.from(main.children).filter(visible)
}

export function RouteEntryMotion() {
  useLayoutEffect(() => {
    let origin: { destination: string; shell: HTMLElement | null } | null = null
    const active = new Map<HTMLElement, (event: AnimationEvent) => void>()
    function cancel() {
      for (const [element, listener] of active) {
        element.removeEventListener('animationend', listener)
        element.classList.remove(motionClass)
      }
      active.clear()
    }
    const unsubscribeStart = router.subscribe(
      'onBeforeNavigate',
      ({ fromLocation, toLocation }) => {
        cancel()
        origin =
          fromLocation && fromLocation.pathname !== toLocation.pathname
            ? { destination: toLocation.pathname, shell: renderedShell() }
            : null
      },
    )
    const unsubscribeRendered = router.subscribe(
      'onRendered',
      ({ toLocation }) => {
        const shell = renderedShell()
        const sameShell =
          !!shell &&
          origin?.destination === toLocation.pathname &&
          origin.shell === shell
        origin = null
        cancel()
        if (
          !sameShell ||
          !shell ||
          document.documentElement.dataset.portalCheckingSession === 'true' ||
          document.documentElement.dataset.portalMotion === 'reduce' ||
          window.matchMedia('(prefers-reduced-motion: reduce)').matches
        )
          return
        const targets = contentTargets(shell)
        const guest = shell.hasAttribute('data-portal-guest-frame')
        const pendingSelector = guest
          ? '[data-slot="skeleton"]'
          : '[data-slot="skeleton"],[aria-busy="true"]'
        if (
          !targets.length ||
          targets.some(
            (element) =>
              element.matches(pendingSelector) ||
              element.querySelector(pendingSelector),
          )
        )
          return
        for (const element of targets) {
          const finish = (event: AnimationEvent) => {
            if (
              event.target !== element ||
              event.animationName !== 'portal-route-enter'
            )
              return
            element.classList.remove(motionClass)
            element.removeEventListener('animationend', finish)
            active.delete(element)
          }
          active.set(element, finish)
          element.addEventListener('animationend', finish)
          element.classList.add(motionClass)
        }
      },
    )
    return () => {
      unsubscribeStart()
      unsubscribeRendered()
      cancel()
    }
  }, [])
  return null
}
