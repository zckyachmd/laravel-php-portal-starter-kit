import { Activity, RefreshCw } from 'lucide-react'
import { useHealth } from '../api/use-health'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'

export function HealthPage() {
  const query = useHealth()
  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-[30px]">
            API health
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Live request to the versioned OpenAPI contract.
          </p>
        </div>
        <Button
          variant="outline"
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
        >
          <RefreshCw
            className={
              query.isFetching ? 'animate-spin motion-reduce:animate-none' : ''
            }
          />{' '}
          Refresh
        </Button>
      </header>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="size-4" /> API liveness
          </CardTitle>
          <CardDescription className="font-mono text-xs">
            GET /api/v1/health
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Badge
            variant={query.isError ? 'destructive' : 'outline'}
            role="status"
          >
            {query.isFetching
              ? 'Checking'
              : query.isError
                ? 'Unavailable'
                : query.data?.status === 'ok'
                  ? 'Available'
                  : 'Unknown'}
          </Badge>
          {query.isError ? (
            <p className="text-sm text-muted-foreground">
              The API did not return the expected liveness response. Refresh to
              retry.
            </p>
          ) : query.isPending ? (
            <div
              role="status"
              aria-label="Loading API health"
              aria-busy="true"
              className="space-y-2 rounded-lg border bg-muted/40 p-3"
            >
              <Skeleton aria-hidden="true" className="h-3.5 w-28" />
              <Skeleton aria-hidden="true" className="h-3.5 w-40 max-w-full" />
              <Skeleton aria-hidden="true" className="h-3.5 w-24" />
            </div>
          ) : (
            query.data && (
              <pre className="rounded-lg border bg-muted p-3 text-xs overflow-x-auto">
                {JSON.stringify(query.data, null, 2)}
              </pre>
            )
          )}
          <p className="text-sm text-muted-foreground">
            This request checks API liveness only, not database readiness,
            permissions, or availability of other modules.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
