import type { ReactNode } from 'react'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { PageActionLoadingLayout } from '@/components/shared/page-action-dock'

function Loading({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className="min-w-0">
      <div aria-hidden="true" className="min-w-0 space-y-4">
        {children}
      </div>
    </div>
  )
}

function Line({ className = 'h-4 w-28' }: { className?: string }) {
  return <Skeleton className={className} />
}

function Field({ helper = false }: { helper?: boolean }) {
  return (
    <div className="min-w-0 space-y-2">
      <Line className="h-3.5 w-28 max-w-full" />
      <Line className="h-10 w-full" />
      {helper && <Line className="h-3 w-2/3 max-w-full" />}
    </div>
  )
}

function ToggleRow({ border = false }: { border?: boolean }) {
  return (
    <div
      className={
        'flex min-w-0 items-start justify-between gap-4 ' +
        (border ? 'rounded-lg border p-3' : 'py-2')
      }
    >
      <div className="min-w-0 flex-1 space-y-2">
        <Line className="h-4 w-36 max-w-full" />
        <Line className="h-3 w-4/5 max-w-full" />
      </div>
      <Line className="h-5 w-9 shrink-0 rounded-full" />
    </div>
  )
}

function Panel({ children }: { children: ReactNode }) {
  return (
    <Card className="min-w-0 gap-0 settings-panel">
      <CardHeader className="gap-2 border-b bg-muted/30 pb-3">
        <Line className="h-5 w-40 max-w-full" />
        <Line className="h-3.5 w-72 max-w-full" />
      </CardHeader>
      <CardContent className="min-w-0 space-y-4 py-4">{children}</CardContent>
    </Card>
  )
}

function TabsPlaceholder({ count = 3 }: { count?: number }) {
  return (
    <div className="flex min-h-11 min-w-0 items-center gap-4 overflow-hidden border-b">
      {Array.from({ length: count }, (_, i) => (
        <Line key={i} className="h-4 w-20 min-w-0 shrink" />
      ))}
    </div>
  )
}

function ToolbarPlaceholder({ count = 2 }: { count?: number }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <Line className="h-11 min-w-0 flex-[1_1_12rem] sm:max-w-64" />
      {Array.from({ length: count }, (_, i) => (
        <Line
          key={i}
          className="h-11 min-w-0 flex-[1_1_6rem] sm:flex-none sm:w-28"
        />
      ))}
    </div>
  )
}

function RecordTable({ identity = false }: { identity?: boolean }) {
  const row =
    'grid min-w-0 grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,.9fr)_2rem] items-center gap-3 px-3'
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className={row + ' hidden min-h-10 border-b bg-muted/30 md:grid'}>
        {[0, 1, 2, 3].map((i) => (
          <Line key={i} className="h-3 w-20 max-w-full" />
        ))}
        <div />
      </div>
      {Array.from({ length: 5 }, (_, index) => (
        <div key={index} className="border-b last:border-b-0">
          <div className={row + ' hidden min-h-14 md:grid'}>
            <div className="flex min-w-0 items-center gap-2">
              {identity && <Line className="size-9 shrink-0 rounded-full" />}
              <div className="min-w-0 flex-1 space-y-2">
                <Line className="h-4 w-32 max-w-full" />
                <Line className="h-3 w-24 max-w-full" />
              </div>
            </div>
            {[0, 1, 2].map((i) => (
              <Line key={i} className="h-3.5 w-20 max-w-full" />
            ))}
            <Line className="size-7" />
          </div>
          <div className="flex min-h-16 min-w-0 items-center gap-3 p-3 md:hidden">
            {identity && <Line className="size-9 shrink-0 rounded-full" />}
            <div className="min-w-0 flex-1 space-y-2">
              <Line className="h-4 w-36 max-w-full" />
              <Line className="h-3 w-24 max-w-full" />
            </div>
            <Line className="size-7 shrink-0" />
          </div>
        </div>
      ))}
      <div className="flex min-h-12 items-center justify-end gap-2 px-3">
        {[0, 1, 2].map((i) => (
          <Line key={i} className="size-7" />
        ))}
      </div>
    </div>
  )
}

export function DirectoryLoadingSkeleton({
  label,
  filters,
  tabs,
  identity = false,
}: {
  label: string
  filters?: number
  tabs?: number
  identity?: boolean
}) {
  return (
    <Loading label={label}>
      {tabs !== undefined && <TabsPlaceholder count={tabs} />}
      {filters !== undefined && <ToolbarPlaceholder count={filters} />}
      <RecordTable identity={identity} />
    </Loading>
  )
}

export function TeamDetailLoadingSkeleton({ label }: { label: string }) {
  return (
    <Loading label={label}>
      <div className="space-y-4 border-b pb-4">
        <Line className="h-9 w-20" />
        <div className="flex min-w-0 items-center gap-3">
          <Line className="size-12 shrink-0 rounded-lg" />
          <div className="min-w-0 flex-1 space-y-2">
            <Line className="h-7 w-48 max-w-full" />
            <Line className="h-3.5 w-64 max-w-full" />
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <Line className="h-4 w-20" />
          <Line className="h-4 w-24" />
        </div>
      </div>
      <TabsPlaceholder count={3} />
      <ToolbarPlaceholder count={2} />
      <RecordTable identity />
    </Loading>
  )
}

export type SettingsLoadingVariant =
  'application' | 'security' | 'registration' | 'recovery' | 'operations'

export function SettingsLoadingSkeleton({
  label,
  variant,
  canManage,
}: {
  label: string
  variant: SettingsLoadingVariant
  canManage: boolean
}) {
  return (
    <PageActionLoadingLayout enabled={canManage}>
      <Loading label={label}>
        {variant === 'application' ? (
          <>
            <div className="grid items-stretch gap-4 lg:grid-cols-2">
              <Panel>
                <div className="flex items-center gap-3 rounded-lg border p-3">
                  <Line className="size-16 shrink-0" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <Line className="h-4 w-28 max-w-full" />
                    <Line className="h-9 w-24 max-w-full" />
                  </div>
                </div>
                <ToggleRow border />
                <Field />
                <Field />
                <Line className="h-3 w-4/5" />
              </Panel>
              <Panel>
                <Line className="aspect-[16/7] w-full rounded-lg" />
                <Field helper />
              </Panel>
            </div>
            <Panel>
              <div className="grid gap-4 lg:grid-cols-3">
                {[0, 1, 2].map((i) => (
                  <Field key={i} helper />
                ))}
              </div>
              <ToggleRow border />
            </Panel>
          </>
        ) : variant === 'security' ? (
          <>
            <Panel>
              <ToggleRow border />
              <div className="space-y-2 rounded-lg border p-3">
                <Line className="h-4 w-40 max-w-full" />
                <Line className="h-3 w-4/5" />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Line className="h-4 w-36 max-w-full" />
                <Line className="h-10 w-28" />
              </div>
              <Line className="h-12 w-full" />
            </Panel>
            <Panel>
              <ToggleRow />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field helper />
                <Field helper />
              </div>
              <ToggleRow />
            </Panel>
          </>
        ) : variant === 'operations' ? (
          <>
            <TabsPlaceholder />
            <Panel>
              <ToggleRow />
              <Field helper />
            </Panel>
          </>
        ) : (
          <Panel>
            <div className="divide-y">
              <ToggleRow />
              <ToggleRow />
            </div>
            {variant === 'registration' && (
              <div className="space-y-2 rounded-lg border p-3">
                <Line className="h-4 w-36" />
                <Line className="h-3 w-4/5" />
              </div>
            )}
          </Panel>
        )}
      </Loading>
    </PageActionLoadingLayout>
  )
}

export function AnalyticsLoadingSkeleton({
  label,
  chrome = false,
  module = false,
  teamScoped = false,
}: {
  label: string
  chrome?: boolean
  module?: boolean
  teamScoped?: boolean
}) {
  const chart = (
    <Card className="min-w-0 gap-0 py-0">
      <CardHeader className="gap-2 p-4">
        <Line className="h-5 w-32" />
        <Line className="h-3 w-52 max-w-full" />
      </CardHeader>
      <CardContent className="p-3">
        <Line className="h-44 w-full sm:h-52" />
        <Line className="mt-2 h-8 w-full" />
      </CardContent>
    </Card>
  )
  return (
    <Loading label={label}>
      {chrome && (
        <>
          <div className="space-y-2 border-b pb-4">
            {module && <Line className="h-8 w-36" />}
            <Line className="h-7 w-40" />
            <Line className="h-3.5 w-64 max-w-full" />
          </div>
          <Card className="min-w-0 gap-0 py-0">
            <CardContent className="grid grid-cols-2 gap-3 p-3 sm:flex sm:flex-wrap">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className={
                    'min-w-0 space-y-1.5 sm:min-w-40 ' +
                    (i === 2 ? 'col-span-2 sm:min-w-52' : '')
                  }
                >
                  <Line className="h-3 w-16" />
                  <Line className="h-(--portal-control-height-sm) w-full" />
                </div>
              ))}
            </CardContent>
          </Card>
        </>
      )}
      <div className="grid min-w-0 grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Card key={i} className="min-w-0 gap-0 py-0">
            <CardContent className="flex min-h-24 min-w-0 flex-col justify-center gap-2 p-3 sm:p-4">
              <Line className="h-3 w-24 max-w-full" />
              <Line className="h-7 w-16 max-w-full" />
              <Line className="h-3 w-4/5" />
            </CardContent>
          </Card>
        ))}
      </div>
      {module ? (
        <>
          {chart}
          <div className="grid min-w-0 gap-3 lg:grid-cols-2">
            {[0, 1].map((i) => (
              <Panel key={i}>
                {[0, 1, 2, 3].map((j) => (
                  <div
                    key={j}
                    className="flex items-center justify-between gap-3"
                  >
                    <Line className="h-4 w-24 max-w-full" />
                    <Line className="h-4 w-16 shrink-0" />
                  </div>
                ))}
              </Panel>
            ))}
          </div>
        </>
      ) : (
        <div className="grid min-w-0 gap-3 lg:grid-cols-3">
          <div
            className={
              teamScoped ? 'min-w-0 lg:col-span-3' : 'min-w-0 lg:col-span-2'
            }
          >
            {chart}
          </div>
          {!teamScoped && (
            <div className="order-3 lg:order-2">
              <Panel>
                {[0, 1, 2, 3].map((i) => (
                  <div
                    className="flex h-8 items-center justify-between gap-3"
                    key={i}
                  >
                    <Line className="h-4 w-20" />
                    <Line className="h-5 w-16" />
                  </div>
                ))}
              </Panel>
            </div>
          )}
          <div className="order-2 lg:order-3 lg:col-span-3">
            <Card className="min-w-0 gap-0 py-0">
              <CardHeader className="gap-2 p-4">
                <Line className="h-5 w-36 max-w-full" />
                <Line className="h-3 w-52 max-w-full" />
              </CardHeader>
              {[0, 1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className={
                    'grid min-w-0 grid-cols-[30%_32%_19%_19%] items-center border-t px-2 sm:px-4 ' +
                    (i === 0 ? 'min-h-10 bg-muted/40' : 'min-h-14')
                  }
                >
                  {[0, 1, 2, 3].map((j) => (
                    <div key={j} className="min-w-0 space-y-1 px-1">
                      <Line
                        className={j < 2 ? 'h-3 w-4/5' : 'h-3 w-10 max-w-full'}
                      />
                      {i > 0 && j === 1 && <Line className="h-2 w-4/5" />}
                    </div>
                  ))}
                </div>
              ))}
            </Card>
          </div>
        </div>
      )}
    </Loading>
  )
}

export function AccessRequestLoadingSkeleton({ label }: { label: string }) {
  return (
    <Loading label={label}>
      <div className="min-w-0 space-y-3 rounded-lg border bg-card p-4">
        <Line className="h-5 w-40 max-w-full" />
        <Line className="h-3 w-56 max-w-full" />
        <Field />
        <div className="space-y-2">
          <Line className="h-3.5 w-24" />
          <Line className="h-16 w-full" />
        </div>
        <Line className="h-11 w-28" />
      </div>
    </Loading>
  )
}
