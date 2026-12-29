import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useAuthLanguage } from '@/features/auth'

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
  useEffect(() => {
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
      const scrollInset = localScroll
        ? parseFloat(getComputedStyle(main).paddingTop) || 0
        : 0
      const top = localScroll
        ? -scrollInset
        : (header?.getBoundingClientRect().height ?? 60)
      const offset = top + scrollInset + nav.getBoundingClientRect().height + 16
      scope.style.setProperty('--security-sticky-top', top + 'px')
      scope.style.setProperty('--security-section-offset', offset + 'px')
      const boundary = Math.max(
        nav.getBoundingClientRect().bottom + 16,
        (localScroll ? main.getBoundingClientRect().top : 0) + offset + 2,
      )
      const visibleSections = sections.map((id) => ({
        id,
        node: document.getElementById(id),
      }))
      let next: Section = 'security-mfa'
      for (const { id, node } of visibleSections) {
        if (node && node.getBoundingClientRect().top <= boundary) next = id
      }
      const bottom = localScroll
        ? main.scrollHeight - main.clientHeight - main.scrollTop
        : document.documentElement.scrollHeight -
          window.innerHeight -
          window.scrollY
      if (bottom <= 2 && visibleSections.at(-1)?.node) {
        const intended =
          intent.current && document.getElementById(intent.current)
        const rect = intended?.getBoundingClientRect()
        next =
          intent.current &&
          rect &&
          rect.top >= boundary - 20 &&
          rect.top < window.innerHeight
            ? intent.current
            : 'security-passkeys'
      }
      setActive((previous) => (previous === next ? previous : next))
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    const clearIntent = () => {
      intent.current = null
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
    const observer = new ResizeObserver(schedule)
    observer.observe(nav)
    observer.observe(scope)
    if (header) observer.observe(header)
    main.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    schedule()
    return () => {
      observer.disconnect()
      window.removeEventListener('wheel', clearIntent)
      window.removeEventListener('touchstart', clearIntent)
      window.removeEventListener('keydown', clearKey)
      if (frame) cancelAnimationFrame(frame)
      main.removeEventListener('scroll', schedule)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      scope.style.removeProperty('--security-sticky-top')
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
      className="sticky top-[var(--security-sticky-top,60px)] z-10 flex min-w-0 items-center gap-3 rounded-lg border bg-card p-1.5 shadow-sm"
    >
      <h2 className="hidden shrink-0 pl-2 text-sm font-semibold sm:block">
        {t('Security policy', 'Kebijakan keamanan')}
      </h2>
      <div
        ref={strip}
        className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto p-1 [scrollbar-width:thin] sm:justify-end"
      >
        {sections.map((id) => (
          <Button
            key={id}
            type="button"
            variant={active === id ? 'secondary' : 'ghost'}
            aria-current={active === id ? 'location' : undefined}
            aria-controls={id}
            size="sm"
            className="min-h-11 min-w-0 shrink-0 px-2 text-xs sm:min-h-9 sm:px-3 sm:text-sm"
            onClick={() => jump(id)}
          >
            {labels[id]}
          </Button>
        ))}
      </div>
    </nav>
  )
}
