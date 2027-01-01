import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  requestPortalInstall,
  usePortalInstallAvailable,
} from '@/lib/portal-pwa'

/** No prompt until the browser supplies a native event and the user chooses it. */
export function PortalInstallAction({
  t,
}: {
  t: (en: string, id: string) => string
}) {
  const available = usePortalInstallAvailable()
  if (!available) return null
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4">
      <div className="min-w-0 space-y-1">
        <p className="font-medium">{t('Install Portal', 'Pasang Portal')}</p>
        <p className="text-sm text-muted-foreground">
          {t(
            'Open Portal from your device like an app.',
            'Buka Portal dari perangkat seperti aplikasi.',
          )}
        </p>
      </div>
      <Button type="button" onClick={() => void requestPortalInstall()}>
        <Download aria-hidden="true" />
        {t('Install app', 'Pasang aplikasi')}
      </Button>
    </div>
  )
}
