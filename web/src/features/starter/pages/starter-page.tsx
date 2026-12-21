import { Button } from '@/components/ui/button'
import { HealthStatus } from '@/features/health'

export function StarterPage() {
  return (
    <main className="mx-auto flex max-w-5xl flex-col items-start gap-3 px-6 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">Web starter</h1>
      <p className="text-muted-foreground">
        React, Vite, TanStack Router, and TanStack Query are ready.
      </p>
      <Button disabled className="min-h-(--portal-control-height)">
        shadcn/ui ready
      </Button>
      {import.meta.env.DEV && <HealthStatus />}
    </main>
  )
}
