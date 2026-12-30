import { CardSectionHeader } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

export const rolePermissionListHeight =
  'h-[clamp(19rem,43dvh,28rem)] xl:h-[clamp(20rem,calc(100dvh-35rem),36rem)]'

export function RoleEditorLoadingAnatomy({
  mode,
  teamRole = false,
}: {
  mode?: 'create' | 'edit' | 'duplicate'
  teamRole?: boolean
}) {
  return (
    <div
      className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(16rem,0.85fr)_minmax(0,2fr)] xl:items-stretch"
      aria-hidden="true"
    >
      <section className="min-w-0 overflow-hidden rounded-xl border bg-card shadow-xs">
        <CardSectionHeader className="space-y-2">
          <div
            className={
              mode === 'edit'
                ? 'flex min-h-11 min-w-0 items-center justify-between gap-2 sm:hidden'
                : 'hidden'
            }
          >
            <div className="space-y-1">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-3 w-20" />
            </div>
            <Skeleton className="size-4 shrink-0" />
          </div>
          <div
            className={
              mode === 'edit' ? 'hidden space-y-2 sm:block' : 'space-y-2'
            }
          >
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-4 w-full max-w-56" />
          </div>
        </CardSectionHeader>
        <div className="space-y-3 p-3 sm:space-y-4 sm:p-4">
          <div className="flex min-w-0 items-center gap-3 rounded-lg border bg-primary/5 p-2.5 sm:p-3">
            <Skeleton className="size-9 shrink-0 rounded-md" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Skeleton className="h-3 w-20 max-w-full" />
              <Skeleton className="h-4 w-28 max-w-full" />
            </div>
            <Skeleton className="size-4 shrink-0" />
          </div>
          {teamRole && mode === 'create' && (
            <Skeleton className="h-11 w-full" />
          )}
          <div
            className={
              mode === 'edit'
                ? 'hidden space-y-4 sm:block'
                : 'space-y-3 sm:space-y-4'
            }
          >
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-11 w-full" />
            </div>
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-16 w-full sm:h-20" />
            </div>
            <div className="space-y-2 border-t pt-3">
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-3/4" />
            </div>
          </div>
        </div>
      </section>
      <section className="min-w-0 overflow-hidden rounded-xl border bg-card shadow-xs">
        <CardSectionHeader className="space-y-2">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-4 w-full max-w-sm" />
        </CardSectionHeader>
        <div className="space-y-3 p-3 sm:p-4">
          <div className="flex min-w-0 flex-wrap gap-2">
            <Skeleton className="h-11 min-w-0 flex-1 basis-36 sm:h-10" />
            <div className="flex shrink-0 gap-1 rounded-md border bg-muted/30 p-0.5">
              <Skeleton className="h-11 w-12 sm:h-9" />
              <Skeleton className="h-11 w-16 sm:h-9" />
            </div>
          </div>
          <div
            className={`space-y-2 overflow-hidden ${rolePermissionListHeight}`}
          >
            {Array.from({ length: 5 }, (_, index) => (
              <div
                key={index}
                className="flex min-h-14 items-center gap-3 rounded-lg border px-3"
              >
                <Skeleton className="size-4 shrink-0" />
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton className="h-4 w-2/5" />
                  <Skeleton className="h-3 w-3/5" />
                </div>
                <Skeleton className="size-4 shrink-0" />
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  )
}
