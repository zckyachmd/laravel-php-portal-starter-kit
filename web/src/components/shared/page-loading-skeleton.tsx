import type { ReactNode } from 'react'
import {
  DataCellSkeleton,
  type DataCellSkeletonShape,
} from './data-cell-skeleton'
import { cn } from '@/lib/utils'
import { PolicyColumns } from './policy-columns'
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
      <Line className="h-(--portal-control-height) w-full" />
      {helper && <Line className="h-3 w-2/3 max-w-full" />}
    </div>
  )
}

function ToggleRow({
  border = false,
  multiline = false,
}: {
  border?: boolean
  multiline?: boolean
}) {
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
        {multiline && <Line className="h-3 w-2/3 max-w-full sm:hidden" />}
      </div>
      <Line className="h-5 w-9 shrink-0 rounded-full" />
    </div>
  )
}

function Panel({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <Card className={cn('min-w-0 gap-0 py-0', className)}>
      <CardHeader variant="section" className="gap-2">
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

function ToolbarPlaceholder({
  count = 2,
  mobileOrder = true,
  actions = 0,
}: {
  count?: number
  mobileOrder?: boolean
  actions?: number
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <Line className="h-(--portal-control-height-sm) min-w-0 flex-[1_1_16rem] sm:max-w-64" />
      {Array.from({ length: count }, (_, i) => (
        <Line
          key={i}
          className="h-(--portal-control-height-sm) min-w-0 flex-[1_1_8rem] max-[359px]:basis-full sm:flex-none sm:w-28"
        />
      ))}
      {mobileOrder && <Line className="h-11 w-24 md:hidden" />}
      {actions > 0 && (
        <div className="flex min-w-0 basis-full items-center gap-2 sm:ml-auto sm:basis-auto">
          {Array.from({ length: actions }, (_, i) => (
            <Line key={i} className="h-10 w-24 max-w-full" />
          ))}
        </div>
      )}
    </div>
  )
}

type DirectoryVariant =
  | 'records'
  | 'roles'
  | 'team-roles'
  | 'teams'
  | 'invitations'
  | 'members'
  | 'requests'
  | 'modules'
  | 'logs-activity'
  | 'logs-audit'

const directoryShapes: Record<
  DirectoryVariant,
  readonly DataCellSkeletonShape[]
> = {
  records: ['person', 'badge', 'date', 'badge', 'action'],
  roles: ['title', 'count', 'badge', 'action'],
  'team-roles': ['title', 'title', 'count', 'count', 'badge', 'action'],
  teams: ['mark', 'count', 'count', 'badge', 'date', 'action'],
  invitations: ['person', 'text', 'title', 'badge', 'date', 'action'],
  members: ['person', 'badge', 'badge', 'date', 'action'],
  requests: ['person', 'badge', 'text', 'date', 'action'],
  modules: ['mark', 'text', 'badge', 'text', 'action'],
  'logs-activity': ['date', 'title', 'text', 'text', 'badge'],
  'logs-audit': ['date', 'text', 'text', 'text', 'text', 'text'],
}

function RecordTable({
  variant = 'records',
  scoped = false,
}: {
  variant?: DirectoryVariant
  scoped?: boolean
}) {
  const shapes =
    variant === 'logs-audit' && scoped
      ? directoryShapes[variant].slice(0, 5)
      : directoryShapes[variant]
  const log = variant.startsWith('logs-')
  const modules = variant === 'modules'
  const grid = {
    gridTemplateColumns: shapes
      .map((shape, index) =>
        shape === 'action'
          ? '2.75rem'
          : index === 0
            ? 'minmax(0,1.7fr)'
            : 'minmax(0,1fr)',
      )
      .join(' '),
  }
  const row = 'grid min-w-0 items-center gap-3 px-3'
  return (
    <div
      data-skeleton-directory={variant}
      className="overflow-hidden rounded-xl border bg-card"
    >
      <div
        style={grid}
        className={row + ' hidden min-h-10 border-b bg-muted/30 md:grid'}
      >
        {shapes.map((shape, i) => (
          <Line
            key={i}
            className={shape === 'action' ? 'h-3 w-8' : 'h-3 w-20 max-w-full'}
          />
        ))}
      </div>
      {Array.from({ length: 5 }, (_, index) => (
        <div key={index} className="border-b last:border-b-0">
          <div style={grid} className={row + ' hidden min-h-14 md:grid'}>
            {shapes.map((shape, i) => (
              <DataCellSkeleton key={i} shape={shape} />
            ))}
          </div>
          <div className="min-w-0 p-3 md:hidden">
            <div className="flex min-h-11 min-w-0 items-center gap-2">
              <div className="min-w-0 flex-1">
                <DataCellSkeleton shape={log ? 'context' : shapes[0]} mobile />
              </div>
              {variant === 'logs-activity' && (
                <DataCellSkeleton shape="badge" />
              )}
              {!log && <Line className="size-9 shrink-0" />}
            </div>
            {modules ? (
              <div className="mt-3 grid grid-cols-2 gap-3 min-[390px]:grid-cols-3">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="min-w-0 space-y-1">
                    <Line className="h-3 w-16 max-w-full" />
                    <Line className="h-3 w-20 max-w-full" />
                  </div>
                ))}
              </div>
            ) : (
              !log && (
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {variant === 'team-roles' && <Line className="h-3 w-24" />}
                  <Line className="h-4 w-16 rounded-full" />
                </div>
              )
            )}
          </div>
        </div>
      ))}
      <div className="flex min-h-12 items-center gap-2 px-3">
        <Line className="h-3 w-28 max-w-full" />
        {!modules && (
          <div className="ml-auto flex gap-2">
            {[0, 1, 2].map((i) => (
              <Line key={i} className="size-7" />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export function DirectoryLoadingSkeleton({
  label,
  filters,
  tabs,
  variant = 'records',
  overview = false,
  scoped = false,
}: {
  label: string
  filters?: number
  tabs?: number
  /** Deprecated: callers should select the real surface variant. */
  identity?: boolean
  variant?: DirectoryVariant
  overview?: boolean
  scoped?: boolean
}) {
  return (
    <Loading label={label}>
      {tabs !== undefined && <TabsPlaceholder count={tabs} />}
      {overview && (
        <div className="min-w-0 space-y-2">
          <Line className="h-4 w-36" />
          <div
            className={cn(
              'grid grid-cols-2 gap-2',
              variant === 'logs-activity' ? 'lg:grid-cols-5' : 'sm:grid-cols-3',
            )}
          >
            {Array.from(
              { length: variant === 'logs-activity' ? 5 : 3 },
              (_, i) => (
                <div
                  key={i}
                  className={cn(
                    'flex min-h-11 min-w-0 items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2 lg:min-h-20 lg:flex-col lg:items-start lg:justify-center',
                    variant === 'logs-audit' &&
                      'sm:min-h-20 sm:flex-col sm:items-start sm:justify-center',
                    i === 0 && 'col-span-2 bg-muted/35 lg:col-span-1',
                    i === 0 && variant === 'logs-audit' && 'sm:col-span-1',
                  )}
                >
                  <Line className="h-3 w-20 max-w-full" />
                  <Line className="h-6 w-9 shrink-0" />
                </div>
              ),
            )}
          </div>
        </div>
      )}
      {filters !== undefined && (
        <ToolbarPlaceholder
          count={filters}
          actions={variant.startsWith('logs-') ? 1 : 0}
        />
      )}
      <RecordTable variant={variant} scoped={scoped} />
    </Loading>
  )
}

export function TeamDetailLoadingSkeleton({
  label,
  tab = 'members',
  hasBack = false,
}: {
  label: string
  tab?: string
  hasBack?: boolean
}) {
  const variant: DirectoryVariant =
    tab === 'invitations'
      ? 'invitations'
      : tab === 'requests'
        ? 'requests'
        : tab === 'activity'
          ? 'logs-activity'
          : tab === 'audit'
            ? 'logs-audit'
            : 'members'
  return (
    <Loading label={label}>
      <div className="min-w-0 space-y-3 border-b pb-4">
        {hasBack && <Line className="h-11 w-24" />}
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-5 gap-y-3">
          <div className="min-w-0 flex-1 basis-56 space-y-2">
            <Line className="h-8 w-48 max-w-full" />
            <Line className="h-3.5 w-64 max-w-full" />
            <div className="flex flex-wrap gap-3">
              <Line className="h-5 w-16 rounded-full" />
              <Line className="h-4 w-20" />
              <Line className="h-4 w-24" />
            </div>
          </div>
        </div>
      </div>
      <TabsPlaceholder count={4} />
      {variant !== 'requests' && (
        <ToolbarPlaceholder count={2} mobileOrder={variant !== 'members'} />
      )}
      <RecordTable variant={variant} scoped />
    </Loading>
  )
}

export function InspectorIdentityLoading() {
  return (
    <div aria-hidden="true" className="min-w-0">
      <DataCellSkeleton shape="person" />
    </div>
  )
}

export function InspectorLoadingSkeleton({
  label,
  member = false,
}: {
  label: string
  member?: boolean
}) {
  return (
    <Loading label={label}>
      {!member && <TabsPlaceholder count={3} />}
      <div className="space-y-2">
        <Line className="h-4 w-32" />
        <div className="divide-y rounded-xl border bg-card">
          {Array.from({ length: member ? 7 : 4 }, (_, i) => (
            <div
              key={i}
              className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] items-center gap-3 p-3"
            >
              <Line className="h-4 w-24 max-w-full" />
              <DataCellSkeleton shape={i === 0 ? 'badge' : 'text'} />
            </div>
          ))}
        </div>
      </div>
      {member && (
        <div className="space-y-2">
          <Line className="h-4 w-36" />
          <div className="rounded-xl border bg-card p-3">
            <Line className="h-4 w-28" />
          </div>
        </div>
      )}
    </Loading>
  )
}

export type SettingsLoadingVariant =
  'application' | 'security' | 'registration' | 'recovery' | 'operations'

export function SettingsLoadingSkeleton({
  label,
  variant,
  canManage,
  operationsTab = 'analytics',
}: {
  label: string
  variant: SettingsLoadingVariant
  canManage: boolean
  operationsTab?: 'analytics' | 'exports' | 'logs'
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
            <div className="flex min-w-0 items-center gap-3 border-b py-1">
              <Line className="hidden h-4 w-28 sm:block" />
              <div className="flex min-w-0 flex-1 items-center gap-1 sm:flex-none">
                {[0, 1, 2, 3].map((i) => (
                  <Line
                    key={i}
                    className="h-11 min-w-0 flex-1 sm:h-9 sm:w-20 sm:flex-none"
                  />
                ))}
              </div>
            </div>
            <PolicyColumns
              left={
                <>
                  <Panel>
                    <ToggleRow multiline />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Line className="h-4 w-36 max-w-full" />
                      {canManage && <Line className="h-10 w-28" />}
                    </div>
                    <Line className="h-12 w-full" />
                  </Panel>
                  <Panel>
                    <Field helper />
                    <Line className="h-4 w-32" />
                    <div className="grid grid-cols-2 gap-1">
                      {[0, 1, 2, 3].map((i) => (
                        <div
                          key={i}
                          className="flex min-h-11 items-center gap-2"
                        >
                          <Line className="size-4 shrink-0" />
                          <Line className="h-4 w-28 max-w-full" />
                        </div>
                      ))}
                    </div>
                    <ToggleRow />
                  </Panel>
                </>
              }
              right={
                <>
                  <Panel>
                    <ToggleRow />
                    <ToggleRow />
                    <Field />
                    <div className="grid grid-cols-2 gap-3">
                      <Field />
                      <Field />
                    </div>
                    <Line className="h-3 w-4/5" />
                    <div className="rounded-lg border bg-muted/25 p-3 space-y-2">
                      <Field helper />
                    </div>
                  </Panel>
                  <Panel>
                    <ToggleRow multiline />
                  </Panel>
                </>
              }
            />
          </>
        ) : variant === 'operations' ? (
          <>
            <TabsPlaceholder />
            <Panel>
              {operationsTab === 'logs' ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field helper />
                  <Field helper />
                </div>
              ) : (
                <>
                  <ToggleRow />
                  <Field helper />
                </>
              )}
              {canManage && <Line className="h-3 w-48 max-w-full" />}
            </Panel>
          </>
        ) : (
          <PolicyColumns
            left={
              <Panel>
                <div className="divide-y">
                  <ToggleRow />
                  <ToggleRow />
                </div>
                <Line className="h-3 w-48 max-w-full" />
              </Panel>
            }
            right={
              variant === 'registration' ? (
                <Panel>
                  <Line className="h-4 w-3/5" />
                  <Line className="h-4 w-4/5" />
                  <Line className="h-9 w-28" />
                </Panel>
              ) : (
                <Panel>
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="space-y-2">
                      <Line className="h-4 w-32 max-w-full" />
                      <Line className="h-3 w-full" />
                    </div>
                  ))}
                </Panel>
              )
            }
          />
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
          <div className="space-y-3 border-b pb-4">
            {module && <Line className="h-11 w-36" />}
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
              <Line className="h-8 w-40" />
              <Line className="h-5 w-24 rounded-full" />
            </div>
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
              <Card key={i} className="min-w-0 gap-0 py-0">
                <CardHeader className="gap-2 p-4">
                  <Line className="h-5 w-40 max-w-full" />
                  <Line className="h-3 w-52 max-w-full" />
                </CardHeader>
                <CardContent className="p-0">
                  {[0, 1, 2, 3].map((j) => (
                    <div key={j} className="space-y-2 border-t px-4 py-3">
                      <div className="flex min-w-0 items-center justify-between gap-3">
                        <Line className="h-4 w-24 max-w-full" />
                        <Line className="h-4 w-16 shrink-0" />
                      </div>
                      {i === 0 && <Line className="h-2 w-full" />}
                    </div>
                  ))}
                </CardContent>
              </Card>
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
              <Card className="min-w-0 gap-0 py-0">
                <CardHeader className="gap-2 p-4">
                  <Line className="h-5 w-32 max-w-full" />
                  <Line className="h-3 w-40 max-w-full" />
                </CardHeader>
                <CardContent className="p-0">
                  {[0, 1, 2, 3].map((i) => (
                    <div
                      className="flex min-h-14 min-w-0 flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5"
                      key={i}
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <Line className="h-4 w-20 max-w-full" />
                        <Line className="h-3 w-24 max-w-full" />
                      </div>
                      <Line className="h-5 w-16 shrink-0" />
                    </div>
                  ))}
                </CardContent>
              </Card>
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
