import type { ReactNode } from 'react'
import { PageHeader } from '@/components/shared/page-header'
import {
  PageActionLayout,
  PageActionStatus,
} from '@/components/shared/page-action-dock'
import {
  pageActionDetail,
  pageActionLabels,
  pageActionState,
} from '@/components/shared/page-action-dock-state'
import {
  Card,
  CardContent,
  CardSectionHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuthLanguage } from '@/features/auth'
import {
  sameNewsPolicy,
  validNewsPolicy,
  type NewsPolicy,
  type NewsPolicyCapabilities,
  type NewsDeliveryPolicy,
  type NewsView,
} from '../news-state'

export function NewsPolicyPanel({
  view,
  draft,
  capabilities,
  delivery,
  busy = false,
  conflict = false,
  onChange,
  onDiscard,
  onReview,
  activationControl,
}: {
  view: NewsView<NewsPolicy>
  draft: NewsPolicy | null
  capabilities: NewsPolicyCapabilities
  delivery: NewsDeliveryPolicy
  busy?: boolean
  conflict?: boolean
  onChange: (value: NewsPolicy) => void
  onDiscard: () => void
  onReview: (value: NewsPolicy) => void
  activationControl?: ReactNode
}) {
  const { t } = useAuthLanguage()
  const header = (
    <PageHeader
      title={t('News', 'Berita')}
      description={t(
        'Configure News & Announcements availability, lifecycle defaults, and delivery channels.',
        'Atur ketersediaan berita dan pengumuman, siklus hidup, serta saluran pengiriman.',
      )}
    />
  )
  if (!capabilities.canView || view.kind === 'unavailable')
    return (
      <div className="space-y-4">
        {header}
        <p
          role="status"
          className="rounded-lg border p-4 text-sm text-muted-foreground"
        >
          {t(
            'News settings are not available.',
            'Pengaturan berita tidak tersedia.',
          )}
        </p>
      </div>
    )
  if (view.kind === 'loading')
    return (
      <div className="space-y-4" aria-busy="true">
        {header}
        <Skeleton className="h-28 w-full" />
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-52 w-full" />
          <Skeleton className="h-52 w-full" />
        </div>
      </div>
    )
  if (view.kind === 'error')
    return (
      <div className="space-y-4">
        {header}
        <p
          role="alert"
          className="rounded-lg border p-4 text-sm text-muted-foreground"
        >
          {t(
            'Could not load News settings.',
            'Gagal memuat pengaturan berita.',
          )}
        </p>
      </div>
    )
  const current = view.data,
    value = draft ?? current
  const dirty = !sameNewsPolicy(current, value),
    valid = validNewsPolicy(value)
  const canEdit =
    capabilities.canManage || (!activationControl && capabilities.canActivate)
  const allowed =
    value.version === current.version &&
    (value.push_enabled === current.push_enabled ||
      (current.enabled &&
        capabilities.canManage &&
        (!value.push_enabled || delivery.push === 'available'))) &&
    value.email_enabled === current.email_enabled &&
    (value.enabled === current.enabled ||
      (!activationControl && capabilities.canActivate)) &&
    ((value.default_expiry_days === current.default_expiry_days &&
      value.archive_retention_days === current.archive_retention_days) ||
      (current.enabled && value.enabled && capabilities.canManage))
  const state = pageActionState({
    dirty,
    valid: valid && allowed,
    busy,
    conflict,
  })
  const fieldsDisabled =
    !current.enabled ||
    !value.enabled ||
    !capabilities.canManage ||
    busy ||
    conflict
  const changeNumber = (
    key: 'default_expiry_days' | 'archive_retention_days',
    raw: string,
  ) => onChange({ ...value, [key]: raw === '' ? 0 : Number(raw) })
  const row = (name: string, desc: string, status: string, primary = false) => (
    <div className="flex min-w-0 items-center justify-between gap-3 border-b py-3 last:border-b-0">
      <div className="min-w-0">
        <p className="font-medium text-sm">{name}</p>
        <p className="text-xs text-muted-foreground">{desc}</p>
      </div>
      <Badge variant={primary ? 'secondary' : 'outline'} className="shrink-0">
        {status}
      </Badge>
    </div>
  )
  return (
    <PageActionLayout
      enabled={canEdit}
      dirty={dirty}
      valid={valid && allowed}
      busy={busy}
      conflict={conflict}
      labels={pageActionLabels(t)}
      left={
        <PageActionStatus
          title={t('News settings', 'Pengaturan berita')}
          state={state}
          detail={pageActionDetail(t, state)}
        />
      }
      right={
        <>
          <Button
            variant="outline"
            disabled={!dirty || busy}
            onClick={onDiscard}
          >
            {t('Discard', 'Buang')}
          </Button>
          <Button
            disabled={!dirty || !valid || !allowed || busy || conflict}
            onClick={() => onReview(value)}
          >
            {t('Save changes', 'Simpan perubahan')}
          </Button>
        </>
      }
      className="space-y-4"
    >
      {header}
      <Card className="gap-0 py-0">
        <CardSectionHeader>
          <CardTitle>
            {t('Module availability', 'Ketersediaan modul')}
          </CardTitle>
          <CardDescription>
            {t(
              'Control availability across permitted workspaces.',
              'Atur ketersediaan di ruang kerja yang diizinkan.',
            )}
          </CardDescription>
        </CardSectionHeader>
        <CardContent className="p-4">
          {activationControl ?? (
            <div className="flex min-w-0 items-center justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <Label htmlFor="news-enabled">
                  {t(
                    'Enable News & Announcements',
                    'Aktifkan berita dan pengumuman',
                  )}
                </Label>
                <p className="text-xs text-muted-foreground">
                  {value.enabled
                    ? t(
                        'Active across permitted workspaces. Toggling changes a draft until committed.',
                        'Aktif di ruang kerja yang diizinkan. Perubahan menjadi draft hingga disimpan.',
                      )
                    : t(
                        'Off restricts route, feed and delivery without deleting records.',
                        'Nonaktif membatasi rute, feed dan pengiriman tanpa menghapus data.',
                      )}
                </p>
              </div>
              <Switch
                id="news-enabled"
                checked={value.enabled}
                disabled={!capabilities.canActivate || busy || conflict}
                onCheckedChange={(enabled) => onChange({ ...value, enabled })}
              />
            </div>
          )}
        </CardContent>
      </Card>
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <Card className="gap-0 py-0">
          <CardSectionHeader>
            <CardTitle>
              {t('Lifecycle & pin policy', 'Siklus hidup dan sematan')}
            </CardTitle>
            <CardDescription>
              {t(
                'Defaults applied to newly drafted announcements.',
                'Bawaan untuk draft pengumuman baru.',
              )}
            </CardDescription>
          </CardSectionHeader>
          <CardContent className="space-y-4 p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              {(
                [
                  {
                    key: 'default_expiry_days',
                    label: t('Default expiry', 'Kedaluwarsa bawaan'),
                    min: 1,
                    max: 365,
                  },
                  {
                    key: 'archive_retention_days',
                    label: t('Archived retention', 'Retensi arsip'),
                    min: 30,
                    max: 365,
                  },
                ] as const
              ).map((f) => (
                <div key={f.key} className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <Label htmlFor={f.key}>{f.label}</Label>
                    {value[f.key] !== current[f.key] && (
                      <Badge variant="outline">
                        {current[f.key]} → {value[f.key]}
                      </Badge>
                    )}
                  </div>
                  <div className="relative">
                    <Input
                      id={f.key}
                      type="number"
                      min={f.min}
                      max={f.max}
                      step={1}
                      value={value[f.key] || ''}
                      disabled={fieldsDisabled}
                      aria-invalid={
                        value[f.key] < f.min ||
                        value[f.key] > f.max ||
                        !Number.isInteger(value[f.key])
                      }
                      className="pr-14"
                      onChange={(e) => changeNumber(f.key, e.target.value)}
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                      {t('days', 'hari')}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t('Committed', 'Tersimpan')}: {current[f.key]} · {f.min}–
                    {f.max} {t('days', 'hari')}
                  </p>
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <Label>{t('Pin limits', 'Batas sematan')}</Label>
              <p className="rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                {t(
                  '1 per scope · max 3 on dashboard',
                  '1 per cakupan · maks. 3 di dasbor',
                )}
              </p>
            </div>
          </CardContent>
        </Card>
        <Card className="gap-0 py-0">
          <CardSectionHeader>
            <CardTitle>
              {t('Delivery channels', 'Saluran pengiriman')}
            </CardTitle>
            <CardDescription>
              {t(
                'Adapter-gated, no controls for unavailable channels.',
                'Mengikuti adapter, tanpa kontrol saluran yang tidak tersedia.',
              )}
            </CardDescription>
          </CardSectionHeader>
          <CardContent className="p-4 pt-1">
            {row(
              t('Inbox', 'Kotak masuk'),
              t(
                'Primary built-in feed and alert log.',
                'Feed utama dan log peringatan bawaan.',
              ),
              t('Primary', 'Utama'),
              true,
            )}
            {row(
              t('Push notifications', 'Notifikasi push'),
              delivery.push === 'available'
                ? t(
                    'Adapter and recipient opt-in required.',
                    'Memerlukan adapter dan persetujuan penerima.',
                  )
                : t(
                    'No real adapter configured.',
                    'Adapter belum dikonfigurasi.',
                  ),
              delivery.push === 'available'
                ? t('Optional', 'Opsional')
                : t('Unavailable', 'Tidak tersedia'),
            )}
            {(delivery.push === 'available' || value.push_enabled) && (
              <div className="flex items-center justify-between gap-3 border-b py-3">
                <Label htmlFor="news-push">
                  {t(
                    'Enable optional browser push',
                    'Aktifkan push browser opsional',
                  )}
                </Label>
                <Switch
                  id="news-push"
                  checked={value.push_enabled}
                  disabled={
                    fieldsDisabled ||
                    (delivery.push !== 'available' && !value.push_enabled)
                  }
                  onCheckedChange={(push_enabled) =>
                    onChange({ ...value, push_enabled })
                  }
                />
              </div>
            )}
            {row(
              t('Email', 'Email'),
              t(
                'Optional copy follows verified current account and consent.',
                'Salinan opsional mengikuti akun terverifikasi dan persetujuan.',
              ),
              delivery.email === 'available'
                ? t('Optional', 'Opsional')
                : delivery.email === 'off'
                  ? 'OFF'
                  : t('Unavailable', 'Tidak tersedia'),
            )}
          </CardContent>
        </Card>
      </div>
    </PageActionLayout>
  )
}
