import type { ReactNode } from 'react'
import {
  DataCellSkeleton,
  type DataCellSkeletonShape,
} from './data-cell-skeleton'
import { cn } from '@/lib/utils'
import { PageHeaderLoading } from './page-header'
import { PolicyColumns } from './policy-columns'
import { Card, CardAction, CardContent, CardHeader } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { StickyActionLoadingLayout } from '@/components/shared/sticky-action-dock'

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
  descriptionWrap = false,
  contentClassName,
}: {
  children: ReactNode
  className?: string
  descriptionWrap?: boolean
  contentClassName?: string
}) {
  return (
    <Card className={cn('min-w-0 gap-0 py-0', className)}>
      <CardHeader variant="section" className="gap-2">
        <Line className="h-5 w-40 max-w-full" />
        <Line className="h-3.5 w-72 max-w-full" />
        {descriptionWrap && (
          <Line className="h-3.5 w-40 max-w-full sm:hidden" />
        )}
      </CardHeader>
      <CardContent className={cn('min-w-0 space-y-4 py-4', contentClassName)}>
        {children}
      </CardContent>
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
  | 'announcements'
  | 'mail-delivery'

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
  announcements: ['title', 'badge', 'badge', 'date', 'action'],
  'mail-delivery': ['title', 'text', 'text', 'badge', 'count', 'date'],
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
  const mail = variant === 'mail-delivery'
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
              {!log && !mail && <Line className="size-9 shrink-0" />}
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
      <PageHeaderLoading actions back={hasBack} meta leading />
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
    <StickyActionLoadingLayout label={label} enabled={canManage}>
      <Loading label={label}>
        {variant === 'application' ? (
          <>
            <Panel descriptionWrap contentClassName="p-4 sm:p-6">
              <div className="grid min-w-0 items-stretch gap-4 xl:grid-cols-2">
                <div className="min-w-0 space-y-4">
                  <div className="flex min-w-0 flex-col items-stretch justify-between gap-3 rounded-lg border p-3 sm:flex-row sm:items-center">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <Line className="size-11 shrink-0" />
                      <div className="min-w-0 flex-1 space-y-1">
                        <Line className="h-4 w-28 max-w-full" />
                        <Line className="h-3 w-24 max-w-full" />
                        <Line className="h-3 w-32 max-w-full" />
                      </div>
                    </div>
                    <Line className="h-11 w-full sm:h-9 sm:w-24" />
                  </div>
                  <ToggleRow multiline />
                  <Field />
                  <Field />
                  <div className="space-y-1">
                    <Line className="h-3 w-full" />
                    <Line className="h-3 w-4/5 sm:hidden" />
                    <Line className="h-3 w-2/3 max-[380px]:block hidden" />
                  </div>
                  <div className="space-y-3 rounded-lg border p-3">
                    <div className="flex min-w-0 flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-center">
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <Line className="h-12 w-16 shrink-0" />
                        <div className="min-w-0 flex-1 space-y-1">
                          <Line className="h-4 w-28 max-w-full" />
                          <Line className="h-3 w-24 max-w-full" />
                        </div>
                      </div>
                      <Line className="h-11 w-full sm:h-9 sm:w-24" />
                    </div>
                    <div className="space-y-1">
                      <Line className="h-3 w-full" />
                      <Line className="h-3 w-2/3 sm:hidden" />
                    </div>
                  </div>
                </div>
                <div className="flex min-w-0 flex-col gap-3 rounded-xl border bg-muted/40 p-3 sm:p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {[0, 1].map((i) => (
                      <div
                        key={i}
                        className="flex gap-1 rounded-lg border bg-card p-1 max-[380px]:w-full"
                      >
                        <Line className="h-11 w-20 max-[380px]:flex-1 sm:h-9" />
                        <Line className="h-11 w-16 max-[380px]:flex-1 sm:h-9" />
                      </div>
                    ))}
                  </div>
                  <div className="flex min-h-[240px] min-w-0 flex-1 flex-col overflow-hidden rounded-xl border bg-card p-4 sm:min-h-[300px] sm:p-5">
                    <div className="mb-4 flex items-center gap-3 border-b pb-3">
                      <Line className="size-10 shrink-0 rounded-lg" />
                      <div className="min-w-0 flex-1 space-y-1">
                        <Line className="h-4 w-24 max-w-full" />
                        <Line className="h-3 w-28 max-w-full" />
                      </div>
                    </div>
                    <div className="grid min-w-0 flex-1 gap-3 xl:grid-cols-[minmax(82px,0.8fr)_minmax(0,2fr)]">
                      <div className="flex flex-wrap gap-1 xl:flex-col xl:border-r xl:pr-3">
                        <Line className="h-6 w-14" />
                        <Line className="h-6 w-20" />
                        <Line className="h-6 w-16" />
                      </div>
                      <div className="flex min-w-0 flex-col gap-3">
                        <div className="space-y-2 rounded-lg border p-3">
                          <Line className="h-4 w-28 max-w-full" />
                          <Line className="h-9 w-full" />
                          <Line className="h-8 w-full" />
                        </div>
                        <div className="mt-auto flex flex-wrap gap-2">
                          <Line className="h-9 w-24" />
                          <Line className="h-9 w-16" />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="space-y-4 border-t pt-4">
                <div className="space-y-1">
                  <Line className="h-4 w-28" />
                  <Line className="h-4 w-72 max-w-full" />
                  <Line className="h-4 w-32 sm:hidden" />
                </div>
                <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
                  {Array.from({ length: 8 }, (_, i) => (
                    <div
                      key={i}
                      className="flex min-h-16 min-w-0 items-center gap-2 rounded-xl border p-2 sm:p-3"
                    >
                      <Line className="h-9 w-8 shrink-0" />
                      <div className="min-w-0 flex-1 space-y-1">
                        <Line className="h-4 w-14 max-w-full" />
                        <Line className="h-3 w-full" />
                        <Line className="h-3 w-4/5 sm:hidden" />
                      </div>
                      <Line className="hidden size-4 shrink-0 rounded-full min-[381px]:block" />
                    </div>
                  ))}
                </div>
                <Line className="h-10 w-36" />
              </div>
            </Panel>
            <Panel descriptionWrap>
              <div className="divide-y">
                {Array.from({ length: 3 }, (_, i) => (
                  <div
                    key={i}
                    className="grid min-w-0 gap-2 py-3 first:pt-0 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] md:items-center md:gap-4"
                  >
                    <div className="space-y-1">
                      <Line className="h-4 w-28" />
                      <Line className="h-3 w-40 max-w-full" />
                      <Line className="h-3 w-28 sm:hidden" />
                    </div>
                    <div className="flex min-w-0 items-center gap-2">
                      <Line className="h-11 min-w-0 flex-1" />
                      {i < 2 && <Line className="size-11 shrink-0" />}
                    </div>
                  </div>
                ))}
                <div className="pt-3">
                  <ToggleRow multiline />
                </div>
              </div>
              <div className="flex items-start gap-2 rounded-lg border p-3">
                <Line className="size-4 shrink-0" />
                <div className="min-w-0 flex-1 space-y-1">
                  <Line className="h-3 w-full" />
                  <Line className="h-3 w-4/5" />
                  <Line className="h-3 w-3/4 sm:hidden" />
                  <Line className="h-3 w-2/3 sm:hidden" />
                </div>
              </div>
            </Panel>
            <Panel descriptionWrap contentClassName="space-y-3">
              <div className="grid min-w-0 gap-4 md:grid-cols-2">
                <Field />
                <Field />
              </div>
              <div className="space-y-1">
                <Line className="h-3 w-full" />
                <Line className="h-3 w-4/5 sm:hidden" />
                <Line className="h-3 w-2/3 sm:hidden" />
              </div>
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
    </StickyActionLoadingLayout>
  )
}

export function AnalyticsLoadingSkeleton({
  label,
  chrome = false,
  module = false,
  teamScoped = false,
  scopeSelector = false,
}: {
  label: string
  chrome?: boolean
  module?: boolean
  teamScoped?: boolean
  scopeSelector?: boolean
}) {
  const showScope = teamScoped || scopeSelector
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
          <PageHeaderLoading actions back={module} actionLayout="compact" />
          <Card className="min-w-0 gap-0 py-0">
            <CardContent className="grid grid-cols-2 gap-3 p-3 sm:flex sm:flex-wrap">
              {(showScope ? [0, 1, 2] : [0, 2]).map((i) => (
                <div
                  key={i}
                  className={
                    'min-w-0 space-y-1.5 sm:min-w-40 ' +
                    (i === 2
                      ? 'col-span-2 sm:min-w-52'
                      : showScope
                        ? ''
                        : 'col-span-2')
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
                <CardHeader className="p-4">
                  <Line className="h-5 w-32 max-w-full" />
                  <CardAction className="self-center">
                    <Line className="h-5 w-10" />
                  </CardAction>
                  <Line className="col-start-1 h-3 w-40 max-w-full" />
                </CardHeader>
                <CardContent className="max-h-[min(20rem,50dvh)] overflow-hidden p-0 lg:max-h-[min(16rem,48dvh)]">
                  {Array.from({ length: 6 }, (_, i) => (
                    <div
                      className="grid min-h-16 min-w-0 grid-cols-[minmax(0,1fr)_auto] content-center items-center gap-x-2 gap-y-0.5 border-t px-4 py-1.5 sm:min-h-14"
                      key={i}
                    >
                      <Line className="h-4 w-20 max-w-full" />
                      <div className="flex h-11 items-center sm:h-7">
                        <Line className="h-5 w-16 shrink-0" />
                      </div>
                      <Line className="col-span-2 h-3 w-32 max-w-full" />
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
