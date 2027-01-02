import type { ReactNode } from 'react'
import { Card, CardContent, CardSectionHeader } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

function LoadingCard({
  children,
  fields = false,
  headerHelp,
}: {
  children: ReactNode
  fields?: boolean
  headerHelp?: 'icon' | 'label'
}) {
  return (
    <Card className="min-w-0 gap-0 py-0">
      {headerHelp ? (
        <CardSectionHeader className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-5 w-36 max-w-full" />
            <Skeleton className="h-3 w-3/4" />
          </div>
          <Skeleton
            className={
              headerHelp === 'label'
                ? 'size-11 shrink-0 rounded-md sm:w-28'
                : 'size-11 shrink-0 rounded-md'
            }
          />
        </CardSectionHeader>
      ) : (
        <CardSectionHeader className="gap-1.5">
          <Skeleton className="h-5 w-36 max-w-full" />
          <Skeleton className="h-3 w-3/4" />
        </CardSectionHeader>
      )}
      <CardContent
        className={
          fields ? 'space-y-3 p-3 sm:p-4' : 'divide-y px-3 py-0 sm:px-4'
        }
      >
        {children}
      </CardContent>
    </Card>
  )
}
function FieldRows({ count }: { count: number }) {
  return (
    <div className={count === 1 ? 'grid gap-3' : 'grid gap-3 sm:grid-cols-2'}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="min-w-0 space-y-1.5">
          <Skeleton className="h-4 w-28 max-w-full" />
          <Skeleton className="h-11 w-full sm:h-10" />
          <Skeleton className="h-3 w-4/5" />
        </div>
      ))}
    </div>
  )
}
function PolicyRows({ count }: { count: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex min-h-16 min-w-0 items-center gap-3 py-3">
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-4 w-36 max-w-full" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-3/4" />
          </div>
          <Skeleton className="h-5 w-9 shrink-0 rounded-full" />
        </div>
      ))}
    </>
  )
}
/** Stable base policy layout; optional team or delivery capabilities remain
 * unknown until the authorised settings response arrives. */
export function AddonSettingsLoadingAnatomy({
  label,
  variant,
}: {
  label: string
  variant: 'chat' | 'announcements'
}) {
  const chat = variant === 'chat'
  return (
    <div role="status" aria-busy="true" aria-label={label}>
      <div
        aria-hidden="true"
        className="grid min-w-0 gap-4 lg:grid-cols-2 lg:items-start"
      >
        <div
          className={
            chat
              ? 'min-w-0 space-y-4'
              : 'contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4'
          }
        >
          <div className="order-1 min-w-0">
            <LoadingCard fields headerHelp={chat ? undefined : 'icon'}>
              <FieldRows count={chat ? 4 : 2} />
            </LoadingCard>
          </div>
          <div className="order-3 min-w-0">
            <LoadingCard fields={chat} headerHelp={chat ? 'label' : undefined}>
              {chat ? (
                <>
                  <FieldRows count={1} />
                  <PolicyRows count={1} />
                </>
              ) : (
                <PolicyRows count={2} />
              )}
            </LoadingCard>
          </div>
        </div>
        <div className="order-2 min-w-0 lg:order-none">
          <LoadingCard>
            <PolicyRows count={3} />
          </LoadingCard>
          {chat && (
            <div className="mt-4 space-y-1.5 px-1">
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-4/5" />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
