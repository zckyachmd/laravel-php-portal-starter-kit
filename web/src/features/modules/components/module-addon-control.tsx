import { useId } from 'react'
import { Settings2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import {
  addonControlModel,
  type AddonReviewIntent,
  type AddonSettingsRouteKey,
} from '../addon-registry-contract'

type Translate = (en: string, id: string) => string

/** Shared Modules row/detail affordance. Review requests are not policy writes. */
export function ModuleAddonControl({
  label,
  descriptor,
  capabilities,
  registeredSettingsRoutes,
  authorityReady,
  busy = false,
  variant = 'row',
  surface = 'modules',
  onReview,
  onOpenSettings,
  t,
}: {
  label: string
  descriptor: unknown
  capabilities: readonly string[]
  registeredSettingsRoutes: readonly string[]
  authorityReady: boolean
  busy?: boolean
  variant?: 'row' | 'detail'
  surface?: 'modules' | 'settings'
  onReview?: (intent: AddonReviewIntent) => void
  onOpenSettings?: (routeKey: AddonSettingsRouteKey) => void
  t: Translate
}) {
  const id = useId()
  const model = addonControlModel({
    descriptor,
    capabilities,
    registeredSettingsRoutes,
    authorityReady,
    busy,
    surface,
  })
  if (!model) return null
  const active = model.state === 'enabled'
  const detail = variant === 'detail'
  const availability =
    !model.deploymentAvailable && model.state !== 'unavailable'
  const stateLabel =
    model.state === 'unavailable'
      ? t('Unavailable', 'Tidak tersedia')
      : active
        ? t('On', 'Aktif')
        : t('Off', 'Nonaktif')
  const button = (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
      <Badge
        variant="outline"
        className={
          active
            ? 'border-success/40 bg-success/10 text-success'
            : 'text-muted-foreground'
        }
      >
        {stateLabel}
      </Badge>
      {model.showSwitch && onReview && (
        <div className="flex min-h-11 items-center px-2 md:min-h-9">
          <Switch
            aria-label={
              label + ': ' + t('Add-on activation', 'Aktivasi add-on')
            }
            aria-describedby={detail ? id : undefined}
            checked={active}
            disabled={!model.canReview}
            onCheckedChange={(next) => {
              const intent = model.review(next)
              if (intent) onReview(intent)
            }}
          />
        </div>
      )}
      {model.settingsRoute && onOpenSettings && (
        <Button
          type="button"
          variant="text"
          size="sm"
          className="min-h-11 shrink-0 md:min-h-9"
          disabled={!model.canOpenSettings}
          onClick={() => {
            if (model.canOpenSettings && model.settingsRoute)
              onOpenSettings(model.settingsRoute)
          }}
        >
          <Settings2 aria-hidden="true" />
          {t('Settings', 'Pengaturan')}
        </Button>
      )}
      {availability && (
        <span role="status" className="text-xs text-muted-foreground">
          {t('Not available here', 'Tidak tersedia di aplikasi ini')}
        </span>
      )}
    </div>
  )
  if (!detail) return button
  return (
    <section
      className="min-w-0 space-y-3 border-t pt-4"
      aria-labelledby={id + '-heading'}
    >
      <h3 id={id + '-heading'} className="font-semibold">
        {t('Add-on activation', 'Aktivasi add-on')}
      </h3>
      <div className="grid min-w-0 gap-3 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-medium">{label}</p>
          <p id={id} className="text-xs leading-relaxed text-muted-foreground">
            {model.state === 'unavailable'
              ? t(
                  'The current policy cannot be verified.',
                  'Kebijakan saat ini tidak dapat diverifikasi.',
                )
              : t(
                  'Activation changes feature availability, not navigation order or role assignments. Review and verify before saving.',
                  'Aktivasi mengubah ketersediaan fitur, bukan susunan navigasi atau penetapan peran. Tinjau dan verifikasi sebelum menyimpan.',
                )}
          </p>
        </div>
        {button}
      </div>
    </section>
  )
}
