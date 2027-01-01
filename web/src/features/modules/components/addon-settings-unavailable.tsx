import { Link } from '@tanstack/react-router'
import { PageHeader } from '@/components/shared/page-header'
import { Button } from '@/components/ui/button'
import { useAuthLanguage } from '@/features/auth'
import { useCanOpenModules } from '../use-can-open-modules'
import { validateModuleDirectorySearch } from '@/features/access-management/directory-filter-state'

export function AddonSettingsUnavailable({ title }: { title: string }) {
  const { t } = useAuthLanguage()
  const canViewModules = useCanOpenModules()
  return (
    <div className="space-y-4">
      <PageHeader title={title} />
      <div
        role="status"
        className="space-y-3 rounded-lg border bg-muted/40 p-4 text-sm"
      >
        <p className="font-medium">
          {t('Settings unavailable', 'Pengaturan tidak tersedia')}
        </p>
        <p className="text-muted-foreground">
          {t(
            'Settings are available only while this module is active and available.',
            'Pengaturan hanya tersedia ketika modul aktif dan tersedia.',
          )}
        </p>
        <Button variant="outline" asChild>
          {canViewModules ? (
            <Link to="/modules" search={validateModuleDirectorySearch({})}>
              {t('Open Modules', 'Buka Modul')}
            </Link>
          ) : (
            <Link to="/dashboard">
              {t('Back to dashboard', 'Kembali ke dasbor')}
            </Link>
          )}
        </Button>
      </div>
    </div>
  )
}
