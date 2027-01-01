import { PushContext } from './portal-push-context'
import { PreferenceCardHeader } from './preference-card-header'
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { portalWorkerEnabled } from '@/lib/portal-pwa'
import { ApiHttpError } from '@/services/api/client'
import { notifyPortal } from '@/components/shared/notify-portal'
import { Switch } from '@/components/ui/switch'
import { NotificationDeliveryPreferences } from './notification-delivery-preferences'
import { Bell, Monitor } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { cn } from 'cn'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useAuthLanguage } from '@/features/auth'
import {
  getWebPushStatus,
  registerWebPush,
  unregisterWebPush,
  testWebPush,
  getWebPushTestResult,
} from '../api/account-web-push'
import {
  canRenewWebPush,
  matchesPushApplicationKey,
  nextPushRenewalAttempt,
  type PushRenewalAttempt,
} from '../api/web-push-renewal'

function applicationKey(key: string): Uint8Array<ArrayBuffer> {
  const value =
    key.replace(/-/g, '+').replace(/_/g, '/') +
    '='.repeat((4 - (key.length % 4)) % 4)
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0))
}
function usePortalPushController(accountId: string, accessRevision?: number) {
  const { t } = useAuthLanguage()
  const client = useQueryClient()
  const query = useQuery({
    queryKey: ['account', accountId, 'web-push', accessRevision],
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
  const [restoring, setRestoring] = useState(false)
  const [renewalWake, setRenewalWake] = useState(0)
  const renewalAttempt = useRef<PushRenewalAttempt | null>(null)
  const renewalController = useRef<AbortController | null>(null)
  const renewalTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  )
  const renewalKey = `${accountId}:${accessRevision ?? ''}`
  const currentRenewalKey = useRef(renewalKey)
  useLayoutEffect(() => {
    currentRenewalKey.current = renewalKey
  }, [renewalKey])
  useEffect(
    () => () => {
      renewalController.current?.abort()
      clearTimeout(renewalTimer.current)
    },
    [renewalKey],
  )
  useEffect(() => {
    mounted.current = true
    let active = true
    if (
      !accountId ||
      !portalWorkerEnabled ||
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
      setRenewalWake((value) => value + 1)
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
    window.addEventListener('online', sync)
    document.addEventListener('visibilitychange', sync)
    return () => {
      active = false
      mounted.current = false
      testPoll.current?.abort()
      testPoll.current = null
      toast.dismiss('account.web-push.test.' + accountId)
      working.current = false
      window.removeEventListener('focus', sync)
      window.removeEventListener('online', sync)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [accountId])
  const status =
    query.data?.account_id === accountId &&
    query.data.access_revision === accessRevision &&
    !query.isError
      ? query.data
      : undefined
  const refetch = query.refetch
  const active =
    status?.subscribed === true && localExists && permission === 'granted'
  // Access-only revisions may revalidate prior consent, never create or renew a native browser subscription.
  useEffect(() => {
    const manager = registration.current?.pushManager
    if (
      !manager ||
      !supported ||
      working.current ||
      query.isFetching ||
      document.visibilityState !== 'visible' ||
      !navigator.onLine ||
      typeof accessRevision !== 'number' ||
      !canRenewWebPush(
        status,
        accountId,
        accessRevision,
        permission,
        localExists,
      )
    )
      return
    const attempt = nextPushRenewalAttempt(
      renewalAttempt.current,
      renewalKey,
      Date.now(),
    )
    if (!attempt) return
    renewalAttempt.current = attempt
    const controller = new AbortController()
    renewalController.current = controller
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(12000),
    ])
    const current = () =>
      mounted.current &&
      currentRenewalKey.current === renewalKey &&
      !signal.aborted
    working.current = true
    setBusy(true)
    setRestoring(true)
    async function recover() {
      const fresh = await getWebPushStatus(signal)
      if (
        !current() ||
        !navigator.onLine ||
        document.visibilityState !== 'visible'
      )
        return true
      if (
        !canRenewWebPush(
          fresh,
          accountId,
          accessRevision,
          Notification.permission,
          true,
        )
      )
        return
      const subscription = await manager!.getSubscription()
      if (
        !current() ||
        !navigator.onLine ||
        document.visibilityState !== 'visible'
      )
        return true
      if (
        Notification.permission !== 'granted' ||
        !subscription ||
        !matchesPushApplicationKey(
          subscription.options.applicationServerKey,
          applicationKey(fresh.public_key),
        )
      )
        return
      await registerWebPush(accountId, subscription, {
        renewAccessRevision: accessRevision!,
        signal,
      })
    }
    void (async () => {
      let retry = false
      try {
        // Across tabs, only the lock owner attempts renewal; the server also makes exact duplicates no-ops.
        if (navigator.locks) {
          await navigator.locks.request(
            `portal:web-push:${accountId}`,
            { ifAvailable: true },
            async (lock) => {
              retry = lock ? (await recover()) === true : true
            },
          )
        } else retry = (await recover()) === true
      } catch (error) {
        if (
          error instanceof ApiHttpError &&
          error.status === 429 &&
          error.retryAfterSeconds
        )
          attempt.nextAt = Math.max(
            attempt.nextAt,
            Date.now() + Math.min(120000, error.retryAfterSeconds * 1000),
          )
        retry =
          !(error instanceof ApiHttpError) ||
          error.status === 429 ||
          error.status >= 500
      } finally {
        if (renewalController.current === controller) {
          renewalController.current = null
          working.current = false
          if (mounted.current) {
            setBusy(false)
            setRestoring(false)
          }
          if (
            currentRenewalKey.current === renewalKey &&
            mounted.current &&
            !controller.signal.aborted
          ) {
            attempt.terminal = !retry
            if (retry && attempt.count < 2) {
              renewalTimer.current = setTimeout(
                () => setRenewalWake((value) => value + 1),
                Math.max(0, attempt.nextAt - Date.now()),
              )
            }
            void refetch()
          }
        }
      }
    })()
  }, [
    accountId,
    accessRevision,
    renewalKey,
    supported,
    permission,
    localExists,
    status,
    query.isFetching,
    refetch,
    busy,
    renewalWake,
  ])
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
    renewalAttempt.current = {
      key: renewalKey,
      count: 2,
      nextAt: 0,
      terminal: true,
    }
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
    renewalAttempt.current = {
      key: renewalKey,
      count: 2,
      nextAt: 0,
      terminal: true,
    }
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
      title: t('Sending test notification…', 'Mengirim notifikasi uji coba…'),
      variant: 'loading',
    })
    try {
      const receipt = await testWebPush(accountId)
      receiptId = receipt.id
      if (!current()) return
      void client.invalidateQueries({
        queryKey: ['account', accountId, 'notifications'],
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
          title: t(
            'Test accepted by push service',
            'Uji coba diterima layanan notifikasi',
          ),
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
    restoring,
    sendTest,
    menuEligible:
      supported &&
      status?.available === true &&
      status.subscribed === false &&
      !restoring &&
      permission !== 'denied',
    active,
    enrolled: status?.subscribed === true || status?.renewable === true,
    busy,
    message,
    failed: query.isError,
    canDisable: status?.subscribed === true || status?.renewable === true,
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

export function PortalPushProvider({
  accountId,
  accessRevision,
  children,
}: {
  accountId: string
  accessRevision?: number
  children: ReactNode
}) {
  const controller = usePortalPushController(accountId, accessRevision)
  return (
    <PushContext.Provider value={accountId ? controller : null}>
      {children}
    </PushContext.Provider>
  )
}

export function PortalPushPreferences() {
  const { t } = useAuthLanguage()
  const push = useContext(PushContext)
  const showDevice = push?.available === true
  const deviceActive = showDevice && push.active
  const deviceStatus = push?.restoring
    ? t('Reconnecting', 'Menghubungkan kembali')
    : push?.blocked
      ? t('Blocked', 'Diblokir')
      : deviceActive
        ? t('Enabled', 'Aktif')
        : push?.enrolled
          ? t('Reconnect needed', 'Perlu dihubungkan kembali')
          : t('Off', 'Nonaktif')
  return (
    <Card className="account-form-panel min-w-0">
      <PreferenceCardHeader kind="notifications" />
      <CardContent className="flex min-w-0 flex-col gap-4">
        {showDevice && push && (
          <section
            aria-labelledby="push-device-label"
            className="min-w-0 border-b pb-4"
          >
            <div
              className={cn(
                'grid min-w-0 items-center gap-3',
                deviceActive && 'md:grid-cols-[minmax(0,1fr)_auto] md:gap-5',
              )}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
                  <Monitor className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 id="push-device-label" className="text-sm font-semibold">
                    {t('Browser notifications', 'Notifikasi browser')}
                  </h3>
                  <p
                    id="push-device-description"
                    className="mt-0.5 text-xs leading-relaxed text-muted-foreground"
                  >
                    {push.blocked
                      ? t(
                          'Allow notifications in browser settings to receive alerts.',
                          'Izinkan notifikasi di pengaturan browser untuk menerima peringatan.',
                        )
                      : deviceActive
                        ? t(
                            'Receive eligible alerts even when this tab is closed.',
                            'Terima peringatan yang tersedia meski tab ini ditutup.',
                          )
                        : push.enrolled
                          ? t(
                              'Your saved enrollment is not delivering alerts yet.',
                              'Pendaftaran perangkat ini belum mengirim notifikasi.',
                            )
                          : t(
                              'Enable this device to receive browser alerts.',
                              'Aktifkan perangkat ini untuk menerima notifikasi browser.',
                            )}
                  </p>
                  <Badge
                    variant="secondary"
                    className={cn(
                      'mt-1.5 gap-1.5 rounded-full sm:hidden',
                      deviceActive &&
                        'bg-[var(--portal-status-success-surface)] text-[var(--portal-status-success)]',
                      push.blocked &&
                        'bg-[var(--portal-status-warning-surface)] text-[var(--portal-status-warning)]',
                    )}
                  >
                    <span
                      className="size-1.5 rounded-full bg-current"
                      aria-hidden="true"
                    />
                    {deviceStatus}
                  </Badge>
                </div>
                <Badge
                  variant="secondary"
                  className={cn(
                    'hidden gap-1.5 rounded-full sm:inline-flex',
                    deviceActive &&
                      'bg-[var(--portal-status-success-surface)] text-[var(--portal-status-success)]',
                    push.blocked &&
                      'bg-[var(--portal-status-warning-surface)] text-[var(--portal-status-warning)]',
                  )}
                >
                  <span
                    className="size-1.5 rounded-full bg-current"
                    aria-hidden="true"
                  />
                  {deviceStatus}
                </Badge>
                {!push.blocked && (
                  <div className="flex min-h-11 shrink-0 items-center pl-1">
                    <Switch
                      aria-labelledby="push-device-label"
                      aria-describedby="push-device-description"
                      className="after:-inset-y-3.5"
                      checked={push.enrolled}
                      disabled={
                        push.busy || (!push.canEnable && !push.canDisable)
                      }
                      onCheckedChange={(next) =>
                        void (next ? push.enable() : push.disable())
                      }
                    />
                  </div>
                )}
              </div>
              {push.enrolled &&
                !deviceActive &&
                !push.restoring &&
                !push.blocked && (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 w-full md:w-auto"
                    disabled={push.busy || !push.canEnable}
                    onClick={() => void push.enable()}
                  >
                    {t('Reconnect', 'Hubungkan kembali')}
                  </Button>
                )}
              {deviceActive && (
                <Button
                  variant="outline"
                  type="button"
                  className="min-h-11 w-full md:min-h-0 md:w-auto md:justify-self-end"
                  disabled={push.busy}
                  aria-busy={push.testing}
                  onClick={() => void push.sendTest()}
                >
                  <Bell data-icon="inline-start" aria-hidden="true" />
                  {t('Send test notification', 'Kirim notifikasi uji coba')}
                </Button>
              )}
            </div>
            {push.message && !push.blocked && (
              <p role="alert" className="mt-2 text-xs text-destructive">
                {push.message}
              </p>
            )}
          </section>
        )}
        <NotificationDeliveryPreferences
          devicePushActive={deviceActive}
          devicePushAvailable={showDevice}
        />
      </CardContent>
    </Card>
  )
}
