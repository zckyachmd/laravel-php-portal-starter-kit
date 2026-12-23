import { Link, Outlet } from '@tanstack/react-router'
import { Activity, Moon, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { HealthStatus } from '@/features/health'
import { useTheme } from '@/lib/theme-context'
import { revealAppearance } from '@/lib/appearance-transition'

export function HealthLayout() {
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
