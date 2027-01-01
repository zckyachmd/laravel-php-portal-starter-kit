import { Skeleton } from '@/components/ui/skeleton'

function AuthFieldLoading() {
  return (
    <div className="space-y-2">
      <Skeleton className="h-4 w-28 max-w-full" />
      <Skeleton className="h-(--portal-control-height-lg) w-full" />
    </div>
  )
}

/** A public, noninteractive footprint for the known route only. Never depict
 * enrolled factors, QR codes, actual recovery codes or admitted account data. */
export function AuthScreenLoading({
  pathname,
  label,
}: {
  pathname: string
  label: string
}) {
  const fields =
    pathname === '/register'
      ? 4
      : pathname === '/login' ||
          pathname === '/required-password' ||
          pathname === '/reset-password'
        ? 2
        : pathname === '/forgot-password' ||
            pathname === '/mfa-enrollment' ||
            pathname === '/mfa-recovery' ||
            pathname === '/access-request'
          ? 1
          : 0
  const otp = pathname === '/two-factor-challenge'
  const notice =
    !fields && !otp && pathname !== '/passkey-challenge' && pathname !== '/help'
  return (
    <div role="status" aria-busy="true" aria-label={label} className="min-w-0">
      <div aria-hidden="true" className="min-w-0 space-y-4">
        <div className="space-y-2">
          <Skeleton className="h-8 w-2/3 max-w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-3 w-3/4" />
        </div>
        {Array.from({ length: fields }, (_, i) => (
          <AuthFieldLoading key={i} />
        ))}
        {otp && (
          <div className="grid grid-cols-6 gap-1.5">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-12 min-w-0" />
            ))}
          </div>
        )}
        {notice && (
          <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-4/5" />
          </div>
        )}
        {pathname === '/help' ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {[0, 1, 2, 3].map((i) => (
              <div className="rounded-lg border p-3 space-y-2" key={i}>
                <Skeleton className="h-4 w-28 max-w-full" />
                <Skeleton className="h-3 w-full" />
              </div>
            ))}
          </div>
        ) : (
          <Skeleton className="h-11 w-full" />
        )}
      </div>
    </div>
  )
}
