import { Link, Outlet } from '@tanstack/react-router'
import { Activity, ArrowRight, FlaskConical, Moon, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { HealthStatus } from '@/features/health'
import { useTheme } from '@/lib/theme-context'
import { revealAppearance } from '@/lib/appearance-transition'

export function ApplicationShell() {
  const { resolvedTheme, setTheme } = useTheme()
  return (
    <div className="min-h-dvh bg-background flex flex-col p-3 sm:p-4">
      <header className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card px-3 py-2 sm:px-5">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-sm font-semibold"
        >
          <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
            P
          </span>{' '}
          Portal
        </Link>
        <nav
          aria-label="Application navigation"
          className="flex items-center gap-2"
        >
          <Button size="sm" variant="ghost" asChild>
            <Link
              to="/health"
              activeProps={{ 'aria-current': 'page', className: 'bg-accent' }}
            >
              <Activity /> API health
            </Link>
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={
              resolvedTheme === 'dark'
                ? 'Switch to light appearance'
                : 'Switch to dark appearance'
            }
            onClick={(event) =>
              revealAppearance(event.currentTarget, () =>
                setTheme(resolvedTheme === 'dark' ? 'light' : 'dark'),
              )
            }
          >
            {resolvedTheme === 'dark' ? <Sun /> : <Moon />}
          </Button>
        </nav>
      </header>
      <main className="min-w-0 flex-1 py-5 sm:py-6">
        <Outlet />
      </main>
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t py-3 text-xs text-muted-foreground">
        <span>© Portal · Foundation</span>
        <HealthStatus />
      </footer>
    </div>
  )
}
export function StarterPage() {
  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-[30px]">
          Portal starter
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Application foundation
        </p>
      </header>
      <Card>
        <CardHeader>
          <CardTitle>API connection</CardTitle>
          <CardDescription>
            Real versioned Laravel API health endpoint.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <HealthStatus />
          <p className="text-sm text-muted-foreground">
            Authentication and application modules are not configured yet. The
            current foundation supports the liveness sample only.
          </p>
          <Button asChild variant="outline">
            <Link to="/health">
              View API health <ArrowRight />
            </Link>
          </Button>
        </CardContent>
      </Card>
      {import.meta.env.DEV && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FlaskConical className="size-4" /> Development preview
            </CardTitle>
            <CardDescription>
              Separate synthetic component gallery · not application data or
              account access.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link to="/preview">
                Open component preview <ArrowRight />
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
export function NotFoundPage() {
  return (
    <div className="min-h-dvh grid place-items-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Page not found</CardTitle>
          <CardDescription>This page is not available.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild>
            <Link to="/">Return to application</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
