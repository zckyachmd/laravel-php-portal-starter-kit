import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import {
  ArrowLeft,
  CircleAlert,
  Clock3,
  CloudOff,
  FileQuestion,
  LockKeyhole,
  RefreshCw,
  ShieldAlert,
  Wrench,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { pagePreviewStates, type PagePreviewState } from './preview-route-state'

const copy = {
  '401': {
    label: 'Sign-in required',
    title: 'Sign in to continue',
    description:
      'Your session is not authenticated. Return to a trusted sign-in entry before accessing a secure workspace.',
    icon: LockKeyhole,
    advice: 'Do not expose protected data until authentication succeeds.',
    action: 'Return to entry',
  },
  '403': {
    label: 'Access denied',
    title: 'You don’t have access',
    description:
      'Your current permissions do not allow this page. Return to a page you can access, or contact an administrator.',
    icon: ShieldAlert,
    advice: 'A visible navigation item is not permission to access a resource.',
    action: 'Return to a safe page',
  },
  '404': {
    label: 'Not found',
    title: 'This page isn’t available',
    description:
      'The address may be incorrect, or the resource may have moved. Return to a known destination.',
    icon: FileQuestion,
    advice: 'Avoid revealing whether a hidden or restricted resource exists.',
    action: 'Return to a safe page',
  },
  '419': {
    label: 'Session expired',
    title: 'Your session has expired',
    description:
      'For your security, this session is no longer active. Sign in again before continuing any protected activity.',
    icon: Clock3,
    advice:
      'Never replay a protected write automatically after session expiry.',
    action: 'Return to entry',
  },
  '422': {
    label: 'Invalid request',
    title: 'Something needs correction',
    description:
      'The submitted information could not be accepted. Return to the form and review the highlighted fields.',
    icon: CircleAlert,
    advice:
      'Keep permitted draft values and focus the relevant validation feedback.',
    action: 'Return to review',
  },
  '429': {
    label: 'Rate limited',
    title: 'Take a moment before trying again',
    description:
      'Too many requests were received. Wait until the service permits another attempt before retrying.',
    icon: Clock3,
    advice:
      'Respect the server-provided retry period; do not invent a countdown.',
    action: 'Return safely',
  },
  '500': {
    label: 'Unexpected error',
    title: 'Something went wrong',
    description:
      'The request could not be completed. Try again when it is safe, or return to a known destination.',
    icon: CircleAlert,
    advice:
      'Show a safe request reference when available; never expose the exception or stack trace.',
    action: 'Return safely',
    retry: true,
  },
  offline: {
    label: 'Offline',
    title: 'You’re offline',
    description:
      'Check your connection before continuing. Unsaved work is not sent automatically when the connection returns.',
    icon: CloudOff,
    advice:
      'Keep the available local context; reconcile access before showing cached private data.',
    action: 'Return safely',
    retry: true,
  },
  maintenance: {
    label: 'Maintenance',
    title: 'Temporarily unavailable',
    description:
      'The service is undergoing maintenance. Check back after it is available again.',
    icon: Wrench,
    advice:
      'Only show a maintenance window or status page when the application has a verified value.',
    action: 'Return safely',
    retry: true,
  },
} as const
type ErrorCopy = {
  readonly label: string
  readonly title: string
  readonly description: string
  readonly icon: typeof FileQuestion
  readonly advice: string
  readonly action: string
  readonly retry?: boolean
}

function StateArtwork({ icon: Icon }: { icon: typeof FileQuestion }) {
  return (
    <div
      aria-hidden="true"
      className="relative mx-auto grid size-28 shrink-0 place-items-center sm:size-32"
    >
      <div className="absolute inset-0 rounded-full bg-primary/5" />
      <div className="absolute inset-3 rounded-full border border-primary/15" />
      <div className="absolute inset-6 rounded-full border border-primary/20 bg-primary/5" />
      <div className="relative grid size-14 place-items-center rounded-2xl border border-border bg-card text-primary shadow-sm">
        <Icon className="size-7" strokeWidth={1.6} />
      </div>
      <span className="absolute right-4 top-4 size-2 rounded-full bg-primary/40 motion-safe:animate-pulse [animation-iteration-count:2]" />
    </div>
  )
}

function ErrorSurface({
  state,
  specimen,
}: {
  state: PagePreviewState
  specimen: ErrorCopy
}) {
  const retry = () =>
    toast.info('Preview retry exercised', {
      description: 'No server state or product request was changed.',
    })
  return (
    <div className="mx-auto flex w-full max-w-lg min-w-0 flex-col items-center gap-3 px-2 text-center sm:px-6">
      <StateArtwork icon={specimen.icon} />
      <Badge variant="outline">
        {typeof state === 'number'
          ? 'HTTP ' + state + ' specimen'
          : specimen.label + ' specimen'}
      </Badge>
      <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
        {specimen.title}
      </h2>
      <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
        {specimen.description}
      </p>
      <div className="mt-2 grid w-full gap-2 sm:flex sm:justify-center">
        {specimen.retry && (
          <Button onClick={retry}>
            <RefreshCw /> Retry preview
          </Button>
        )}
        <Button variant={specimen.retry ? 'outline' : 'default'} asChild>
          <Link to="/preview">
            <ArrowLeft /> {specimen.action}
          </Link>
        </Button>
      </div>
    </div>
  )
}
export function PageStatesSpecimen() {
  const search = useSearch({ strict: false })
  const navigate = useNavigate()
  const state = search.state ?? 404
  const context = search.context ?? 'workspace'
  const specimen = copy[state]
  return (
    <div className="min-w-0 space-y-4">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-[30px]">
          Page previews
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Development-only full-page error and recovery patterns. Selecting a
          state does not change the actual application's HTTP status, session or
          availability.
        </p>
      </header>
      <Card>
        <CardHeader>
          <CardTitle>Choose a state</CardTitle>
          <CardDescription>
            Share the preview link or switch the surrounding context.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="md:hidden space-y-1.5">
            <Label htmlFor="preview-error-state">Error state</Label>
            <NativeSelect
              id="preview-error-state"
              className="w-full min-w-0"
              value={String(state)}
              onChange={(event) => {
                const selected = pagePreviewStates.find(
                  (value) => String(value) === event.currentTarget.value,
                )
                if (selected !== undefined)
                  void navigate({
                    to: '/preview/pages',
                    search: { state: selected, context },
                  })
              }}
            >
              {pagePreviewStates.map((value) => (
                <NativeSelectOption key={value} value={String(value)}>
                  {typeof value === 'number' ? value + ' · ' : ''}
                  {copy[value].label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <nav
            aria-label="Error states"
            className="hidden flex-wrap gap-2 md:flex"
          >
            {pagePreviewStates.map((value) => (
              <Button
                key={value}
                asChild
                size="sm"
                variant={state === value ? 'default' : 'outline'}
              >
                <Link
                  to="/preview/pages"
                  search={{ state: value, context }}
                  aria-current={state === value ? 'page' : undefined}
                >
                  {typeof value === 'number' ? value + ' · ' : ''}
                  {copy[value].label}
                </Link>
              </Button>
            ))}
          </nav>
          <nav
            aria-label="Layout context"
            className="grid grid-cols-2 gap-2 border-t pt-3 sm:flex sm:flex-wrap"
          >
            {(['workspace', 'public'] as const).map((value) => (
              <Button
                key={value}
                asChild
                size="sm"
                variant={value === context ? 'default' : 'outline'}
                className="min-w-0"
              >
                <Link
                  to="/preview/pages"
                  search={{ state, context: value }}
                  aria-current={value === context ? 'page' : undefined}
                >
                  {value === 'workspace' ? (
                    'Inside portal'
                  ) : (
                    <>
                      <span className="sm:hidden">Public</span>
                      <span className="hidden sm:inline">
                        Public / signed-out
                      </span>
                    </>
                  )}
                </Link>
              </Button>
            ))}
          </nav>
        </CardContent>
      </Card>
      <section
        aria-label={
          context === 'public'
            ? 'Public error page specimen'
            : 'Authenticated workspace error specimen'
        }
        className="min-w-0 overflow-hidden rounded-xl border bg-card shadow-sm"
      >
        <div className="flex min-h-14 items-center justify-between gap-2 border-b px-3 sm:px-5">
          {context === 'public' ? (
            <div className="flex min-w-0 items-center gap-2">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary font-semibold text-primary-foreground">
                P
              </span>
              <span className="truncate text-sm font-semibold">Portal</span>
            </div>
          ) : (
            <p className="truncate text-sm font-medium">Workspace content</p>
          )}
          <Badge variant="outline" className="shrink-0">
            {context === 'public' ? 'Public preview' : 'Workspace preview'}
          </Badge>
        </div>
        <div className="grid min-h-[360px] place-items-center px-3 py-8 sm:min-h-[410px] sm:px-5">
          <ErrorSurface state={state} specimen={specimen} />
        </div>
      </section>
      <Card size="sm">
        <CardHeader>
          <CardTitle>Implementation guard</CardTitle>
          <CardDescription>{specimen.advice}</CardDescription>
        </CardHeader>
      </Card>
    </div>
  )
}
