import type { ReactNode } from 'react'
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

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

function Panel({
  children,
  footer = false,
}: {
  children: ReactNode
  footer?: boolean
}) {
  return (
    <Card className="min-w-0 gap-0 settings-panel">
      <CardHeader className="gap-2 border-b bg-muted/30 pb-3">
        <Line className="h-5 w-40 max-w-full" />
        <Line className="h-3.5 w-72 max-w-full" />
      </CardHeader>
      <CardContent className="min-w-0 space-y-4 py-4">{children}</CardContent>
      {footer && (
        <CardFooter className="flex flex-wrap justify-between gap-3">
          <Line className="h-3 w-36 max-w-full" />
          <div className="flex min-w-0 flex-wrap gap-2">
            <Line className="h-10 w-20" />
            <Line className="h-10 w-28" />
          </div>
        </CardFooter>
      )}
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
          <Panel footer={canManage}>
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
          <Panel footer={canManage}>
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
          <Panel footer={canManage}>
            <ToggleRow />
            <Field helper />
          </Panel>
        </>
      ) : (
        <Panel footer={canManage}>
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
  )
}

export function AnalyticsLoadingSkeleton({
  label,
  chrome = false,
}: {
  label: string
  chrome?: boolean
}) {
  return (
    <Loading label={label}>
      {chrome && (
        <>
          <div className="space-y-2">
            <Line className="h-7 w-40" />
            <Line className="h-3.5 w-64 max-w-full" />
          </div>
          <ToolbarPlaceholder count={2} />
        </>
      )}
      <div className="grid min-w-0 gap-3 lg:grid-cols-3">
        <div className="order-1 grid min-w-0 grid-cols-2 gap-2 lg:order-2 lg:grid-cols-1 lg:gap-3">
          {[0, 1, 2].map((i) => (
            <Card
              key={i}
              className={
                'gap-0 py-0 ' + (i === 2 ? 'col-span-2 lg:col-span-1' : '')
              }
            >
              <CardContent className="flex min-h-20 min-w-0 flex-col justify-center gap-2 p-3">
                <div className="flex items-start justify-between gap-2">
                  <Line className="h-3 w-16 max-w-full" />
                  <Line className="h-6 w-12 max-w-full" />
                </div>
                <Line className="h-3 w-3/4" />
              </CardContent>
            </Card>
          ))}
        </div>
        <Card className="order-2 min-w-0 gap-0 py-0 lg:order-1 lg:col-span-2">
          <CardHeader className="gap-2 p-4">
            <Line className="h-5 w-32" />
            <Line className="h-3 w-52 max-w-full" />
            <Line className="h-8 w-24" />
          </CardHeader>
          <CardContent className="p-3">
            <div className="min-h-40 rounded-md border border-dashed p-4 sm:min-h-48">
              <Line className="h-full min-h-32 w-full opacity-60" />
            </div>
          </CardContent>
        </Card>
      </div>
      <div className="grid min-w-0 gap-3 lg:grid-cols-2">
        {[0, 1].map((i) => (
          <Panel key={i}>
            {[0, 1, 2].map((j) => (
              <div key={j} className="flex items-center justify-between gap-3">
                <Line className="h-4 w-24 max-w-full" />
                <Line className="h-4 w-16 shrink-0" />
              </div>
            ))}
          </Panel>
        ))}
      </div>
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
