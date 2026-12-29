import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { PortalErrorPanel } from '@/components/shared/portal-error-panel'
import { Layers } from 'lucide-react'
import { AuthLayout } from '@/features/auth/components/auth-layout'
import { useAuthLanguage } from '@/features/auth/components/auth-language-context'

/** The blocker owns no private content. Existing editors stay mounted behind it. */
export function ConnectionUnavailable({
  offline,
  checking,
  retry,
  retained = false,
}: {
  offline: boolean
  checking: boolean
  retry: () => void
  retained?: boolean
}) {
  const { t } = useAuthLanguage()
  const [year] = useState(() => new Date().getFullYear())
  const primary = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (!retained) return
    document.documentElement.dataset.portalConnectionBlocked = 'true'
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    // Radix/Vaul portals are siblings of the React root. The document guard
    // suppresses their interaction as well as their painting during the interruption.
    const root = document.getElementById('root')
    const previousRootHidden = root?.getAttribute('aria-hidden')
    const changed = new Map<HTMLElement, boolean>()
    const hide = () => {
      for (const child of Array.from(document.body.children)) {
        if (
          !(child instanceof HTMLElement) ||
          child === root ||
          changed.has(child)
        )
          continue
        changed.set(child, child.inert)
        child.inert = true
      }
    }
    hide()
    root?.removeAttribute('aria-hidden')
    const rootObserver = new MutationObserver(() => {
      if (root?.getAttribute('aria-hidden') === 'true')
        root.removeAttribute('aria-hidden')
    })
    if (root)
      rootObserver.observe(root, {
        attributes: true,
        attributeFilter: ['aria-hidden'],
      })
    const observer = new MutationObserver(hide)
    observer.observe(document.body, { childList: true })
    // A suspended Radix focus trap must not take focus back into a hidden portal.
    const focus = (event: FocusEvent) => {
      if (event.target instanceof Node && root?.contains(event.target))
        event.stopImmediatePropagation()
    }
    document.addEventListener('focusin', focus, true)
    primary.current?.focus({ preventScroll: true })
    return () => {
      observer.disconnect()
      rootObserver.disconnect()
      if (
        previousRootHidden === 'true' &&
        Array.from(changed.keys()).some(
          (child) =>
            child.isConnected &&
            child.querySelector('[role=dialog], [role=alertdialog]'),
        )
      )
        root?.setAttribute('aria-hidden', 'true')
      document.removeEventListener('focusin', focus, true)
      for (const [child, inert] of changed) child.inert = inert
      delete document.documentElement.dataset.portalConnectionBlocked
      if (previous?.isConnected)
        requestAnimationFrame(() => previous.focus({ preventScroll: true }))
    }
  }, [retained])
  useEffect(() => {
    if (!checking) primary.current?.focus({ preventScroll: true })
  }, [checking])
  const panel = (
    <main className="flex min-h-[420px] flex-1 items-center justify-center px-4">
      <PortalErrorPanel
        code={offline || retained ? 'offline' : 500}
        codeLabel={
          checking
            ? t('Checking connection', 'Memeriksa koneksi')
            : retained
              ? t('Page paused', 'Halaman dijeda')
              : offline
                ? t('Offline', 'Offline')
                : t('Service unavailable', 'Layanan tidak tersedia')
        }
        standalone={!retained}
        checking={checking}
        title={
          checking
            ? t('Checking your connection', 'Memeriksa koneksi Anda')
            : retained
              ? t('Can’t open this page yet', 'Halaman belum dapat dibuka')
              : offline
                ? t('You’re offline', 'Anda sedang offline')
                : t(
                    'We couldn’t reach the service',
                    'Kami tidak dapat menjangkau layanan',
                  )
        }
        description={
          retained
            ? t(
                'This page is temporarily hidden to protect your information. Any open draft stays in this tab. Reconnect and check access before continuing.',
                'Halaman disembunyikan sementara untuk melindungi informasi Anda. Draf terbuka tetap berada di tab ini. Sambungkan kembali dan periksa akses sebelum melanjutkan.',
              )
            : t(
                'Check your connection, then try again. Portal needs a connection to confirm your access.',
                'Periksa koneksi, lalu coba lagi. Portal memerlukan koneksi untuk memastikan akses Anda.',
              )
        }
        actions={
          <Button ref={primary} disabled={checking} onClick={retry}>
            {checking
              ? t('Checking…', 'Memeriksa…')
              : retained
                ? t('Check connection', 'Periksa koneksi')
                : t('Try again', 'Coba lagi')}
          </Button>
        }
      />
    </main>
  )
  if (retained)
    return (
      <div className="portal-shell" data-portal-connection-pause>
        <aside className="portal-sidebar">
          <div className="portal-sidebar-inner">
            <div className="portal-brand">
              <span className="portal-brand-mark">
                <Layers className="size-5" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <strong className="block text-sm">Portal</strong>
                <small className="block text-xs text-muted-foreground">
                  {t('Workspace', 'Ruang kerja')}
                </small>
              </span>
            </div>
          </div>
        </aside>
        <div className="portal-workspace-panel">
          <header className="portal-topbar">
            <span className="flex items-center gap-2 text-sm font-medium">
              {t('Workspace', 'Ruang kerja')}{' '}
              <span aria-hidden="true" className="text-muted-foreground">
                /
              </span>{' '}
              {t('Page unavailable', 'Halaman tidak tersedia')}
            </span>
          </header>
          <div className="portal-main flex flex-1 min-h-0">{panel}</div>
          <footer className="portal-content-footer">
            <span>
              © {year} Portal.{' '}
              {t('All rights reserved.', 'Hak cipta dilindungi.')}
            </span>
            <span role="status" className="inline-flex items-center gap-2">
              <i
                className={
                  checking
                    ? 'size-2 rounded-full bg-muted-foreground'
                    : 'size-2 rounded-full bg-destructive'
                }
                aria-hidden="true"
              />
              {checking
                ? t('Checking', 'Memeriksa')
                : t('Unavailable', 'Tidak tersedia')}
            </span>
          </footer>
        </div>
      </div>
    )
  return (
    <AuthLayout full hideHelp>
      {panel}
    </AuthLayout>
  )
}
