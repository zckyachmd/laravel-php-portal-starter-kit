import { lazy, Suspense, useState, useSyncExternalStore } from 'react'
import {
  Activity,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  XCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import { Link, useSearch } from '@tanstack/react-router'
import { notifyPortal } from '@/components/shared/notify-portal'
import {
  LanguageSelector,
  type PortalLocale,
} from '@/components/shared/language-selector'
import { ChallengeInput } from '@/components/shared/challenge-input'
import { FilePicker } from '@/components/shared/file-picker'
import {
  DateField,
  DateRange,
  MultipleDateField,
} from '@/components/shared/date-field'
import {
  OptionSelect,
  BadgeMultiSelect,
  SearchableOptionSelect,
} from '@/components/shared/option-select'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { Switch } from '@/components/ui/switch'
import { Skeleton } from '@/components/ui/skeleton'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { HealthStatus } from '@/features/health'
import { TableSpecimen } from './table-specimen'
import { StickyActionDockSpecimen } from './sticky-action-dock-specimen'
import { usePreviewState } from './preview-state'
import { previewSections } from './preview-route-state'

const FoundationOverlayPreview = lazy(() => import('./overlay-specimen'))
import {
  getAppearanceMotion,
  subscribeAppearanceMotion,
} from '@/lib/appearance-transition'

function LocaleControlSpecimen() {
  const [locale, setLocale] = useState<PortalLocale>('en')
  return (
    <Card>
      <CardHeader>
        <CardTitle>Language selector</CardTitle>
        <CardDescription>
          Shared flag dropdown with keyboard selection and current language.
          This specimen changes only its sample state.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex items-center gap-3">
        <LanguageSelector
          value={locale}
          onChange={setLocale}
          label="Sample language"
        />
        <span className="text-sm text-muted-foreground">
          {locale === 'en' ? 'English' : 'Indonesia'}
        </span>
      </CardContent>
    </Card>
  )
}
function MotionInspection() {
  const sample = useSyncExternalStore(
    subscribeAppearanceMotion,
    getAppearanceMotion,
    () => undefined,
  )
  return (
    <Card>
      <CardHeader>
        <CardTitle>Appearance motion inspection</CardTitle>
        <CardDescription>
          Development-only evidence from the browser. Click the appearance icon
          to inspect the last transition.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {sample ? (
          <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2 text-sm">
            <dt className="text-muted-foreground">Result</dt>
            <dd>{sample.result}</dd>
            <dt className="text-muted-foreground">Browser animation</dt>
            <dd className="break-words">
              {sample.animation ?? 'No animation'}
            </dd>
            <dt className="text-muted-foreground">Observed time</dt>
            <dd>
              {sample.milliseconds === undefined
                ? '—'
                : sample.milliseconds + ' ms'}
            </dd>
            <dt className="text-muted-foreground">Trigger origin (px)</dt>
            <dd>{sample.origin ?? '—'}</dd>
            <dt className="text-muted-foreground">Applied surface token</dt>
            <dd className="font-mono">{sample.surface}</dd>
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">
            No appearance transition recorded in this session.
          </p>
        )}
      </CardContent>
    </Card>
  )
}

export function PreviewOverview() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-[30px]">
          Preview overview
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Development-only · synthetic shared components and interactions
        </p>
      </div>
      <section className="relative overflow-hidden rounded-xl portal-highlight p-5 sm:p-6">
        <div className="relative z-10 max-w-xl">
          <h2 className="text-xl font-semibold tracking-tight">
            Build on a consistent foundation
          </h2>
          <p className="mt-2 text-sm opacity-90">
            Review shared controls, layout and interaction before connecting
            authenticated modules.
          </p>
          <Button
            className="mt-4 bg-card text-card-foreground hover:bg-card/90"
            asChild
          >
            <Link to="/preview/components" search={{ section: 'all' }}>
              View components <ArrowRight />
            </Link>
          </Button>
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-24 size-64 rounded-full border border-current opacity-15 shadow-[0_0_0_28px_currentColor]"
        />
      </section>
      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr] items-start">
        <Card>
          <CardHeader>
            <CardTitle>Foundation checklist</CardTitle>
            <CardDescription>
              Implementation status, not account or business data.
            </CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            {[
              ['Design tokens', 'Light/dark and common geometry', true],
              [
                'Shared primitives',
                'Registry components adapted to portal tokens',
                true,
              ],
              [
                'Authentication and access',
                'Real auth and My Account lifecycle implemented; release verification in progress',
                false,
              ],
              [
                'Users, Roles and Teams',
                'Awaiting authenticated API contracts',
                false,
              ],
            ].map(([name, detail, ready]) => (
              <div
                key={String(name)}
                className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"
              >
                {ready ? (
                  <CheckCircle2 className="size-5 shrink-0 text-success" />
                ) : (
                  <span className="size-5 shrink-0 rounded-full border border-input" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{name}</p>
                  <p className="text-xs text-muted-foreground">{detail}</p>
                </div>
                <Badge variant="outline">{ready ? 'Ready' : 'Pending'}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Activity className="size-4" /> API connectivity
            </CardTitle>
            <CardDescription>
              Live result from the versioned health contract.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <HealthStatus />
            <p className="mt-3 text-xs text-muted-foreground">
              This checks liveness only. It does not verify database readiness
              or authorization.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

export function PreviewComponents() {
  const { shell } = usePreviewState()
  const search = useSearch({ strict: false })
  const section = search.section ?? 'all'
  const show = (name: string) => section === 'all' || section === name
  const [enabled, setEnabled] = useState(true)
  const [code, setCode] = useState('')
  const [recovery, setRecovery] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [attachment, setAttachment] = useState<File[]>([])
  const [date, setDate] = useState('')
  const [dates, setDates] = useState<string[]>([
    '2027-01-01',
    '2027-01-02',
    '2027-01-04',
    '2027-01-05',
  ])
  const [time, setTime] = useState('')
  const [preciseTime, setPreciseTime] = useState('02:30:45')
  const [datetime, setDatetime] = useState('')
  const [range, setRange] = useState({ start: '', end: '' })
  const [dateTimeRange, setDateTimeRange] = useState({
    start: '2027-01-01 08:30',
    end: '2027-01-05 17:45',
  })
  const [timeRange, setTimeRange] = useState({ start: '', end: '' })
  const [option, setOption] = useState('')
  const [searchOption, setSearchOption] = useState('')
  const [chosen, setChosen] = useState<string[]>(['support'])
  const [checked, setChecked] = useState(false)
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-[30px]">
            Shared components
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Development-only live examples, grouped by workflow.
          </p>
        </div>
      </header>
      <nav aria-label="Component categories" className="flex flex-wrap gap-2">
        {previewSections.map(({ value, label }) => (
          <Button
            key={value}
            asChild
            size="sm"
            variant={section === value ? 'default' : 'outline'}
          >
            <Link
              to="/preview/components"
              search={{ section: value }}
              aria-current={section === value ? 'page' : undefined}
            >
              {label}
            </Link>
          </Button>
        ))}
        <Button asChild size="sm" variant="outline">
          <Link to="/preview/components/registry" search={{ family: 'forms' }}>
            Registry primitives
          </Link>
        </Button>
      </nav>
      {(show('shell') || show('overlays')) && (
        <Suspense
          fallback={
            <Skeleton
              className="h-52"
              aria-label="Loading component previews"
            />
          }
        >
          <FoundationOverlayPreview
            {...shell}
            showShell={show('shell')}
            showOverlays={show('overlays')}
          />
        </Suspense>
      )}
      {show('shell') && (
        <>
          <StickyActionDockSpecimen />
          <LocaleControlSpecimen />
          <ShellMotionPreview />
        </>
      )}
      {(show('forms') || show('feedback')) && (
        <div className="gap-4 xl:columns-2">
          {show('feedback') && (
            <Card className="mb-4 break-inside-avoid">
              <CardHeader>
                <CardTitle>Buttons and feedback</CardTitle>
                <CardDescription>
                  Consistent sizes and semantic states.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center gap-3">
                <Button
                  onClick={() => toast.success('Preview action completed')}
                >
                  Save
                </Button>
                <Button
                  variant="outline"
                  onClick={() => toast.info('Sample notification')}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => toast('Plain toast')}
                >
                  Apply
                </Button>
                <Button
                  variant="destructive"
                  onClick={() =>
                    toast.error('Sample error', {
                      description: 'No data was changed.',
                    })
                  }
                >
                  Remove
                </Button>
                <Button disabled>Pending</Button>
              </CardContent>
            </Card>
          )}
          {show('forms') && (
            <Card className="mb-4 break-inside-avoid">
              <CardHeader>
                <CardTitle>Input and selection</CardTitle>
                <CardDescription>
                  Context-sized fields, keyboard and validation states.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Label htmlFor="demo-name">Display name</Label>
                  <Input
                    id="demo-name"
                    placeholder="Enter a name"
                    className="mt-2"
                  />
                </div>
                <div className="flex min-h-11 items-center gap-3">
                  <Checkbox
                    id="demo-checkbox"
                    checked={checked}
                    onCheckedChange={(value) => setChecked(value === true)}
                  />
                  <Label htmlFor="demo-checkbox">
                    Include selected records
                  </Label>
                </div>
                <div className="flex min-h-11 items-center justify-between">
                  <Label htmlFor="demo-switch">Enable preview option</Label>
                  <Switch
                    id="demo-switch"
                    checked={enabled}
                    onCheckedChange={setEnabled}
                  />
                </div>
                <OptionSelect
                  label="Default role"
                  value={option}
                  options={[
                    { value: 'member', label: 'Member' },
                    { value: 'support', label: 'Support Agent' },
                    { value: 'admin', label: 'Team Admin' },
                  ]}
                  onChange={setOption}
                />
                <SearchableOptionSelect
                  searchable
                  responsiveSheet
                  label="Approver role"
                  value={searchOption}
                  onChange={setSearchOption}
                  filterCategories
                  options={[
                    {
                      value: 'system-admin',
                      label: 'System Administrator',
                      category: 'Application',
                      description: 'Manage portal settings',
                    },
                    {
                      value: 'auditor',
                      label: 'Audit Reviewer',
                      category: 'Application',
                      description: 'Read audit history',
                    },
                    {
                      value: 'team-admin',
                      label: 'Team Administrator',
                      category: 'Team',
                      description: 'Manage members',
                    },
                    {
                      value: 'support',
                      label: 'Support Agent',
                      category: 'Team',
                      description: 'Handle requests',
                    },
                    {
                      value: 'legacy',
                      label: 'Legacy Reviewer',
                      category: 'Application',
                      disabled: true,
                    },
                  ]}
                />
                <BadgeMultiSelect
                  filterCategories
                  label="Assigned teams"
                  selected={chosen}
                  options={[
                    {
                      value: 'support',
                      label: 'Customer Support',
                      category: 'Operations',
                    },
                    {
                      value: 'engineering',
                      label: 'Engineering',
                      category: 'Product',
                    },
                    {
                      value: 'escalations',
                      label: 'Support Escalations',
                      category: 'Operations',
                    },
                  ]}
                  onChange={setChosen}
                />
              </CardContent>
            </Card>
          )}
          {show('feedback') && (
            <Card className="mb-4 break-inside-avoid">
              <CardHeader>
                <CardTitle>Alerts and status</CardTitle>
                <CardDescription>
                  Status remains understandable without color.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <Alert>
                  <CheckCircle2 />
                  <AlertTitle>Ready for review</AlertTitle>
                  <AlertDescription>
                    Example of informational feedback.
                  </AlertDescription>
                </Alert>
                <Alert variant="destructive">
                  <XCircle />
                  <AlertTitle>Action unavailable</AlertTitle>
                  <AlertDescription>
                    Example of a recoverable error.
                  </AlertDescription>
                </Alert>
                <div className="flex flex-wrap gap-2">
                  <Badge className="bg-success-surface text-success">
                    Active
                  </Badge>
                  <Badge className="bg-warning-surface text-warning">
                    Pending
                  </Badge>
                  <Badge variant="outline">Archived</Badge>
                </div>
              </CardContent>
            </Card>
          )}
          {show('feedback') && (
            <Card className="mb-4 break-inside-avoid">
              <CardHeader>
                <CardTitle>Loading states</CardTitle>
                <CardDescription>
                  Structured skeleton for a pending record.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div
                  aria-label="Loading example"
                  className="flex items-center gap-3"
                >
                  <Skeleton className="size-10 rounded-full" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-3 w-1/2" />
                    <Skeleton className="h-3 w-3/4" />
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
          {show('forms') && (
            <Card className="mb-4 break-inside-avoid">
              <CardHeader>
                <CardTitle>Adaptive challenge input</CardTitle>
                <CardDescription>
                  Fixed-format OTP and flexible recovery code.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <ChallengeInput
                  label="Verification code"
                  description="Enter your demo code."
                  format={{ length: 6, alphabet: 'digits' }}
                  value={code}
                  onChange={setCode}
                />
                <ChallengeInput
                  label="Recovery code"
                  description="Flexible format; masked by default."
                  value={recovery}
                  onChange={setRecovery}
                />
              </CardContent>
            </Card>
          )}
          {show('feedback') && (
            <Card className="mb-4 break-inside-avoid">
              <CardHeader>
                <CardTitle>Sonner stack</CardTitle>
                <CardDescription>
                  Timer, persistent action and icon-free feedback.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  onClick={() =>
                    notifyPortal({
                      title: 'Timed preview',
                      description: 'Hover or focus to pause dismissal.',
                      variant: 'success',
                      duration: 5000,
                    })
                  }
                >
                  Timed toast
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    notifyPortal({
                      title: 'Preview action available',
                      description: 'Click to open a second notification.',
                      variant: 'info',
                      duration: null,
                      onOpen: () => notifyPortal({ title: 'Preview opened' }),
                    })
                  }
                >
                  Action toast
                </Button>
                <Button
                  variant="outline"
                  onClick={() => notifyPortal({ title: 'Plain notification' })}
                >
                  No icon
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    notifyPortal({
                      operationId: 'preview.portal.update',
                      title: 'Preview update available',
                      description: 'Finish your work and reload when ready.',
                      variant: 'info',
                      duration: null,
                      closeButton: false,
                      action: {
                        label: 'Reload',
                        onSelect: () =>
                          notifyPortal({
                            title: 'Preview action selected',
                            variant: 'success',
                          }),
                      },
                      cancel: { label: 'Later' },
                    })
                  }
                >
                  Shared action pair
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    notifyPortal({
                      operationId: 'preview.portal.loading',
                      title: 'Preview processing',
                      description: 'Waiting for the synthetic preview.',
                      variant: 'loading',
                    })
                  }
                >
                  Shared loading
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    notifyPortal({
                      operationId: 'preview.portal.loading',
                      title: 'Preview completed',
                      variant: 'success',
                      showIcon: false,
                    })
                  }
                >
                  Settle shared loading
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    toast.info('Local preview update', {
                      id: 'preview.sonner.update',
                      duration: Infinity,
                      closeButton: false,
                      description: 'Finish your work and reload when ready.',
                      action: {
                        label: 'Reload',
                        onClick: () =>
                          toast.success('Local preview action selected'),
                      },
                      cancel: { label: 'Later', onClick: () => {} },
                    })
                  }
                >
                  Native action pair
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    toast.loading('Local preview processing', {
                      id: 'preview.sonner.loading',
                      description:
                        'A loading state without a fabricated percentage.',
                    })
                  }
                >
                  Loading toast
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    toast.success('Native preview completed', {
                      id: 'preview.sonner.loading',
                      description: undefined,
                    })
                  }
                >
                  Settle native loading
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    notifyPortal({
                      title: 'Local preview warning',
                      description:
                        'A longer message wraps onto the next line without moving the icon or the dismiss action.',
                      variant: 'warning',
                    })
                  }
                >
                  Multiline warning
                </Button>
              </CardContent>
            </Card>
          )}
          {show('forms') && (
            <Card className="mb-4 break-inside-avoid">
              <CardHeader>
                <CardTitle>File selection</CardTitle>
                <CardDescription>
                  Single attachment and multiple image previews, local only.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <FilePicker
                  label="Attachment"
                  files={attachment}
                  onChange={setAttachment}
                />
                <FilePicker
                  label="Images"
                  files={files}
                  onChange={setFiles}
                  multiple
                  preview
                  accept="image/*"
                />
              </CardContent>
            </Card>
          )}
          {show('forms') && (
            <Card className="mb-4 break-inside-avoid">
              <CardHeader>
                <CardTitle>Date and time</CardTitle>
                <CardDescription>
                  Manual entry, calendar and time popovers, configurable
                  precision.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <DateField label="Date" value={date} onChange={setDate} />
                <MultipleDateField
                  label="Individual dates"
                  values={dates}
                  onChange={setDates}
                />
                <DateField
                  label="Time"
                  kind="time"
                  value={time}
                  onChange={setTime}
                />
                <DateField
                  label="Time with optional seconds"
                  kind="time"
                  precision="optional"
                  value={preciseTime}
                  onChange={setPreciseTime}
                />
                <DateField
                  label="Date and time"
                  kind="datetime-local"
                  value={datetime}
                  onChange={setDatetime}
                />
                <DateRange
                  label="Date range"
                  start={range.start}
                  end={range.end}
                  onChange={setRange}
                />
                <DateRange
                  label="Datetime range"
                  kind="datetime-local"
                  precision="optional"
                  timezone="Asia/Jakarta"
                  start={dateTimeRange.start}
                  end={dateTimeRange.end}
                  onChange={setDateTimeRange}
                />
                <DateRange
                  label="Time-only range"
                  kind="time"
                  allowOvernight
                  start={timeRange.start}
                  end={timeRange.end}
                  onChange={setTimeRange}
                />
              </CardContent>
            </Card>
          )}
        </div>
      )}
      {show('tables') && <TableSpecimen />}
    </div>
  )
}

function ShellMotionPreview() {
  const { reducedMotion, setReducedMotion } = usePreviewState()
  return (
    <section
      aria-label="Shell motion previews"
      className="grid gap-3 lg:grid-cols-2"
    >
      <Card>
        <CardHeader>
          <CardTitle>Motion preference</CardTitle>
          <CardDescription>
            Local preview only. No deployment or account settings change.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex min-h-11 items-center justify-between gap-3">
            <Label htmlFor="preview-motion">Test reduced motion</Label>
            <Switch
              id="preview-motion"
              checked={reducedMotion}
              onCheckedChange={setReducedMotion}
            />
          </div>
        </CardContent>
      </Card>
      <MotionInspection />
    </section>
  )
}

export function PreviewGuide() {
  return (
    <div className="space-y-4">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <BookOpen className="size-5" /> Preview guide
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          How to inspect the foundation.
        </p>
      </header>
      <Card>
        <CardHeader>
          <CardTitle>Review workflow</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p>
            Open Components to exercise controls and confirmations. Collapse the
            desktop sidebar; on mobile open the navigation sheet.
          </p>
          <p>
            In Components → Shell & navigation, switch between Teams ON and OFF
            to inspect the workspace and Guide positions. These are synthetic
            design states, not grants.
          </p>
          <Button variant="outline" asChild>
            <Link to="/preview/components" search={{ section: 'all' }}>
              Go to components
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
