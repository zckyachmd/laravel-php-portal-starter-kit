import { Info } from 'lucide-react'
import { useSyncExternalStore } from 'react'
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
import { Switch } from '@/components/ui/switch'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { AddonSettingsLoadingAnatomy } from '@/components/shared/addon-settings-loading-anatomy'
import {
  AddonNumberField,
  AddonSettingsRow,
  AddonSettingsStatus,
} from '@/features/modules/components/addon-settings-fields'
import { useAuthLanguage } from '@/features/auth'
import {
  sameAnnouncementPolicy,
  validAnnouncementPolicy,
  type AnnouncementPolicy,
  type AnnouncementPolicyCapabilities,
  type AnnouncementDeliveryPolicy,
  type AnnouncementView,
} from '../announcement-state'

const lifecycleTouchQuery =
  '(max-width: 767px), (hover: none), (pointer: coarse)'
const subscribeLifecycleTouch = (notify: () => void) => {
  const media = window.matchMedia(lifecycleTouchQuery)
  media.addEventListener('change', notify)
  return () => media.removeEventListener('change', notify)
}
const lifecycleTouchSnapshot = () =>
  window.matchMedia(lifecycleTouchQuery).matches

function LifecycleHelp() {
  const { t } = useAuthLanguage()
  const touch = useSyncExternalStore(
    subscribeLifecycleTouch,
    lifecycleTouchSnapshot,
    () => false,
  )
  const label = t('Lifecycle details', 'Detail siklus hidup')
  const description = t(
    'Expiry sets the default for new drafts; existing expiry dates stay unchanged. Archive retention is stored policy; automated purge is not available yet.',
    'Kedaluwarsa menetapkan bawaan untuk draft baru; tanggal kedaluwarsa lama tidak berubah. Retensi arsip adalah kebijakan tersimpan; pembersihan otomatis belum tersedia.',
  )
  const trigger = (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={label}
      className="min-h-11 min-w-11 shrink-0 text-muted-foreground"
    >
      <Info className="size-4" aria-hidden="true" />
    </Button>
  )
  return touch ? (
    <Popover>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        align="end"
        side="bottom"
        collisionPadding={12}
        aria-label={label}
        className="w-[min(20rem,calc(100vw-2rem))] p-3 text-sm leading-relaxed"
      >
        {description}
      </PopoverContent>
    </Popover>
  ) : (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>{trigger}</TooltipTrigger>
        <TooltipContent
          side="bottom"
          align="end"
          collisionPadding={12}
          className="max-w-[min(20rem,calc(100vw-2rem))] leading-relaxed"
        >
          {description}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

export function AnnouncementPolicyPanel({
  view,
  draft,
  capabilities,
  delivery,
  busy = false,
  conflict = false,
  onChange,
  onDiscard,
  onReview,
}: {
  view: AnnouncementView<AnnouncementPolicy>
  draft: AnnouncementPolicy | null
  capabilities: AnnouncementPolicyCapabilities
  delivery: AnnouncementDeliveryPolicy
  busy?: boolean
  conflict?: boolean
  onChange: (value: AnnouncementPolicy) => void
  onDiscard: () => void
  onReview: (value: AnnouncementPolicy) => void
}) {
  const { t } = useAuthLanguage()
  const header = (
    <PageHeader
      title={t('Announcements', 'Pengumuman')}
      description={t(
        'Configure lifecycle defaults, pinning rules and delivery behavior across active scopes.',
        'Atur siklus hidup, sematan dan pengiriman pengumuman dalam cakupan aktif.',
      )}
      actions={
        capabilities.canView && view.kind === 'ready' && view.data.enabled ? (
          <AddonSettingsStatus />
        ) : undefined
      }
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
            'Announcement settings are not available.',
            'Pengaturan pengumuman tidak tersedia.',
          )}
        </p>
      </div>
    )
  if (view.kind === 'loading')
    return (
      <div className="space-y-4" aria-busy="true">
        {header}
        <AddonSettingsLoadingAnatomy
          variant="announcements"
          label={t(
            'Loading Announcement settings',
            'Memuat pengaturan pengumuman',
          )}
        />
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
            'Could not load Announcement settings.',
            'Gagal memuat pengaturan pengumuman.',
          )}
        </p>
      </div>
    )
  const current = view.data,
    value = draft ?? current
  if (!current.enabled)
    return (
      <div className="space-y-4">
        {header}
        <p
          role="status"
          className="rounded-lg border p-4 text-sm text-muted-foreground"
        >
          {t(
            'Announcement settings are not available.',
            'Pengaturan pengumuman tidak tersedia.',
          )}
        </p>
      </div>
    )
  const dirty = !sameAnnouncementPolicy(current, value),
    valid = validAnnouncementPolicy(value)
  const canEdit = capabilities.canManage
  const allowed =
    value.version === current.version &&
    (value.push_enabled === current.push_enabled ||
      (current.enabled &&
        capabilities.canManage &&
        (!value.push_enabled || delivery.push === 'available'))) &&
    (value.email_enabled === current.email_enabled ||
      (current.enabled &&
        capabilities.canManage &&
        (!value.email_enabled || delivery.email === 'available'))) &&
    value.enabled === current.enabled &&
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
  const row = (name: string, desc: string, status: string, primary = false) => (
    <AddonSettingsRow
      label={name}
      description={desc}
      control={
        <Badge
          variant={primary ? 'secondary' : 'outline'}
          className="max-w-28 whitespace-normal h-auto min-h-5 text-center"
        >
          {status}
        </Badge>
      }
    />
  )
  const numberField = (
    key: 'default_expiry_days' | 'archive_retention_days',
    label: string,
    min: number,
    max: number,
  ) => {
    const invalid =
      !Number.isInteger(value[key]) || value[key] < min || value[key] > max
    return (
      <AddonNumberField
        id={key}
        label={label}
        value={value[key] || ''}
        min={min}
        max={max}
        unit={t('days', 'hari')}
        hint={t(`Range ${min}–${max} days.`, `Rentang ${min}–${max} hari.`)}
        error={
          invalid
            ? t(
                'Enter a valid whole number.',
                'Masukkan bilangan bulat yang valid.',
              )
            : undefined
        }
        disabled={fieldsDisabled}
        onChange={(next) =>
          onChange({ ...value, [key]: Number.isNaN(next) ? 0 : next })
        }
      />
    )
  }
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
          title={t('Announcement settings', 'Pengaturan pengumuman')}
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
            {t('Review & save', 'Tinjau & simpan')}
          </Button>
        </>
      }
      className="space-y-4"
    >
      {header}
      <div className="grid min-w-0 gap-4 lg:grid-cols-2 lg:items-start">
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
          <Card className="order-1 gap-0 py-0">
            <CardSectionHeader className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <CardTitle>
                  {t('Lifecycle & retention', 'Siklus hidup & retensi')}
                </CardTitle>
                <CardDescription>
                  {t(
                    'Default expiry and stored archive policy.',
                    'Kedaluwarsa bawaan dan kebijakan retensi arsip.',
                  )}
                </CardDescription>
              </div>
              <LifecycleHelp />
            </CardSectionHeader>
            <CardContent className="space-y-4 p-3 sm:p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                {numberField(
                  'default_expiry_days',
                  t('Default expiry', 'Kedaluwarsa bawaan'),
                  1,
                  365,
                )}
                {numberField(
                  'archive_retention_days',
                  t('Archive retention', 'Retensi arsip'),
                  30,
                  365,
                )}
              </div>
            </CardContent>
          </Card>
          <Card className="order-3 gap-0 py-0">
            <CardSectionHeader>
              <CardTitle>
                {t('Pinning & scope rules', 'Aturan sematan & cakupan')}
              </CardTitle>
              <CardDescription>
                {t(
                  'Visibility and publishing boundaries enforced by the platform.',
                  'Batas penayangan dan publikasi ditetapkan platform.',
                )}
              </CardDescription>
            </CardSectionHeader>
            <CardContent className="divide-y px-3 py-0 sm:px-4">
              {row(
                t('Dashboard pins', 'Sematan dasbor'),
                t(
                  'One pinned announcement per scope, maximum three visible on the dashboard, with global announcements shown first.',
                  'Satu sematan per cakupan, maksimal tiga di dasbor, dengan pengumuman global lebih dahulu.',
                ),
                t('Fixed · 1 / scope', 'Tetap · 1 / cakupan'),
              )}
              {row(
                t('Publishing scope', 'Cakupan publikasi'),
                t(
                  'Authorized application admins may publish globally or to eligible teams. Team admins may publish to their own team only.',
                  'Admin aplikasi yang berwenang dapat menerbitkan secara global atau kepada tim yang memenuhi syarat. Admin tim hanya ke tim sendiri.',
                ),
                t('Role-scoped', 'Sesuai akses'),
              )}
            </CardContent>
          </Card>
        </div>
        <Card className="order-2 gap-0 py-0 lg:order-none">
          <CardSectionHeader>
            <CardTitle>
              {t('Notifications & delivery', 'Notifikasi & pengiriman')}
            </CardTitle>
            <CardDescription>
              {t(
                'Publisher choice and application-level browser delivery policy.',
                'Pilihan penerbit dan kebijakan pengiriman browser aplikasi.',
              )}
            </CardDescription>
          </CardSectionHeader>
          <CardContent className="divide-y px-3 py-0 sm:px-4">
            {row(
              t(
                'Notify recipients on publish',
                'Beri tahu penerima saat terbit',
              ),
              t(
                'The editor starts with inbox and eligible browser notifications On. Publishers may turn them off for each announcement.',
                'Editor memulai dengan notifikasi kotak masuk dan browser yang memenuhi syarat aktif. Penerbit dapat menonaktifkannya per pengumuman.',
              ),
              t('Default · On', 'Bawaan · Aktif'),
            )}
            {delivery.push === 'available' || value.push_enabled ? (
              <AddonSettingsRow
                id="news-push"
                label={t(
                  'Allow browser notifications',
                  'Izinkan notifikasi browser',
                )}
                description={
                  delivery.push === 'available'
                    ? t(
                        'Requires publisher opt-in and recipient account and device consent.',
                        'Memerlukan pilihan penerbit serta persetujuan akun dan perangkat penerima.',
                      )
                    : t(
                        'Browser delivery is unavailable. You can turn off the stored policy.',
                        'Pengiriman browser tidak tersedia. Kebijakan yang tersimpan dapat dinonaktifkan.',
                      )
                }
                control={
                  <Switch
                    id="news-push"
                    checked={value.push_enabled}
                    disabled={
                      fieldsDisabled ||
                      (delivery.push !== 'available' && !value.push_enabled)
                    }
                    aria-describedby="news-push-description"
                    onCheckedChange={(push_enabled) =>
                      onChange({ ...value, push_enabled })
                    }
                    className="after:-inset-y-3.5"
                  />
                }
              />
            ) : (
              row(
                t('Browser notifications', 'Notifikasi browser'),
                t(
                  'Browser delivery is not available.',
                  'Pengiriman browser tidak tersedia.',
                ),
                t('Unavailable', 'Tidak tersedia'),
              )
            )}
            {row(
              t('Dashboard & feed', 'Dasbor & feed'),
              t(
                'Primary surface for published announcements across eligible scopes.',
                'Tampilan utama pengumuman terbit sesuai cakupan akses.',
              ),
              t('Primary', 'Utama'),
              true,
            )}
            {(delivery.email === 'available' ||
              value.email_enabled ||
              current.email_enabled) && (
              <AddonSettingsRow
                id="news-email"
                label={t(
                  'Allow email notifications',
                  'Izinkan notifikasi email',
                )}
                description={
                  delivery.email === 'available'
                    ? t(
                        'Off by default. Publishers must select email and recipients must opt in. Only a generic alert is sent.',
                        'Nonaktif secara bawaan. Penerbit harus memilih email dan penerima harus menyetujui. Hanya pemberitahuan umum dikirim.',
                      )
                    : t(
                        'SMTP is not configured. You can turn off the saved policy; no email will be sent.',
                        'SMTP belum dikonfigurasi. Anda dapat menonaktifkan kebijakan tersimpan; email tidak dikirim.',
                      )
                }
                control={
                  <Switch
                    id="news-email"
                    checked={value.email_enabled}
                    disabled={
                      fieldsDisabled ||
                      (!value.email_enabled && delivery.email !== 'available')
                    }
                    onCheckedChange={(next) =>
                      onChange({ ...value, email_enabled: next })
                    }
                  />
                }
              />
            )}
          </CardContent>
        </Card>
      </div>
    </PageActionLayout>
  )
}
