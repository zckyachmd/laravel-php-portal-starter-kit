import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiHttpError } from '@/services/api/client'
import { notifyPortal } from '@/components/shared/notify-portal'
import { Switch } from '@/components/ui/switch'
import { NotificationDeliveryPreferences } from './notification-delivery-preferences'
import { Bell } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { useAuthLanguage, WorkingButton } from '@/features/auth'
import {
  getWebPushStatus,
  registerWebPush,
  unregisterWebPush,
  testWebPush,
  getWebPushTestResult,
} from '../api/account-web-push'

function applicationKey(key: string): Uint8Array<ArrayBuffer> {
  const value =
    key.replace(/-/g, '+').replace(/_/g, '/') +
    '='.repeat((4 - (key.length % 4)) % 4)
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0))
}
function usePortalPushController(accountId: string) {
  const { t } = useAuthLanguage()
  const client = useQueryClient()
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
  const [testing, setTesting] = useState(false)
  const working = useRef(false)
  const testPoll = useRef<AbortController | null>(null)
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
        testPoll.current?.abort()
        testPoll.current = null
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
      testPoll.current?.abort()
      testPoll.current = null
      toast.dismiss('account.web-push.test.' + accountId)
      working.current = false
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
  async function sendTest() {
    if (
      !active ||
      !status?.available ||
      !supported ||
      working.current ||
      !navigator.onLine
    )
      return
    working.current = true
    setBusy(true)
    setTesting(true)
    const operationId = 'account.web-push.test.' + accountId
    const controller = new AbortController()
    testPoll.current = controller
    const current = () => mounted.current && testPoll.current === controller
    let receiptId: string | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    notifyPortal({
      operationId,
      title: t('Requesting Web Push test…', 'Meminta uji Web Push…'),
      variant: 'loading',
    })
    try {
      const receipt = await testWebPush(accountId)
      receiptId = receipt.id
      if (!current()) return
      void client.invalidateQueries({
        queryKey: ['account', accountId, 'notifications'],
      })
      notifyPortal({
        operationId,
        title: t('Web Push test queued', 'Uji Web Push mengantre'),
        variant: 'loading',
        description: t(
          'Waiting for the push service.',
          'Menunggu layanan push.',
        ),
      })
      timer = setTimeout(() => controller.abort(), 25000)
      let result = await getWebPushTestResult(receipt.id, controller.signal)
      while (
        result.status === 'queued' &&
        !controller.signal.aborted &&
        current()
      ) {
        await new Promise((resolve) => setTimeout(resolve, 1500))
        if (controller.signal.aborted || !current()) break
        result = await getWebPushTestResult(receipt.id, controller.signal)
      }
      if (!current()) return
      if (result.status === 'provider_accepted') {
        notifyPortal({
          operationId,
          variant: 'info',
          title: t('Accepted by push service', 'Diterima layanan push'),
          description: t(
            'Check device notifications. Display on this device is not confirmed.',
            'Periksa notifikasi perangkat. Tampilan pada perangkat belum terkonfirmasi.',
          ),
        })
      } else if (result.status === 'expired') {
        notifyPortal({
          operationId,
          variant: 'warning',
          title: t(
            'Browser subscription expired',
            'Langganan browser kedaluwarsa',
          ),
          description: t(
            'Enable browser push again, then try another test.',
            'Aktifkan kembali push browser, lalu coba uji lagi.',
          ),
        })
        void query.refetch()
      } else if (result.status === 'unavailable') {
        const messages = {
          dns_unavailable: t(
            'No verified public address for the push service. Check server DNS.',
            'Alamat publik layanan push tidak terverifikasi. Periksa DNS server.',
          ),
          network_unavailable: t(
            'No response from the push service. Check server network and TLS.',
            'Layanan push tidak merespons. Periksa jaringan dan TLS server.',
          ),
          provider_bad_request: t(
            'Push service rejected the request format. Check the server Web Push configuration.',
            'Layanan push menolak format permintaan. Periksa konfigurasi Web Push server.',
          ),
          provider_auth_error: t(
            'Push service rejected authentication. Check VAPID keys and renew this browser subscription.',
            'Layanan push menolak autentikasi. Periksa kunci VAPID dan perbarui langganan browser.',
          ),
          provider_rate_limited: t(
            'Push service rate limit reached. Try again later.',
            'Batas layanan push tercapai. Coba lagi nanti.',
          ),
          provider_client_error: t(
            'Push service rejected the request (4xx). Check push configuration.',
            'Layanan push menolak permintaan (4xx). Periksa konfigurasi push.',
          ),
          provider_server_error: t(
            'Push service reported an error (5xx). Try again later.',
            'Layanan push melaporkan kesalahan (5xx). Coba lagi nanti.',
          ),
          provider_other_response: t(
            'Unexpected push service response. Check server push configuration.',
            'Respons layanan push tidak sesuai. Periksa konfigurasi push server.',
          ),
          configuration_unavailable: t(
            'Server Web Push configuration could not be initialized.',
            'Konfigurasi Web Push server gagal diinisialisasi.',
          ),
          preparation_unavailable: t(
            'The server could not prepare the encrypted test. Check VAPID and browser subscription.',
            'Server gagal menyiapkan uji terenkripsi. Periksa VAPID dan langganan browser.',
          ),
          registration_unavailable: t(
            'Enable browser push again before another test.',
            'Aktifkan kembali push browser sebelum menguji lagi.',
          ),
          unavailable: t(
            'Check browser and server push configuration.',
            'Periksa konfigurasi push browser dan server.',
          ),
        }
        const detail = messages[result.reason ?? 'unavailable']
        notifyPortal({
          operationId,
          variant: 'error',
          title: t(
            'Web Push could not be sent',
            'Web Push tidak dapat dikirim',
          ),
          description: detail,
        })
        void query.refetch()
      } else {
        notifyPortal({
          operationId,
          variant: 'info',
          title: t(
            'Web Push test still queued',
            'Uji Web Push masih mengantre',
          ),
          description: t(
            'Check device notifications later. Delivery is not confirmed.',
            'Periksa notifikasi perangkat nanti. Pengiriman belum terkonfirmasi.',
          ),
        })
      }
    } catch (error) {
      if (!current()) return
      if (receiptId) {
        notifyPortal({
          operationId,
          variant: 'info',
          title: controller.signal.aborted
            ? t('Test status not confirmed', 'Status uji belum terkonfirmasi')
            : t('Test status unavailable', 'Status uji tidak tersedia'),
          description: t(
            'Check device notifications. Delivery is not confirmed.',
            'Periksa notifikasi perangkat. Pengiriman belum terkonfirmasi.',
          ),
        })
      } else {
        notifyPortal({
          operationId,
          variant: 'error',
          title: t(
            'Could not request test notification',
            'Notifikasi uji coba gagal diminta',
          ),
          description:
            error instanceof ApiHttpError && error.status === 429
              ? t(
                  'Wait a minute before trying again.',
                  'Tunggu satu menit sebelum mencoba lagi.',
                )
              : t(
                  'Check whether browser notifications are enabled.',
                  'Periksa apakah notifikasi browser aktif.',
                ),
        })
      }
      void query.refetch()
    } finally {
      if (timer) clearTimeout(timer)
      if (current()) {
        testPoll.current = null
        working.current = false
        setBusy(false)
        setTesting(false)
      }
    }
  }
  return {
    available: supported && status?.available === true,
    blocked: permission === 'denied',
    testing,
    sendTest,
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
  const push = useContext(PushContext)
  const showDevice = push?.available === true
  return (
    <Card className="account-form-panel min-w-0">
      <CardHeader variant="section">
        <CardTitle>{t('Notifications', 'Notifikasi')}</CardTitle>
        <CardDescription>
          {t(
            'Manage notification delivery and alerts on this device.',
            'Kelola pengiriman notifikasi dan peringatan pada perangkat ini.',
          )}
        </CardDescription>
      </CardHeader>
      <CardContent
        className={
          showDevice
            ? 'grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-6'
            : 'min-w-0'
        }
      >
        {showDevice && push && (
          <section
            aria-labelledby="push-device-heading"
            className="min-w-0 space-y-3 border-b pb-5 lg:border-b-0 lg:border-r lg:pb-0 lg:pr-6"
          >
            <h3
              id="push-device-heading"
              className="text-xs font-medium uppercase tracking-wide text-muted-foreground"
            >
              {t('This device', 'Perangkat ini')}
            </h3>
            <div className="flex min-w-0 items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <p id="push-device-label" className="text-sm font-semibold">
                  {t('Push notifications', 'Notifikasi push')}
                </p>
                <p
                  id="push-device-description"
                  className="text-sm text-muted-foreground"
                >
                  {t(
                    'Receive account and export alerts on this device.',
                    'Terima peringatan akun dan ekspor pada perangkat ini.',
                  )}
                </p>
              </div>
              <div className="flex min-h-11 items-center px-2">
                <Switch
                  aria-labelledby="push-device-label"
                  aria-describedby="push-device-description"
                  checked={push.active}
                  disabled={
                    push.busy ||
                    push.blocked ||
                    (!push.canEnable && !push.canDisable)
                  }
                  onCheckedChange={(next) =>
                    void (next ? push.enable() : push.disable())
                  }
                />
              </div>
            </div>
            {push.blocked ? (
              <p role="status" className="text-xs text-muted-foreground">
                {t(
                  'Allow notifications in browser settings.',
                  'Izinkan notifikasi di pengaturan browser.',
                )}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                {t('Applies immediately.', 'Langsung berlaku.')}
              </p>
            )}
            {push.message && !push.blocked && (
              <p role="alert" className="text-xs text-destructive">
                {push.message}
              </p>
            )}
            {push.active && (
              <div className="border-t pt-3">
                <WorkingButton
                  variant="outline"
                  type="button"
                  className="w-full"
                  busy={push.testing}
                  busyLabel={t('Requesting…', 'Meminta…')}
                  disabled={push.busy}
                  onClick={() => void push.sendTest()}
                >
                  {t('Send test Web Push', 'Kirim Web Push uji coba')}
                </WorkingButton>
              </div>
            )}
          </section>
        )}
        <NotificationDeliveryPreferences />
      </CardContent>
    </Card>
  )
}
