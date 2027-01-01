import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { useRef, useState } from 'react'
import {
  Download,
  Info,
  Lock,
  Mail,
  Megaphone,
  MessageCircle,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react'
import { cn } from 'cn'
import { Switch } from '@/components/ui/switch'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { optionalDeliveryState } from '../notification-delivery-state'
import {
  getNotificationPreferences,
  updateOptionalNotificationPreference,
} from '../api/account-notification-preferences'

export function NotificationDeliveryPreferences({
  devicePushActive,
  devicePushAvailable,
}: {
  devicePushActive: boolean
  devicePushAvailable: boolean
}) {
  const accountId = useSessionIdentity().user?.id ?? ''
  return (
    <DeliveryPreferences
      key={accountId}
      accountId={accountId}
      devicePushActive={devicePushActive}
      devicePushAvailable={devicePushAvailable}
    />
  )
}

function DeliveryPreferences({
  accountId,
  devicePushActive,
  devicePushAvailable,
}: {
  accountId: string
  devicePushActive: boolean
  devicePushAvailable: boolean
}) {
  const { t } = useAuthLanguage()
  const client = useQueryClient()
  const working = useRef(false)
  const [saving, setSaving] = useState<
    'announcements' | 'chat' | 'announcements-email' | null
  >(null)
  const [saveError, setSaveError] = useState<
    'announcements' | 'chat' | 'announcements-email' | null
  >(null)
  const queryKey = ['account', accountId, 'notification-preferences'] as const
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => getNotificationPreferences(accountId, signal),
    enabled: !!accountId,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: true,
  })
  const prefs =
    query.data?.account_id === accountId && !query.isError
      ? query.data
      : undefined

  const exports = prefs?.categories.find(
    (category) => category.key === 'export_jobs',
  )

  const categories = [
    {
      key: 'chat' as const,
      icon: MessageCircle,
      label: t('Chat', 'Chat'),
      description: t(
        'New eligible messages appear in Chat. Browser alerts never include message content.',
        'Pesan baru yang memenuhi syarat muncul di Chat. Peringatan browser tidak memuat isi pesan.',
      ),
    },
    {
      key: 'announcements' as const,
      icon: Megaphone,
      label: t('Announcements', 'Pengumuman'),
      description: t(
        'Updates an administrator chooses to notify you about.',
        'Pembaruan yang diberitahukan administrator kepada Anda.',
      ),
    },
  ].map((category) => ({
    ...category,
    ...optionalDeliveryState(prefs, category.key, devicePushActive),
  }))
  const optionalCategories = categories.filter(
    (category) => category.optionalBrowser !== null,
  )
  const hasInboxCategories = categories.some(
    (category) => category.requiredInbox,
  )
  const hasBrowserCategories = categories.some(
    (category) =>
      optionalDeliveryState(prefs, category.key, true).optionalBrowser !== null,
  )
  const email = prefs?.categories
    .find((category) => category.key === 'announcements')
    ?.channels.find((channel) => channel.key === 'email')
  const optionalEmail =
    email?.configurable && (email.available || email.enabled) ? email : null
  const showOptional = optionalCategories.length > 0 || optionalEmail !== null

  async function changeOptional(
    category: 'announcements' | 'chat',
    enabled: boolean,
    channel: 'browser_push' | 'email' = 'browser_push',
  ) {
    const saveKey = channel === 'email' ? 'announcements-email' : category
    const current =
      channel === 'email'
        ? optionalEmail
        : optionalCategories.find((value) => value.key === category)
            ?.optionalBrowser
    if (!prefs || working.current || !current || enabled === current.enabled)
      return
    working.current = true
    setSaving(saveKey)
    setSaveError(null)
    try {
      await updateOptionalNotificationPreference(
        accountId,
        prefs.version,
        category,
        enabled,
        channel,
      )
      await client.invalidateQueries({ queryKey })
    } catch {
      setSaveError(saveKey)
      await query.refetch()
    } finally {
      working.current = false
      setSaving(null)
    }
  }

  if (query.isPending) {
    return (
      <div
        role="status"
        aria-label={t(
          'Loading notification preferences',
          'Memuat preferensi notifikasi',
        )}
        aria-busy="true"
        className={cn(
          'grid min-w-0 gap-3',
          devicePushActive && 'lg:grid-cols-2 lg:gap-6',
        )}
      >
        {(devicePushActive ? [0, 1] : [0]).map((column) => (
          <div key={column} className="flex min-w-0 flex-col gap-3">
            <Skeleton className="h-4 w-32" />
            {[0, 1].map((row) => (
              <div key={row} className="flex items-center gap-3 py-2">
                <Skeleton className="size-9 shrink-0 rounded-lg" />
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <Skeleton className="h-4 w-36 max-w-full" />
                  <Skeleton className="h-3 w-5/6" />
                </div>
                <Skeleton className="h-4 w-12 shrink-0" />
              </div>
            ))}
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className="min-w-0">
      <div
        className={cn(
          'grid min-w-0 gap-4',
          showOptional && 'lg:grid-cols-2 lg:gap-0',
        )}
      >
        <section
          aria-labelledby="notification-required-heading"
          className={cn('min-w-0', showOptional && 'lg:pr-5')}
        >
          <h3
            id="notification-required-heading"
            className="text-sm font-semibold"
          >
            {t('Required alerts', 'Notifikasi wajib')}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {devicePushAvailable
              ? t(
                  'Always in Notifications. Browser alerts follow this device.',
                  'Selalu ada di Notifikasi. Peringatan browser mengikuti perangkat ini.',
                )
              : t(
                  'Always available in Notifications.',
                  'Selalu tersedia di Notifikasi.',
                )}
          </p>
          <div className="mt-1 divide-y divide-border">
            <RequiredAlert
              icon={ShieldCheck}
              title={t('Account & security', 'Akun & keamanan')}
              description={t(
                'Password, authenticator and recovery alerts.',
                'Peringatan kata sandi, autentikator, dan pemulihan.',
              )}
              requiredLabel={t('Always on', 'Selalu aktif')}
            />
            {exports && (
              <RequiredAlert
                icon={Download}
                title={t('Export & job updates', 'Pembaruan ekspor & proses')}
                description={t(
                  'Get notified when requested exports are ready.',
                  'Dapatkan notifikasi saat ekspor yang diminta siap.',
                )}
                requiredLabel={t('Always on', 'Selalu aktif')}
              />
            )}
          </div>
        </section>
        {showOptional && (
          <section
            aria-labelledby="notification-optional-heading"
            className="min-w-0 border-t pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5"
          >
            <h3
              id="notification-optional-heading"
              className="text-sm font-semibold"
            >
              {optionalEmail
                ? t('Optional alerts', 'Notifikasi opsional')
                : t('Optional browser alerts', 'Notifikasi browser opsional')}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {optionalEmail
                ? t(
                    'Choose browser and email alerts separately.',
                    'Pilih notifikasi browser dan email secara terpisah.',
                  )
                : t(
                    'Choose which additional alerts reach your browser.',
                    'Pilih notifikasi tambahan yang masuk ke browser Anda.',
                  )}
            </p>
            <div className="mt-1 divide-y divide-border">
              {optionalCategories.map((category) => (
                <div key={category.key} className="py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <AlertGlyph icon={category.icon} />
                    <div className="min-w-0 flex-1">
                      <label
                        htmlFor={`${category.key}-browser-push`}
                        className="text-sm font-semibold"
                      >
                        {category.label}
                      </label>
                      <p
                        id={`${category.key}-browser-push-description`}
                        className="mt-0.5 text-xs leading-relaxed text-muted-foreground"
                      >
                        {category.description}
                      </p>
                    </div>
                    <div className="flex min-h-11 shrink-0 items-center pl-1">
                      <Switch
                        id={`${category.key}-browser-push`}
                        aria-describedby={`${category.key}-browser-push-description`}
                        className="after:-inset-y-3.5"
                        checked={category.optionalBrowser?.enabled === true}
                        disabled={saving !== null || query.isFetching}
                        onCheckedChange={(value) =>
                          void changeOptional(category.key, value)
                        }
                      />
                    </div>
                  </div>
                  {saveError === category.key && (
                    <p role="alert" className="mt-1 text-xs text-destructive">
                      {t(
                        'Could not save preference.',
                        'Preferensi gagal disimpan.',
                      )}
                    </p>
                  )}
                </div>
              ))}
              {optionalEmail && (
                <div className="py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <AlertGlyph icon={Mail} />
                    <div className="min-w-0 flex-1">
                      <label
                        htmlFor="announcements-email"
                        className="text-sm font-semibold"
                      >
                        {t(
                          'Announcements by email',
                          'Pengumuman melalui email',
                        )}
                      </label>
                      <p
                        id="announcements-email-description"
                        className="mt-0.5 text-xs leading-relaxed text-muted-foreground"
                      >
                        {optionalEmail.available
                          ? t(
                              'Generic email alerts when a publisher selects email. Off by default.',
                              'Pemberitahuan email umum saat penerbit memilih email. Nonaktif secara bawaan.',
                            )
                          : t(
                              'Email is unavailable right now. You may turn off the saved preference.',
                              'Email belum tersedia. Anda dapat menonaktifkan preferensi yang tersimpan.',
                            )}
                      </p>
                    </div>
                    <Switch
                      id="announcements-email"
                      aria-describedby="announcements-email-description"
                      checked={optionalEmail.enabled}
                      disabled={
                        saving !== null ||
                        query.isFetching ||
                        (!optionalEmail.available && !optionalEmail.enabled)
                      }
                      onCheckedChange={(value) =>
                        void changeOptional('announcements', value, 'email')
                      }
                    />
                  </div>
                  {saveError === 'announcements-email' && (
                    <p role="alert" className="mt-1 text-xs text-destructive">
                      {t(
                        'Could not save preference.',
                        'Preferensi gagal disimpan.',
                      )}
                    </p>
                  )}
                </div>
              )}
            </div>
          </section>
        )}
      </div>
      {prefs && (
        <div className="mt-1 flex min-w-0 items-start gap-2 border-t pt-3 text-xs leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <p>
            {hasBrowserCategories && devicePushAvailable && !devicePushActive
              ? t(
                  'In-app alerts stay available. Browser categories appear when this device is enabled.',
                  'Notifikasi dalam aplikasi tetap tersedia. Kategori browser muncul saat perangkat ini aktif.',
                )
              : hasInboxCategories && showOptional
                ? t(
                    'Optional choices apply immediately. In-app notifications are not affected.',
                    'Pilihan opsional langsung berlaku. Notifikasi dalam aplikasi tidak terpengaruh.',
                  )
                : t(
                    'Notifications remain available in the app.',
                    'Notifikasi tetap tersedia dalam aplikasi.',
                  )}
          </p>
        </div>
      )}
      {!prefs && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <p role="status" className="text-xs text-muted-foreground">
            {t(
              'Other notification preferences are unavailable.',
              'Preferensi notifikasi lain tidak tersedia.',
            )}
          </p>
          <Button
            type="button"
            size="sm"
            variant="text"
            onClick={() => void query.refetch()}
          >
            {t('Retry', 'Coba lagi')}
          </Button>
        </div>
      )}
    </div>
  )
}

function AlertGlyph({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
      <Icon className="size-4" aria-hidden="true" />
    </span>
  )
}

function RequiredAlert({
  icon,
  title,
  description,
  requiredLabel,
}: {
  icon: LucideIcon
  title: string
  description: string
  requiredLabel: string
}) {
  return (
    <div className="flex min-h-[4.25rem] min-w-0 items-center gap-3 py-3">
      <AlertGlyph icon={icon} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{title}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
          {description}
        </p>
      </div>
      <span className="flex max-w-[5.5rem] shrink-0 items-center gap-1 text-xs leading-tight text-muted-foreground sm:max-w-none">
        <Lock className="size-3.5 shrink-0" aria-hidden="true" />
        {requiredLabel}
      </span>
    </div>
  )
}
