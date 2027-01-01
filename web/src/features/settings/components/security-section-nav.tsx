import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useAuthLanguage } from '@/features/auth'
import './security-section-nav.css'

const sections = [
  'security-mfa',
  'security-password',
  'security-username',
  'security-passkeys',
] as const
type Section = (typeof sections)[number]

export function SecuritySectionNav() {
  const { t } = useAuthLanguage()
  const bar = useRef<HTMLElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  const intent = useRef<Section | null>(null)
  const [active, setActive] = useState<Section>('security-mfa')
  const labels: Record<Section, string> = {
    'security-mfa': t('MFA', 'MFA'),
    'security-password': t('Passwords', 'Kata sandi'),
    'security-username': t('Username', 'Nama pengguna'),
    'security-passkeys': t('Passkeys', 'Passkey'),
  }
  useLayoutEffect(() => {
    const nav = bar.current
    const scope = nav?.closest<HTMLElement>('[data-security-policy]')
    const main = nav?.closest<HTMLElement>('.portal-main')
    const header = nav
      ?.closest('.portal-workspace-panel')
      ?.querySelector<HTMLElement>('.portal-topbar')
    if (!nav || !scope || !main) return
    let frame = 0
    const update = () => {
      frame = 0
      const localScroll =
        getComputedStyle(main).overflowY === 'auto' ||
        getComputedStyle(main).overflowY === 'scroll'
      const gap = window.innerWidth < 1024 ? 8 : 12
      const rootTop = localScroll ? main.getBoundingClientRect().top : 0
      const scrollInset = localScroll
        ? parseFloat(getComputedStyle(main).paddingTop) || 0
        : 0
      const stickyEdge = localScroll
        ? gap
        : (header?.getBoundingClientRect().height ?? 60) + gap
      const top = stickyEdge - scrollInset
      const height = nav.getBoundingClientRect().height
      const offset = stickyEdge + height + 16
      scope.style.setProperty('--security-sticky-top', top + 'px')
      scope.style.setProperty('--security-sticky-gap', gap + 'px')
      scope.style.setProperty('--security-section-offset', offset + 'px')
      const navRect = nav.getBoundingClientRect()
      nav.toggleAttribute('data-stuck', navRect.top <= rootTop + stickyEdge + 1)
      const boundary = Math.max(navRect.bottom + 16, rootTop + offset + 2)
      const visibleSections = sections.map((id) => ({
        id,
        node: document.getElementById(id),
      }))
      let next: Section = 'security-mfa'
      let closest = -Infinity
      for (const { id, node } of visibleSections) {
        const top = node?.getBoundingClientRect().top
        // Parallel stacks can begin at the same height; use DOM order on ties.
        if (top !== undefined && top <= boundary && top > closest + 1) {
          closest = top
          next = id
        }
      }
      const bottom = localScroll
        ? main.scrollHeight - main.clientHeight - main.scrollTop
        : document.documentElement.scrollHeight -
          window.innerHeight -
          window.scrollY
      const scrollTop = localScroll ? main.scrollTop : window.scrollY
      if (scrollTop > 2 && bottom <= 2 && visibleSections.at(-1)?.node)
        next = 'security-passkeys'
      const intended = intent.current && document.getElementById(intent.current)
      const rect = intended?.getBoundingClientRect()
      const visibleBottom = localScroll
        ? main.getBoundingClientRect().bottom
        : window.innerHeight
      if (intent.current && rect) {
        // Near the end, the scrollport may not have enough content below a
        // selected section to align its heading to the rail. Preserve the
        // explicit jump while that section remains visible.
        if (rect.top < visibleBottom && rect.bottom > navRect.bottom)
          next = intent.current
        else intent.current = null
      }
      setActive((previous) => (previous === next ? previous : next))
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    const clearIntent = () => {
      intent.current = null
    }
    const clearOutsidePointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !nav.contains(event.target))
        clearIntent()
    }
    const clearKey = (event: KeyboardEvent) => {
      if (
        ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(
          event.key,
        )
      )
        clearIntent()
    }
    window.addEventListener('wheel', clearIntent, { passive: true })
    window.addEventListener('touchstart', clearIntent, { passive: true })
    window.addEventListener('keydown', clearKey)
    window.addEventListener('pointerdown', clearOutsidePointer, {
      passive: true,
    })
    const observer = new ResizeObserver(schedule)
    observer.observe(nav)
    observer.observe(scope)
    observer.observe(main)
    if (header) observer.observe(header)
    main.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    update()
    return () => {
      observer.disconnect()
      window.removeEventListener('wheel', clearIntent)
      window.removeEventListener('touchstart', clearIntent)
      window.removeEventListener('keydown', clearKey)
      window.removeEventListener('pointerdown', clearOutsidePointer)
      if (frame) cancelAnimationFrame(frame)
      main.removeEventListener('scroll', schedule)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      nav.removeAttribute('data-stuck')
      scope.style.removeProperty('--security-sticky-top')
      scope.style.removeProperty('--security-sticky-gap')
      scope.style.removeProperty('--security-section-offset')
    }
  }, [])
  useEffect(() => {
    const row = strip.current
    const selected = row?.querySelector<HTMLElement>(
      '[aria-current="location"]',
    )
    if (!row || !selected) return
    const area = row.getBoundingClientRect(),
      item = selected.getBoundingClientRect()
    if (item.left < area.left) row.scrollLeft -= area.left - item.left
    else if (item.right > area.right) row.scrollLeft += item.right - area.right
  }, [active])
  function jump(id: Section) {
    const target = document.getElementById(id)
    if (!target) return
    intent.current = id
    setActive(id)
    target.scrollIntoView({ block: 'start', behavior: 'auto' })
    target.focus({ preventScroll: true })
  }
  return (
    <nav
      ref={bar}
      data-security-section-nav
      aria-label={t('Security policy sections', 'Bagian kebijakan keamanan')}
      className="security-section-nav"
    >
      <div className="security-section-nav-surface flex min-w-0 items-center gap-3">
        <h2 className="hidden shrink-0 text-xs font-medium text-muted-foreground sm:block">
          {t('Jump to:', 'Lompat ke:')}
        </h2>
        <div
          ref={strip}
          className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:thin] sm:flex-none"
        >
          {sections.map((id) => (
            <Button
              key={id}
              type="button"
              variant={active === id ? 'secondary' : 'ghost'}
              aria-current={active === id ? 'location' : undefined}
              aria-controls={id}
              size="sm"
              className="min-h-11 min-w-0 flex-auto shrink-0 px-2 text-xs sm:min-h-9 sm:flex-none sm:px-3 sm:text-xs"
              onClick={() => jump(id)}
            >
              {labels[id]}
            </Button>
          ))}
        </div>
      </div>
    </nav>
  )
}
