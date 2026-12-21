import { useHealth } from '../api/use-health'

export function HealthStatus() {
  const health = useHealth()

  return (
    <p role="status" className="text-sm text-muted-foreground">
      {health.isPending
        ? 'API status: checking…'
        : health.isError
          ? 'API status: unavailable'
          : 'API status: available'}
    </p>
  )
}
