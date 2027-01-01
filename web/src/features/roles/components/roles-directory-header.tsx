import { ChevronDown, Plus, ShieldCheck, UsersRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  DropdownMenu,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  RowActionMenuContent,
  RowActionMenuItem,
} from '@/components/shared/action-menu'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { AccessPageHeader } from '@/features/access-management/components/access-presentation'
import { useAuthLanguage } from '@/features/auth'
import type { RolesTab } from '@/features/access-management/route-state'

export function RolesDirectoryHeader({
  tab,
  appVisible,
  teamVisible,
  appCreate,
  appCreatePending = false,
  teamCreate,
  onTabChange,
  onCreate,
}: {
  tab: RolesTab
  appVisible: boolean
  teamVisible: boolean
  appCreate: boolean
  appCreatePending?: boolean
  teamCreate: boolean
  onTabChange: (value: RolesTab) => void
  onCreate: (kind: RolesTab) => void
}) {
  const { t } = useAuthLanguage()
  return (
    <>
      <AccessPageHeader
        title={t('Roles', 'Peran')}
        description={t(
          'Define application and team permissions.',
          'Tentukan izin aplikasi dan tim.',
        )}
        actions={
          appCreate && teamCreate ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button className="min-h-11 whitespace-nowrap">
                  <Plus aria-hidden />
                  {t('Create role', 'Buat peran')}
                  <ChevronDown aria-hidden className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <RowActionMenuContent>
                <RowActionMenuItem
                  label={t('Application role', 'Peran aplikasi')}
                  className="min-h-11 gap-2"
                  onSelect={() => onCreate('application')}
                >
                  <ShieldCheck aria-hidden />
                </RowActionMenuItem>
                <RowActionMenuItem
                  label={t('Team role', 'Peran tim')}
                  className="min-h-11 gap-2"
                  onSelect={() => onCreate('team')}
                >
                  <UsersRound aria-hidden />
                </RowActionMenuItem>
              </RowActionMenuContent>
            </DropdownMenu>
          ) : appCreate || teamCreate ? (
            <Button
              className="min-h-11 whitespace-normal"
              onClick={() => onCreate(appCreate ? 'application' : 'team')}
            >
              <Plus aria-hidden />
              {appCreate
                ? t('Create application role', 'Buat peran aplikasi')
                : t('Create team role', 'Buat peran tim')}
            </Button>
          ) : appCreatePending ? (
            <Skeleton aria-hidden="true" className="h-11 w-48" />
          ) : null
        }
      />
      {appVisible && teamVisible && (
        <Tabs
          value={tab}
          onValueChange={(next) => {
            if (next === 'application' || next === 'team') onTabChange(next)
          }}
        >
          <div className="border-b">
            <TabsList variant="line" className="min-h-11 w-max justify-start">
              <TabsTrigger value="application" className="flex-none px-4">
                {t('Application', 'Aplikasi')}
              </TabsTrigger>
              <TabsTrigger value="team" className="flex-none px-4">
                {t('Team roles', 'Peran tim')}
              </TabsTrigger>
            </TabsList>
          </div>
        </Tabs>
      )}
    </>
  )
}
