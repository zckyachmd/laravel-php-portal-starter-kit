import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { useState } from 'react'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  getNotificationPreferences,
  updateNewsNotificationPreference,
} from '../api/account-notification-preferences'

export function NotificationDeliveryPreferences() {
  const accountId = useSessionIdentity().user?.id ?? ''
  return <DeliveryPreferences key={accountId} accountId={accountId} />
}

function DeliveryPreferences({ accountId }: { accountId: string }) {
  const { t } = useAuthLanguage()
  const client = useQueryClient()
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(false)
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

  const news = prefs?.categories.find((c) => c.key === 'announcements')
  const newsPush = news?.channels.find((c) => c.key === 'browser_push')
  async function changeNews(enabled: boolean) {
    if (
      !prefs ||
      saving ||
      !newsPush?.configurable ||
      (enabled && !newsPush.available)
    )
      return
    setSaving(true)
    setSaveError(false)
    try {
      await updateNewsNotificationPreference(accountId, prefs.version, enabled)
      await client.invalidateQueries({ queryKey })
    } catch {
      setSaveError(true)
      await query.refetch()
    } finally {
      setSaving(false)
    }
  }
  return (
    <section
      aria-labelledby="notification-delivery-heading"
      className="min-w-0"
    >
      <h3
        id="notification-delivery-heading"
        className="text-xs font-medium uppercase tracking-wide text-muted-foreground"
      >
        {t('Required in-app alerts', 'Notifikasi wajib dalam aplikasi')}
      </h3>
      {query.isPending ? (
        <div
          role="status"
          aria-label={t(
            'Loading notification preferences',
            'Memuat preferensi notifikasi',
          )}
          className="space-y-2 py-4"
          aria-busy="true"
        >
          <Skeleton className="h-4 w-40 max-w-full" />
          <Skeleton className="h-3 w-5/6" />
          <Skeleton className="h-6 w-32" />
        </div>
      ) : (
        <>
          <div className="space-y-3 pt-3">
            <div className="space-y-0.5">
              <h4 className="text-sm font-semibold">
                {t('Account & Security', 'Akun & keamanan')}
              </h4>
              <p className="text-sm text-muted-foreground">
                {t(
                  'Sign-in, password, recovery, authenticator, and passkey alerts.',
                  'Peringatan masuk, kata sandi, pemulihan, autentikator, dan passkey.',
                )}
              </p>
            </div>
            {exports && (
              <div className="space-y-0.5">
                <h4
                  id="notification-export-heading"
                  className="text-sm font-semibold"
                >
                  {t('Export & job updates', 'Pembaruan ekspor & proses')}
                </h4>
                <p className="text-sm text-muted-foreground">
                  {t(
                    'Ready exports always appear in Notifications.',
                    'Ekspor yang siap selalu muncul di Notifikasi.',
                  )}
                </p>
              </div>
            )}
          </div>
          {news && newsPush && (
            <div className="space-y-3 border-t py-4">
              <h4 className="text-sm font-semibold">
                {t('Announcements', 'Pengumuman')}
              </h4>
              <p className="text-xs text-muted-foreground">
                {t(
                  'Eligible published announcements always appear in your inbox.',
                  'Pengumuman yang memenuhi syarat selalu muncul di inbox.',
                )}
              </p>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <Label htmlFor="news-browser-push">
                    {t(
                      'Optional browser notifications',
                      'Notifikasi browser opsional',
                    )}
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    {newsPush.available
                      ? t(
                          'Also requires device notifications to be enabled.',
                          'Perlu mengaktifkan notifikasi perangkat.',
                        )
                      : t(
                          'Browser delivery is unavailable.',
                          'Pengiriman browser tidak tersedia.',
                        )}
                  </p>
                </div>
                <Switch
                  id="news-browser-push"
                  checked={newsPush.enabled}
                  disabled={
                    saving || (!newsPush.available && !newsPush.enabled)
                  }
                  onCheckedChange={(value) => void changeNews(value)}
                />
              </div>
              {saveError && (
                <p role="alert" className="text-xs text-destructive">
                  {t(
                    'Could not save preference.',
                    'Preferensi gagal disimpan.',
                  )}
                </p>
              )}
            </div>
          )}
          {!prefs && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t py-2">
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
        </>
      )}
    </section>
  )
}
