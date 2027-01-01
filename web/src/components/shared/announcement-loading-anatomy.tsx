import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

/** Neutral announcement list footprint; the authorized query owns the actual
 * title, filters, groups, row actions and record count. */
export function AnnouncementListLoadingRows({ label }: { label: string }) {
  return (
    <div role="status" aria-busy="true" aria-label={label}>
      <div aria-hidden="true">
        <div className="border-b bg-muted/20 px-4 py-2">
          <Skeleton className="h-4 w-28 max-w-full" />
        </div>
        <div className="divide-y divide-border">
          {Array.from({ length: 5 }, (_, i) => (
            <div
              key={i}
              className="flex min-w-0 items-center gap-3 px-3 py-4 sm:gap-5 sm:px-5"
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-5 w-3/4 max-w-full" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-4/5 sm:hidden" />
                <Skeleton className="h-4 w-40 max-w-full" />
              </div>
              <Skeleton className="hidden h-3 w-10 shrink-0 sm:block" />
              <Skeleton className="size-4 shrink-0" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

/** A lazy route has no proven controls or rows, but reserves the same card. */
export function AnnouncementRouteLoading({
  label,
  detail = false,
}: {
  label: string
  detail?: boolean
}) {
  return (
    <Card className="w-full min-w-0 gap-0 py-0">
      {detail ? (
        <CardContent
          role="status"
          aria-busy="true"
          aria-label={label}
          className="w-full min-w-0 space-y-5 p-4 sm:p-6"
        >
          <Skeleton className="h-6 w-4/5 max-w-[78ch]" />
          <Skeleton className="h-32 w-full max-w-[78ch]" />
        </CardContent>
      ) : (
        <>
          <div
            aria-hidden="true"
            className="flex min-w-0 flex-wrap gap-2 border-b p-3 sm:p-4"
          >
            <Skeleton className="h-11 min-w-0 flex-[1_1_16rem] sm:max-w-sm" />
            <Skeleton className="h-11 w-32 max-w-full" />
          </div>
          <AnnouncementListLoadingRows label={label} />
        </>
      )}
    </Card>
  )
}

/** Form layout reserved while the current editor options and exact draft are
 * being authorized. No draft values, team names, or dock actions are assumed. */
export function AnnouncementEditorLoadingAnatomy({ label }: { label: string }) {
  const heading = (
    <CardHeader variant="section" className="gap-2" aria-hidden="true">
      <Skeleton className="h-5 w-40 max-w-full" />
      <Skeleton className="h-3 w-52 max-w-full" />
    </CardHeader>
  )
  return (
    <div role="status" aria-busy="true" aria-label={label}>
      <div
        aria-hidden="true"
        className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]"
      >
        <Card className="min-w-0 gap-0 py-0">
          {heading}
          <CardContent className="space-y-4 p-4">
            <div className="space-y-2">
              <Skeleton className="h-4 w-24 max-w-full" />
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-3 w-28 max-w-full" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-4 w-36 max-w-full" />
              <div className="overflow-hidden rounded-lg border">
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-1 border-b bg-muted/30 p-1.5">
                  <div className="flex flex-wrap gap-0.5">
                    {Array.from({ length: 7 }, (_, i) => (
                      <Skeleton
                        key={i}
                        className="size-11 shrink-0 sm:size-8"
                      />
                    ))}
                  </div>
                  <Skeleton className="h-9 w-32 max-w-full" />
                </div>
                <div className="min-h-56 space-y-3 p-3">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-2/3" />
                </div>
              </div>
              <Skeleton className="h-3 w-3/4" />
            </div>
          </CardContent>
        </Card>
        <Card className="min-w-0 self-start gap-0 py-0">
          {heading}
          <CardContent className="space-y-4 p-4">
            {[0, 1].map((i) => (
              <div
                key={i}
                className="flex min-h-14 min-w-0 items-center gap-3 rounded-md border p-3"
              >
                <Skeleton className="size-4 shrink-0 rounded-full" />
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton className="h-4 w-20 max-w-full" />
                  <Skeleton className="h-3 w-full" />
                </div>
              </div>
            ))}
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
