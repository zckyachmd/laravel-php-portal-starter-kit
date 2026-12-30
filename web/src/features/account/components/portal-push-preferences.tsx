import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useQuery } from '@tanstack/react-query'
import { Bell } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { useAuthLanguage } from '@/features/auth'
import {
  getWebPushStatus,
  registerWebPush,
  unregisterWebPush,
} from '../api/account-web-push'

function applicationKey(key: string): Uint8Array<ArrayBuffer> {
  const value =
    key.replace(/-/g, '+').replace(/_/g, '/') +
    '='.repeat((4 - (key.length % 4)) % 4)
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0))
}
function usePortalPushController(accountId: string) {
  const { t } = useAuthLanguage()
  const query = useQuery({
    queryKey: ['account', accountId, 'web-push'],
    queryFn: ({ signal }) => getWebPushStatus(signal),
    enabled: !!accountId,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  })
  const registration = useRef<ServiceWorkerRegistration | null>(null)
  const local = useRef<PushSubscription | null>(null)
  const mounted = useRef(false)
  const [supported, setSupported] = useState(false)
  const [permission, setPermission] =
    useState<NotificationPermission>('default')
  const [localExists, setLocalExists] = useState(false)
  const [busy, setBusy] = useState(false)
  const working = useRef(false)
  const [message, setMessage] = useState('')
  useEffect(() => {
    mounted.current = true
    let active = true
    if (
      !accountId ||
      !import.meta.env.PROD ||
      !window.isSecureContext ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window) ||
      !('Notification' in window) ||
      ((navigator as Navigator & { standalone?: boolean }).standalone ===
        false &&
        !window.matchMedia('(display-mode: standalone)').matches)
    )
      return () => {
        active = false
        mounted.current = false
      }
    const sync = () => {
      if (!active) return
      setPermission(Notification.permission)
      const manager = registration.current?.pushManager
      if (manager) {
        void manager
          .getSubscription()
          .then((subscription) => {
            if (!active || working.current) return
            local.current = subscription
            setLocalExists(subscription !== null)
          })
          .catch(() => {
            if (!active || working.current) return
            local.current = null
            setLocalExists(false)
          })
      }
    }
    sync()
    void navigator.serviceWorker.ready
      .then(async (reg) => {
        if (
          !active ||
          reg.scope !==
            new URL(import.meta.env.BASE_URL, window.location.origin).href
        )
          return
        registration.current = reg
        local.current = await reg.pushManager.getSubscription()
        if (!active) return
        setLocalExists(local.current !== null)
        setSupported(true)
      })
      .catch(() => {})
    window.addEventListener('focus', sync)
    return () => {
      active = false
      mounted.current = false
      window.removeEventListener('focus', sync)
    }
  }, [accountId])
  const status =
    query.data?.account_id === accountId && !query.isError
      ? query.data
      : undefined
  const active =
    status?.subscribed === true && localExists && permission === 'granted'
  async function enable() {
    const manager = registration.current?.pushManager
    if (
      !manager ||
      !status?.available ||
      !status.public_key ||
      working.current ||
      !navigator.onLine
    )
      return
    working.current = true
    setBusy(true)
    setMessage('')
    let subscription: PushSubscription | null = null
    try {
      // An old browser endpoint may belong to a signed-out session/account.
      // Never silently rebind it. A fresh native subscription requires this click.
      if (local.current) await local.current.unsubscribe()
      subscription = await manager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationKey(status.public_key),
      })
      if (!mounted.current) {
        await subscription.unsubscribe()
        return
      }
      await registerWebPush(accountId, subscription)
      local.current = subscription
      if (mounted.current) {
        setLocalExists(true)
        setPermission(Notification.permission)
        await query.refetch()
      }
    } catch {
      if (subscription) await subscription.unsubscribe().catch(() => false)
      local.current = null
      if (mounted.current) {
        setLocalExists(false)
        setPermission(Notification.permission)
        setMessage(
          t(
            'Could not enable browser notifications. Try again or check browser permissions.',
            'Notifikasi browser gagal diaktifkan. Coba lagi atau periksa izin browser.',
          ),
        )
      }
    } finally {
      working.current = false
      if (mounted.current) setBusy(false)
    }
  }
  async function disable() {
    if (working.current || !navigator.onLine) return
    working.current = true
    setBusy(true)
    setMessage('')
    try {
      // Revoke the exact server session registration first; browser cleanup is best effort.
      await unregisterWebPush(accountId)
      await local.current?.unsubscribe().catch(() => false)
      local.current = null
      if (mounted.current) {
        setLocalExists(false)
        await query.refetch()
      }
    } catch {
      if (mounted.current)
        setMessage(
          t(
            'Could not disable browser notifications. Try again.',
            'Notifikasi browser gagal dinonaktifkan. Coba lagi.',
          ),
        )
    } finally {
      working.current = false
      if (mounted.current) setBusy(false)
    }
  }
  const description = query.isPending
    ? t('Checking availability…', 'Memeriksa ketersediaan…')
    : query.isError || !status
      ? t('Unable to check availability', 'Ketersediaan tidak dapat diperiksa')
      : !status.available
        ? t(
            'Not configured on this server',
            'Belum dikonfigurasi di server ini',
          )
        : permission === 'denied'
          ? t('Blocked by browser permission', 'Diblokir oleh izin browser')
          : active
            ? t('Enabled for this session', 'Aktif untuk sesi ini')
            : !supported
              ? t(
                  'Use a supported installed app or secure browser',
                  'Gunakan app terpasang yang didukung atau browser aman',
                )
              : t('Not enabled', 'Belum aktif')
  return {
    description,
    menuEligible:
      supported &&
      status?.available === true &&
      status.subscribed === false &&
      permission !== 'denied',
    active,
    busy,
    message,
    failed: query.isError,
    canDisable: status?.subscribed === true,
    canEnable:
      supported &&
      status?.available === true &&
      permission !== 'denied' &&
      !active,
    enable,
    disable,
    retry: () => void query.refetch(),
  }
}

const PushContext = createContext<ReturnType<
  typeof usePortalPushController
> | null>(null)

export function PortalPushProvider({
  accountId,
  children,
}: {
  accountId: string
  children: ReactNode
}) {
  const controller = usePortalPushController(accountId)
  return (
    <PushContext.Provider value={accountId ? controller : null}>
      {children}
    </PushContext.Provider>
  )
}

function PushControls({ compact = false }: { compact?: boolean }) {
  const push = useContext(PushContext)
  const { t } = useAuthLanguage()
  if (!push) return null
  return (
    <div className={compact ? 'shrink-0 border-b px-4 py-2' : 'space-y-3'}>
      <div
        className={
          compact
            ? 'flex items-center justify-between gap-3'
            : 'flex flex-wrap items-center justify-between gap-3'
        }
      >
        <div className="min-w-0 space-y-0.5">
          {compact && (
            <p className="text-sm font-medium">
              {t('Browser notifications', 'Notifikasi browser')}
            </p>
          )}
          <p
            role="status"
            className={
              compact ? 'text-xs text-muted-foreground' : 'text-sm font-medium'
            }
          >
            {push.description}
          </p>
        </div>
        <div className="flex max-w-full shrink-0 flex-wrap gap-2">
          {push.failed && (
            <Button variant="text" size="sm" type="button" onClick={push.retry}>
              {t('Retry', 'Coba lagi')}
            </Button>
          )}
          {push.canDisable && (
            <Button
              variant="outline"
              size={compact ? 'sm' : 'default'}
              type="button"
              className={compact ? 'max-md:min-h-11' : undefined}
              disabled={push.busy}
              onClick={() => void push.disable()}
            >
              {t('Disable', 'Nonaktifkan')}
            </Button>
          )}
          {push.canEnable && !push.canDisable && (
            <Button
              size={compact ? 'sm' : 'default'}
              type="button"
              className={compact ? 'max-md:min-h-11' : undefined}
              disabled={push.busy}
              onClick={() => void push.enable()}
            >
              {compact
                ? t('Enable', 'Aktifkan')
                : t(
                    'Enable browser notifications',
                    'Aktifkan notifikasi browser',
                  )}
            </Button>
          )}
        </div>
      </div>
      {push.message && (
        <p role="alert" className="mt-1 text-sm text-destructive">
          {push.message}
        </p>
      )}
    </div>
  )
}

export function usePortalPushMenuControl() {
  const push = useContext(PushContext)
  const { t } = useAuthLanguage()
  if (!push?.menuEligible) return null
  return (
    <div className="shrink-0 border-t px-3 sm:px-4 py-1 bg-muted/25">
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2 text-xs font-medium text-muted-foreground">
          <Bell className="size-4 shrink-0" aria-hidden="true" />
          {t('Get alerts on this device', 'Terima notifikasi di perangkat ini')}
        </span>
        <Button
          variant="text"
          size="sm"
          type="button"
          className="shrink-0 max-md:min-h-11 text-sidebar-primary"
          disabled={push.busy}
          onClick={() => void push.enable()}
        >
          {t('Enable', 'Aktifkan')}
        </Button>
      </div>
      {push.message && (
        <p role="alert" className="px-1 pb-1 text-xs text-destructive">
          {t('Could not enable notifications.', 'Notifikasi gagal diaktifkan.')}
        </p>
      )}
    </div>
  )
}

export function PortalPushPreferences() {
  const { t } = useAuthLanguage()
  return (
    <Card className="gap-0 py-0">
      <CardHeader variant="section">
        <CardTitle className="flex items-center gap-2">
          <Bell className="size-4" aria-hidden="true" />
          {t('Browser notifications', 'Notifikasi browser')}
        </CardTitle>
        <CardDescription>
          {t(
            'Optional alerts for this browser. Your in-app inbox remains available.',
            'Peringatan opsional untuk browser ini. Kotak masuk aplikasi tetap tersedia.',
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 py-4">
        <p className="text-sm text-muted-foreground">
          {t(
            'Only a generic alert is shown, not account details. The registration ends with this session or after 30 days. Enable again after signing in if needed.',
            'Hanya peringatan umum ditampilkan, bukan detail akun. Pendaftaran berakhir bersama sesi ini atau setelah 30 hari. Aktifkan lagi setelah masuk jika perlu.',
          )}
        </p>
        <PushControls />
      </CardContent>
    </Card>
  )
}
