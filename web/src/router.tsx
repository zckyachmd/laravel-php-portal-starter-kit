import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
} from '@tanstack/react-router'
import { Button } from '@/components/ui/button'

const rootRoute = createRootRoute({
  component: () => <Outlet />,
})

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: () => (
    <main className="mx-auto flex max-w-5xl flex-col items-start gap-3 px-6 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">Web starter</h1>
      <p className="text-muted-foreground">
        React, Vite, TanStack Router, and TanStack Query are ready.
      </p>
      <Button disabled className="min-h-(--portal-control-height)">
        shadcn/ui ready
      </Button>
    </main>
  ),
})

const routeTree = rootRoute.addChildren([indexRoute])

export const router = createRouter({ routeTree })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
