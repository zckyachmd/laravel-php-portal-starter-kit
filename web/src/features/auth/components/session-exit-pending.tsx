import { BrandMark } from '@/features/settings/components/branding-media'
import { draftBrandUrl } from '@/features/settings/components/brand-assets'
import { useAuthLanguage } from './auth-language-context'
import './session-exit-pending.css'

export function SessionExitPending({
  name,
  logo,
}: {
  name: string
  logo?: string | null
}) {
  const { t } = useAuthLanguage()
  return (
    <div data-portal-signout className="portal-signout-frame">
      <div
        className="portal-signout-card"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        <div className="portal-signout-brand" aria-hidden="true">
          <span className="portal-brand-mark !size-11 !rounded-xl">
            <BrandMark src={draftBrandUrl('logo', undefined, logo)} />
          </span>
          <span className="truncate">{name}</span>
        </div>
        <div className="space-y-1.5">
          <p className="text-xl font-semibold tracking-tight">
            {t('Signing out\u2026', 'Sedang keluar\u2026')}
          </p>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {t(
              'Ending your session securely.',
              'Mengakhiri sesi Anda dengan aman.',
            )}
          </p>
        </div>
        <div className="portal-signout-track" aria-hidden="true">
          <span />
        </div>
      </div>
    </div>
  )
}
