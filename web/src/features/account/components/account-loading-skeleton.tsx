import type { ReactNode } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import { PageActionLoadingLayout } from '@/components/shared/page-action-dock'
import { StickyActionLoadingLayout } from '@/components/shared/sticky-action-dock'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { PreferenceCardHeader } from './preference-card-header'
import { useAuthLanguage } from '@/features/auth/components/auth-language-context'
import './account-loading-skeleton.css'

export type AccountLoadingVariant =
  | 'profile'
  | 'profile-edit'
  | 'preferences'
  | 'security-overview'
  | 'security-methods'
  | 'security-sessions'
  | 'security-status'
  | 'authenticator'
  | 'passkey'

function Bar({ className = '' }: { className?: string }) {
  return (
    <Skeleton
      className={'account-loading-bar motion-reduce:animate-none ' + className}
    />
  )
}

function Heading({ description = true }: { description?: boolean }) {
  return (
    <CardHeader className="gap-2">
      <Bar className="h-4 w-32 max-w-full" />
      {description && <Bar className="h-3 w-4/5 max-w-72" />}
    </CardHeader>
  )
}

function Panel({
  children,
  description = true,
}: {
  children: ReactNode
  description?: boolean
}) {
  return (
    <Card className="account-form-panel min-w-0">
      <Heading description={description} />
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  )
}

function FormField({ help = false }: { help?: boolean }) {
  return (
    <div className="space-y-2">
      <Bar className="h-3.5 w-24" />
      <Bar className="h-(--portal-control-height) w-full" />
      {help && <Bar className="h-3 w-3/4" />}
    </div>
  )
}

function Actions() {
  return (
    <div className="border-t pt-4 space-y-2">
      <div className="account-action-row">
        <Bar className="h-10 w-full sm:w-20" />
        <Bar className="h-10 w-full sm:w-32" />
      </div>
    </div>
  )
}

function Profile() {
  return (
    <Card className="gap-0 py-0 shadow-sm">
      <Bar className="h-28 sm:h-44 rounded-none w-full" />
      <div className="account-profile-identity grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 sm:gap-x-5 sm:grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-y-4 px-4 pb-5 sm:px-7 sm:pb-6">
        <Bar className="-mt-8 sm:-mt-11 size-19 sm:size-25 max-[359px]:size-[4.25rem] rounded-full border-4 border-card shadow-lg" />
        <div className="min-w-0 pt-3 sm:pt-4 space-y-1">
          <Bar className="h-6 w-40 max-w-full sm:h-7" />
          <Bar className="h-3 w-24 max-w-full" />
        </div>
        <Bar className="col-span-2 h-11 w-full sm:col-span-1 sm:h-(--portal-control-height) sm:w-28 sm:justify-self-end sm:mt-4" />
      </div>
    </Card>
  )
}

function ProfileEdit() {
  return (
    <div className="min-w-0 space-y-4">
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
        <Panel description={false}>
          {[0, 1, 2].map((i) => (
            <FormField key={i} help={i !== 0} />
          ))}
        </Panel>
        <Panel description={false}>
          <div className="overflow-hidden rounded-lg border">
            <Bar className="h-24 w-full rounded-none sm:h-28" />
            <div className="flex min-w-0 flex-wrap items-center gap-3 p-3">
              <Bar className="size-14 shrink-0 rounded-full" />
              <div className="min-w-0 flex-1 space-y-2">
                <Bar className="h-4 w-32 max-w-full" />
                <Bar className="h-3 w-24 max-w-full" />
              </div>
              <Bar className="h-10 w-24 max-w-full" />
            </div>
          </div>
          <Bar className="h-3.5 w-24" />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Bar key={i} className="h-16 rounded-lg" />
            ))}
          </div>
          <div className="space-y-2 rounded-lg border p-3">
            <Bar className="h-4 w-32 max-w-full" />
            <Bar className="h-10 w-28 max-w-full" />
          </div>
        </Panel>
      </div>
    </div>
  )
}

function Preferences() {
  const { t } = useAuthLanguage()
  return (
    <div className="space-y-4 min-w-0">
      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] items-stretch">
        <Card className="account-form-panel account-preferences-pair min-w-0 h-full">
          <PreferenceCardHeader kind="appearance" pending />
          <CardContent>
            <div className="grid grid-cols-1 min-[360px]:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3 gap-2 sm:gap-3">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="relative grid grid-cols-[minmax(0,5.5rem)_minmax(0,1fr)] min-[360px]:grid-cols-1 lg:grid-cols-[minmax(0,5.5rem)_minmax(0,1fr)] xl:grid-cols-1 items-center min-w-0 gap-2 rounded-lg border p-2 sm:p-3"
                >
                  <Bar className="col-start-1 row-start-1 aspect-video w-full min-w-0 rounded-md sm:aspect-[16/7]" />
                  <div className="col-start-2 row-start-1 flex min-w-0 items-center justify-between gap-1 min-[360px]:col-start-1 min-[360px]:row-start-2 lg:col-start-2 lg:row-start-1 xl:col-start-1 xl:row-start-2">
                    <Bar className="h-4 w-3/5" />
                    <Bar className="size-4 shrink-0 rounded-full" />
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              {t(
                'System follows your device appearance automatically.',
                'Sistem mengikuti tampilan perangkat secara otomatis.',
              )}
            </p>
          </CardContent>
        </Card>
        <Card className="account-form-panel account-preferences-pair min-w-0 h-full">
          <PreferenceCardHeader kind="locale" pending />
          <CardContent className="grid min-w-0 gap-4">
            <div className="space-y-2 min-w-0">
              <p className="text-sm font-medium">{t('Language', 'Bahasa')}</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                {[0, 1].map((i) => (
                  <div
                    key={i}
                    className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg border px-3 py-2"
                  >
                    <Bar className="h-[18px] w-[27px] shrink-0 rounded-sm" />
                    <Bar className="h-4 w-28 max-w-full" />
                  </div>
                ))}
              </div>
            </div>
            <div className="min-w-0 space-y-2">
              <p className="text-sm font-medium">
                {t('Timezone', 'Zona waktu')}
              </p>
              <Bar className="h-11 w-full" />
            </div>
          </CardContent>
        </Card>
      </div>
      <Card className="account-form-panel min-w-0">
        <PreferenceCardHeader kind="notifications" pending />
        <CardContent className="flex min-w-0 flex-col gap-4">
          <div className="min-w-0 space-y-1">
            <Bar className="h-4 w-32" />
            <Bar className="h-3 w-4/5" />
            <div className="mt-1 divide-y divide-border">
              {[0, 1].map((i) => (
                <div
                  key={i}
                  className="flex min-h-[4.25rem] min-w-0 items-center gap-3 py-3"
                >
                  <Bar className="size-9 shrink-0 rounded-lg" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <Bar className="h-4 w-32 max-w-full" />
                    <Bar className="h-3 w-full" />
                    <Bar className="h-3 w-3/5" />
                  </div>
                  <Bar className="h-4 w-12 shrink-0" />
                </div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

function MethodRow() {
  return (
    <div className="py-4 first:pt-0 last:pb-0 min-w-0 flex items-start gap-3">
      <Bar className="size-10 shrink-0 rounded-lg" />
      <div className="min-w-0 flex-1 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1 space-y-2 sm:basis-44">
          <div className="flex gap-2 items-center">
            <Bar className="h-4 w-24" />
            <Bar className="h-4 w-12 rounded-full" />
          </div>
          <Bar className="h-3 w-full" />
          <Bar className="h-3 w-2/3" />
        </div>
        <Bar className="h-9 w-full sm:w-24" />
      </div>
    </div>
  )
}

function SecurityMethods() {
  return (
    <Card className="min-w-0">
      <Heading />
      <CardContent className="divide-y border-t pt-4">
        {[0, 1, 2].map((i) => (
          <MethodRow key={i} />
        ))}
      </CardContent>
    </Card>
  )
}

function SecuritySessions() {
  return (
    <Card className="min-w-0">
      <Heading />
      <CardContent className="space-y-4 border-t pt-4">
        <div className="rounded-lg border bg-muted/40 p-3 space-y-3">
          <div className="flex gap-3 items-center">
            <Bar className="size-9 rounded-lg shrink-0" />
            <div className="flex-1 space-y-2">
              <Bar className="h-4 w-28 max-w-full" />
              <Bar className="h-3 w-20" />
            </div>
          </div>
          <Bar className="h-3 w-4/5" />
          <Bar className="h-3 w-2/3" />
        </div>
        <Bar className="h-3 w-2/3" />
      </CardContent>
    </Card>
  )
}

function Authenticator() {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-2 sm:gap-3 border-b pb-4">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="flex flex-col sm:flex-row items-center gap-2 border-b-2 pb-2"
          >
            <Bar className="size-7 rounded-full shrink-0" />
            <Bar className="h-3 w-20 max-w-full" />
          </div>
        ))}
      </div>
      <Bar className="h-5 w-36" />
      <Bar className="h-3 w-4/5" />
      <FormField help />
      <Actions />
    </div>
  )
}

export function AccountLoadingSkeleton({
  variant,
  showDock = true,
}: {
  variant: AccountLoadingVariant
  showDock?: boolean
}) {
  switch (variant) {
    case 'profile':
      return <Profile />
    case 'profile-edit':
      return (
        <PageActionLoadingLayout enabled={showDock}>
          <ProfileEdit />
        </PageActionLoadingLayout>
      )
    case 'preferences':
      return (
        <StickyActionLoadingLayout label="Preferences" enabled={showDock}>
          <Preferences />
        </StickyActionLoadingLayout>
      )
    case 'security-overview':
      return (
        <div className="min-w-0 space-y-4">
          <AccountLoadingSkeleton variant="security-status" />
          <div className="grid lg:grid-cols-[minmax(0,1.45fr)_minmax(300px,1fr)] items-start gap-4 sm:gap-5">
            <SecurityMethods />
            <SecuritySessions />
          </div>
        </div>
      )
    case 'security-methods':
      return <SecurityMethods />
    case 'security-sessions':
      return <SecuritySessions />
    case 'security-status':
      return (
        <div className="rounded-xl border p-4 flex gap-3 min-w-0">
          <Bar className="size-5 shrink-0" />
          <div className="flex-1 space-y-2">
            <Bar className="h-4 w-56 max-w-full" />
            <Bar className="h-3 w-4/5" />
          </div>
        </div>
      )
    case 'authenticator':
      return <Authenticator />
    case 'passkey':
      return (
        <Panel>
          <FormField />
          <Actions />
        </Panel>
      )
  }
}
