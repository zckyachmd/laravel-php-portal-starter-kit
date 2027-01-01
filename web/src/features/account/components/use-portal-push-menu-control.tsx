import { useContext } from 'react'
import { Bell } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuthLanguage } from '@/features/auth'
import { PushContext } from './portal-push-context'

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
