import { useSidebar } from '@/components/ui/sidebar-context'
import { lazy, Suspense, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  Blocks,
  CheckCircle2,
  ClipboardCheck,
  CloudOff,
  FolderOpen,
  LayoutDashboard,
  ListChecks,
  Moon,
  PanelTop,
  Plus,
  Settings2,
  Sun,
  Trash2,
} from 'lucide-react'
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Field,
  FieldSet,
  FieldLegend,
  FieldGroup,
  FieldLabel,
  FieldDescription,
  FieldError,
} from '@/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
  InputGroupButton,
} from '@/components/ui/input-group'
import {
  NativeSelect,
  NativeSelectOptGroup,
  NativeSelectOption,
} from '@/components/ui/native-select'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Slider } from '@/components/ui/slider'
import { Toggle } from '@/components/ui/toggle'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import {
  Combobox,
  ComboboxInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxList,
  ComboboxItem,
} from '@/components/ui/combobox'
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from '@/components/ui/input-otp'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import {
  Breadcrumb,
  BreadcrumbList,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbPage,
  BreadcrumbSeparator,
  BreadcrumbEllipsis,
} from '@/components/ui/breadcrumb'
import { ButtonGroup, ButtonGroupSeparator } from '@/components/ui/button-group'
import {
  Item,
  ItemGroup,
  ItemContent,
  ItemTitle,
  ItemDescription,
  ItemMedia,
  ItemActions,
} from '@/components/ui/item'
import { Kbd, KbdGroup } from '@/components/ui/kbd'
import {
  Menubar,
  MenubarContent,
  MenubarMenu,
  MenubarItem,
  MenubarTrigger,
  MenubarSeparator,
  MenubarShortcut,
} from '@/components/ui/menubar'
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuList,
  NavigationMenuTrigger,
  NavigationMenuLink,
} from '@/components/ui/navigation-menu'
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination'
import { ScrollArea } from '@/components/ui/scroll-area'
import { DirectionProvider } from '@/components/ui/direction'
import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from '@/components/ui/alert-dialog'
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from '@/components/ui/hover-card'
import { Progress } from '@/components/ui/progress'
import { Spinner } from '@/components/ui/spinner'
import { AspectRatio } from '@/components/ui/aspect-ratio'
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from '@/components/ui/carousel'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  ChartLegend,
  ChartLegendContent,
  type ChartConfig,
} from '@/components/ui/chart'
import {
  ResizablePanelGroup,
  ResizablePanel,
  ResizableHandle,
} from '@/components/ui/resizable'
import {
  SidebarProvider,
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarTrigger,
  SidebarInset,
} from '@/components/ui/sidebar'
import { useTheme } from '@/lib/theme-context'
import { useIsMobile } from '@/hooks/use-mobile'

const Communication = lazy(() => import('./registry-communication-specimen'))
const families = [
  { key: 'forms', label: 'Forms and inputs', icon: ListChecks, count: 9 },
  {
    key: 'navigation',
    label: 'Navigation and disclosure',
    icon: PanelTop,
    count: 9,
  },
  {
    key: 'feedback',
    label: 'Overlay and feedback',
    icon: ClipboardCheck,
    count: 6,
  },
  { key: 'media', label: 'Data and media', icon: LayoutDashboard, count: 6 },
  {
    key: 'communication',
    label: 'Communication primitives',
    icon: Blocks,
    count: 8,
  },
] as const
type Family = (typeof families)[number]['key']

export function Specimen({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="min-w-0 space-y-4">{children}</CardContent>
    </Card>
  )
}
const Grid = ({ children }: { children: ReactNode }) => (
  <div className="grid min-w-0 gap-4 xl:grid-cols-2">{children}</div>
)

function Forms() {
  const [region, setRegion] = useState('Asia/Jakarta')
  const [retention, setRetention] = useState([45])
  const [permission, setPermission] = useState('invite')
  const [otp, setOtp] = useState('')
  const [url, setUrl] = useState('http://localhost:8080')
  const [checked, setChecked] = useState(false)
  const [handle, setHandle] = useState('raka.pratama')
  const [handleChecked, setHandleChecked] = useState(false)
  const [mode, setMode] = useState('list')
  const regions = ['Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura', 'UTC']
  const invalid = !url.startsWith('https://')
  return (
    <Grid>
      <Specimen
        title="Field and field groups"
        description="Readable labels, help text, required and invalid states."
      >
        <FieldSet>
          <FieldLegend>Workspace routing</FieldLegend>
          <FieldGroup className="gap-4">
            <Field>
              <FieldLabel htmlFor="registry-slug">Workspace slug</FieldLabel>
              <Input
                id="registry-slug"
                defaultValue="ops-desk"
                aria-describedby="slug-help"
                required
              />
              <FieldDescription id="slug-help">
                Lowercase alphanumerics and hyphens.
              </FieldDescription>
            </Field>
            <Field data-invalid={checked && invalid}>
              <FieldLabel htmlFor="registry-endpoint">
                Webhook endpoint
              </FieldLabel>
              <Input
                id="registry-endpoint"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value)
                  setChecked(false)
                }}
                aria-invalid={checked && invalid}
                aria-describedby={
                  checked && invalid ? 'endpoint-error' : undefined
                }
              />
              {checked && invalid && (
                <FieldError id="endpoint-error">
                  HTTPS is required for external hooks.
                </FieldError>
              )}
            </Field>
            <Field>
              <FieldLabel htmlFor="registry-provisioned">
                Provisioned region
              </FieldLabel>
              <Input
                id="registry-provisioned"
                disabled
                value="ap-southeast-3"
              />
            </Field>
          </FieldGroup>
        </FieldSet>
        <Button onClick={() => setChecked(true)}>Validate endpoint</Button>
        {checked && !invalid && (
          <p role="status" className="text-sm text-success">
            Endpoint passes local format check.
          </p>
        )}
      </Specimen>
      <Specimen
        title="Input group and native select"
        description="Affixes and actions share one focus boundary."
      >
        <Field>
          <FieldLabel htmlFor="registry-subdomain">Portal subdomain</FieldLabel>
          <InputGroup>
            <InputGroupInput id="registry-subdomain" defaultValue="ops-desk" />
            <InputGroupAddon>
              <InputGroupText>https://</InputGroupText>
            </InputGroupAddon>
            <InputGroupAddon align="inline-end">
              <InputGroupText>.demo</InputGroupText>
            </InputGroupAddon>
          </InputGroup>
        </Field>
        <Field>
          <FieldLabel htmlFor="registry-user-handle">Handle</FieldLabel>
          <InputGroup>
            <InputGroupInput
              id="registry-user-handle"
              value={handle}
              onChange={(e) => {
                setHandle(e.target.value)
                setHandleChecked(false)
              }}
            />
            <InputGroupAddon>
              <InputGroupText>@</InputGroupText>
            </InputGroupAddon>
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                aria-label="Check handle"
                size="sm"
                onClick={() => setHandleChecked(true)}
              >
                Check
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
          {handleChecked && (
            <FieldDescription role="status">
              {/^[a-z0-9.-]+$/.test(handle)
                ? 'Local format accepted; availability is not checked.'
                : 'Use lowercase letters, digits, dots or hyphens.'}
            </FieldDescription>
          )}
        </Field>
        <Field>
          <FieldLabel htmlFor="registry-session">Session policy</FieldLabel>
          <NativeSelect
            id="registry-session"
            className="w-full"
            defaultValue="strict"
          >
            <NativeSelectOptGroup label="Retention">
              <NativeSelectOption value="strict">
                Strict (8h)
              </NativeSelectOption>
              <NativeSelectOption value="standard">
                Standard (24h)
              </NativeSelectOption>
              <NativeSelectOption disabled value="unlimited">
                Unlimited (locked)
              </NativeSelectOption>
            </NativeSelectOptGroup>
          </NativeSelect>
        </Field>
      </Specimen>
      <Specimen
        title="Radio group"
        description="Select exactly one eligible enrollment policy."
      >
        <RadioGroup
          value={permission}
          onValueChange={setPermission}
          aria-label="Enrollment policy"
        >
          {[
            [
              'invite',
              'Invite only',
              'Administrators issue time-limited invitations.',
            ],
            [
              'domain',
              'Verified domain auto-join',
              'Requires a domain policy.',
            ],
            ['signup', 'Open sign-up', 'Locked by workspace policy.'],
          ].map(([value, label, detail]) => (
            <label
              key={value}
              htmlFor={'policy-' + value}
              className={
                'flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border p-3 ' +
                (permission === value ? 'border-ring bg-accent/50' : '') +
                (value === 'signup' ? ' opacity-60 cursor-not-allowed' : '')
              }
            >
              <RadioGroupItem
                id={'policy-' + value}
                value={value}
                disabled={value === 'signup'}
                className="mt-0.5"
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium">{label}</span>
                <span className="block text-xs text-muted-foreground">
                  {detail}
                </span>
              </span>
            </label>
          ))}
        </RadioGroup>
      </Specimen>
      <Specimen
        title="Slider and toggles"
        description="Keyboard-adjustable value and mutually exclusive display."
      >
        <div className="flex justify-between gap-3 text-sm">
          <Label htmlFor="registry-retention">Session idle timeout</Label>
          <span className="font-mono text-accent-foreground">
            {retention[0]} min
          </span>
        </div>
        <Slider
          id="registry-retention"
          aria-label="Session idle timeout"
          min={5}
          max={120}
          step={5}
          value={retention}
          onValueChange={setRetention}
          className="min-h-11"
        />
        <p className="flex justify-between text-xs text-muted-foreground">
          <span>5m</span>
          <span>120m</span>
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Toggle variant="outline" aria-label="Audit lock">
            <CheckCircle2 /> Audit lock
          </Toggle>
          <ToggleGroup
            type="single"
            value={mode}
            onValueChange={(v) => {
              if (v) setMode(v)
            }}
            variant="outline"
            aria-label="Record layout"
          >
            <ToggleGroupItem value="list">List</ToggleGroupItem>
            <ToggleGroupItem value="grid">Grid</ToggleGroupItem>
            <ToggleGroupItem value="split" disabled>
              Split
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </Specimen>
      <Specimen
        title="Searchable combobox"
        description="Search by region; keyboard, empty result and cleared selection."
      >
        <Field>
          <FieldLabel htmlFor="registry-region">Time zone region</FieldLabel>
          <Combobox
            items={regions}
            value={region}
            onValueChange={(v) => setRegion(v ?? '')}
          >
            <ComboboxInput
              id="registry-region"
              placeholder="Search region"
              showClear
            />
            <ComboboxContent>
              <ComboboxEmpty>No matching region found.</ComboboxEmpty>
              <ComboboxList>
                {(value: string) => (
                  <ComboboxItem
                    key={value}
                    value={value}
                    className="min-h-11 sm:min-h-9"
                  >
                    {value}
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
          <FieldDescription>Selected: {region || 'None'}</FieldDescription>
        </Field>
      </Specimen>
      <Specimen
        title="Input OTP"
        description="One logical six-digit input; retain paste and browser autofill."
      >
        <Field>
          <FieldLabel htmlFor="registry-otp">Verification code</FieldLabel>
          <InputOTP
            id="registry-otp"
            maxLength={6}
            value={otp}
            onChange={setOtp}
            autoComplete="one-time-code"
            inputMode="numeric"
            pattern="^[0-9]*$"
          >
            <InputOTPGroup>
              {Array.from({ length: 6 }, (_, index) => (
                <InputOTPSlot key={index} index={index} />
              ))}
            </InputOTPGroup>
          </InputOTP>
          <FieldDescription>{otp.length} of 6 digits entered.</FieldDescription>
        </Field>
        <Field data-invalid>
          <FieldLabel htmlFor="registry-otp-error">
            Invalid recovery challenge
          </FieldLabel>
          <InputOTP
            id="registry-otp-error"
            maxLength={6}
            value="999999"
            aria-invalid
          >
            <InputOTPGroup>
              {Array.from({ length: 6 }, (_, index) => (
                <InputOTPSlot key={index} index={index} aria-invalid />
              ))}
            </InputOTPGroup>
          </InputOTP>
          <FieldError>Code expired or incorrect.</FieldError>
        </Field>
        <Field>
          <FieldLabel htmlFor="registry-otp-disabled">
            Locked during cooldown
          </FieldLabel>
          <InputOTP id="registry-otp-disabled" maxLength={6} disabled value="">
            <InputOTPGroup>
              {Array.from({ length: 6 }, (_, index) => (
                <InputOTPSlot key={index} index={index} />
              ))}
            </InputOTPGroup>
          </InputOTP>
          <FieldDescription>Retry available after cooldown.</FieldDescription>
        </Field>
      </Specimen>
    </Grid>
  )
}

function Navigation() {
  const [page, setPage] = useState(2)
  const [action, setAction] = useState('No action selected')
  const [rtl, setRtl] = useState(false)
  const pages = Array.from({ length: 12 }, (_, i) => i + 1)
  const visible = pages.filter((n) => Math.abs(n - page) <= 1)
  return (
    <Grid>
      <Specimen
        title="Menubar and navigation menu"
        description="Actual Radix menu actions with focus and selection."
      >
        <Menubar>
          <MenubarMenu>
            <MenubarTrigger>File</MenubarTrigger>
            <MenubarContent>
              <MenubarItem onSelect={() => setAction('New token draft')}>
                New token <MenubarShortcut>⌘N</MenubarShortcut>
              </MenubarItem>
              <MenubarItem disabled>Export approved audit</MenubarItem>
            </MenubarContent>
          </MenubarMenu>
          <MenubarMenu>
            <MenubarTrigger>Edit</MenubarTrigger>
            <MenubarContent>
              <MenubarItem onSelect={() => setAction('Renamed local draft')}>
                Rename
              </MenubarItem>
              <MenubarSeparator />
              <MenubarItem onSelect={() => setAction('Draft selected')}>
                Select draft
              </MenubarItem>
            </MenubarContent>
          </MenubarMenu>
          <MenubarMenu>
            <MenubarTrigger>View</MenubarTrigger>
            <MenubarContent>
              <MenubarItem onSelect={() => setAction('Opened preview')}>
                Preview
              </MenubarItem>
            </MenubarContent>
          </MenubarMenu>
        </Menubar>
        <NavigationMenu viewport={false} className="max-w-full">
          <NavigationMenuList>
            <NavigationMenuItem>
              <NavigationMenuTrigger className="min-h-11 sm:min-h-9">
                Modules
              </NavigationMenuTrigger>
              <NavigationMenuContent className="min-w-44">
                <NavigationMenuLink asChild>
                  <button
                    type="button"
                    onClick={() => setAction('Members selected')}
                  >
                    Members
                  </button>
                </NavigationMenuLink>
                <NavigationMenuLink asChild>
                  <button
                    type="button"
                    onClick={() => setAction('Activity selected')}
                  >
                    Activity
                  </button>
                </NavigationMenuLink>
              </NavigationMenuContent>
            </NavigationMenuItem>
            <NavigationMenuItem>
              <NavigationMenuLink asChild>
                <button
                  type="button"
                  className="min-h-11 sm:min-h-9"
                  onClick={() => setAction('Guide selected')}
                >
                  Guide
                </button>
              </NavigationMenuLink>
            </NavigationMenuItem>
          </NavigationMenuList>
        </NavigationMenu>
        <p aria-live="polite" className="text-sm text-muted-foreground">
          {action}
        </p>
      </Specimen>
      <Specimen
        title="Breadcrumb, shortcuts and buttons"
        description="Truncated context, compact peer controls and meaningful shortcuts."
      >
        <Breadcrumb>
          <BreadcrumbList className="min-w-0">
            <BreadcrumbItem>
              <BreadcrumbLink
                href="/"
                onClick={(e) => {
                  e.preventDefault()
                  setAction('Console selected')
                }}
              >
                Console
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbEllipsis />
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbLink
                href="/"
                onClick={(e) => {
                  e.preventDefault()
                  setAction('Security selected')
                }}
              >
                Security
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>Recovery codes</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        <KbdGroup>
          <Kbd>⌘K</Kbd>
          <Kbd>Esc</Kbd>
          <Kbd>↵</Kbd>
        </KbdGroup>
        <ButtonGroup>
          <Button size="sm" onClick={() => setAction('Draft saved locally')}>
            Save draft
          </Button>
          <ButtonGroupSeparator />
          <Button
            size="sm"
            variant="outline"
            onClick={() => setAction('Publish preview selected')}
          >
            Publish preview
          </Button>
        </ButtonGroup>
      </Specimen>
      <Specimen
        title="Accordion and item"
        description="Expand detail or invoke independent row actions."
      >
        <Accordion type="single" collapsible defaultValue="session">
          <AccordionItem value="session">
            <AccordionTrigger className="min-h-11">
              Session retention
            </AccordionTrigger>
            <AccordionContent>
              Active tokens expire after 14 days idle.
            </AccordionContent>
          </AccordionItem>
          <AccordionItem value="webhook">
            <AccordionTrigger className="min-h-11">
              Webhook signing
            </AccordionTrigger>
            <AccordionContent>
              Configure signature verification for each endpoint.
            </AccordionContent>
          </AccordionItem>
        </Accordion>
        <ItemGroup>
          <Item variant="outline">
            <ItemMedia variant="icon">
              <Settings2 />
            </ItemMedia>
            <ItemContent>
              <ItemTitle>Workspace preferences</ItemTitle>
              <ItemDescription>Current preview settings</ItemDescription>
            </ItemContent>
            <ItemActions>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setAction('Editing local preferences')}
              >
                Edit
              </Button>
            </ItemActions>
          </Item>
        </ItemGroup>
      </Specimen>
      <Specimen
        title="Pagination and scroll area"
        description="Bounded page traversal and long list without page overflow."
      >
        <Pagination>
          <PaginationContent>
            <PaginationItem>
              <PaginationPrevious
                href="#registry-pages"
                text="Prev"
                aria-disabled={page === 1}
                className={page === 1 ? 'pointer-events-none opacity-50' : ''}
                onClick={(e) => {
                  e.preventDefault()
                  setPage((p) => Math.max(1, p - 1))
                }}
              />
            </PaginationItem>
            {visible.map((n) => (
              <PaginationItem
                key={n}
                className={n !== page ? 'hidden min-[460px]:block' : ''}
              >
                <PaginationLink
                  isActive={page === n}
                  href="#registry-pages"
                  onClick={(e) => {
                    e.preventDefault()
                    setPage(n)
                  }}
                >
                  {n}
                </PaginationLink>
              </PaginationItem>
            ))}
            <PaginationItem>
              <PaginationNext
                href="#registry-pages"
                aria-disabled={page === 12}
                className={page === 12 ? 'pointer-events-none opacity-50' : ''}
                onClick={(e) => {
                  e.preventDefault()
                  setPage((p) => Math.min(12, p + 1))
                }}
              />
            </PaginationItem>
          </PaginationContent>
        </Pagination>
        <p
          id="registry-pages"
          className="text-center text-xs text-muted-foreground"
        >
          Page {page} of 12 · 10 records each (synthetic)
        </p>
        <ScrollArea
          className="h-36 rounded-lg border p-1.5"
          tabIndex={0}
          aria-label="Release change history"
        >
          <div className="space-y-1 pe-2">
            {Array.from({ length: 10 }, (_, i) => (
              <div
                key={i}
                className="flex min-h-10 items-center justify-between gap-2 rounded-md border px-2 text-sm"
              >
                <span>
                  Release {2}.{4 - (i % 5)}.{10 - i}
                </span>
                <Badge variant="outline">Reviewed</Badge>
              </div>
            ))}
          </div>
        </ScrollArea>
      </Specimen>
      <Specimen
        title="Direction"
        description="The shared Direction provider adjusts direction-sensitive controls."
      >
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="registry-rtl">Right-to-left preview</Label>
          <Switch id="registry-rtl" checked={rtl} onCheckedChange={setRtl} />
        </div>
        <DirectionProvider dir={rtl ? 'rtl' : 'ltr'}>
          <div
            dir={rtl ? 'rtl' : 'ltr'}
            className="rounded-lg border p-4 text-start"
          >
            <p className="font-medium">
              {rtl ? 'إعدادات الحساب' : 'Account settings'}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {rtl ? 'تخطيط واتجاه متجاوب' : 'Direction-aware layout'}
            </p>
            <ButtonGroup className="mt-4">
              <Button
                size="sm"
                onClick={() => setAction('Direction preview saved')}
              >
                {rtl ? 'حفظ' : 'Save'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setAction('Direction preview cancelled')}
              >
                {rtl ? 'إلغاء' : 'Cancel'}
              </Button>
            </ButtonGroup>
          </div>
        </DirectionProvider>
      </Specimen>
    </Grid>
  )
}

function Feedback() {
  const [revoked, setRevoked] = useState(false)
  const [progress, setProgress] = useState(68)
  const [webhook, setWebhook] = useState(false)
  const [draft, setDraft] = useState('https://hooks.example.test')
  const [saved, setSaved] = useState('')
  return (
    <Grid>
      <Specimen
        title="Alert dialog"
        description="Bounded destructive confirmation; Cancel is safe default."
      >
        <div className="flex items-center justify-between gap-2 rounded-lg border p-3">
          <div className="min-w-0">
            <p className="font-medium text-sm">Integration token</p>
            <p className="font-mono text-xs text-muted-foreground">tok_81a2</p>
          </div>
          <Badge variant="outline">{revoked ? 'Revoked' : 'Active'}</Badge>
        </div>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="destructive" disabled={revoked}>
              <Trash2 /> Revoke token
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Revoke API token?</AlertDialogTitle>
              <AlertDialogDescription>
                Requests using tok_81a2 will fail immediately. This preview
                affects only synthetic data.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                onClick={() => setRevoked(true)}
              >
                Revoke
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        {revoked && (
          <Button variant="outline" onClick={() => setRevoked(false)}>
            Restore demo fixture
          </Button>
        )}
      </Specimen>
      <Specimen
        title="Drawer"
        description="Native drag and dismissal from bottom; save or cancel explicit."
      >
        <Drawer>
          <DrawerTrigger asChild>
            <Button variant="outline">Webhook details</Button>
          </DrawerTrigger>
          <DrawerContent className="mx-auto max-w-lg">
            <DrawerHeader>
              <DrawerTitle>Webhook details</DrawerTitle>
              <DrawerDescription>
                Set a synthetic endpoint. No remote requests are sent.
              </DrawerDescription>
            </DrawerHeader>
            <div className="px-4">
              <Field>
                <FieldLabel htmlFor="drawer-endpoint">Endpoint URL</FieldLabel>
                <Input
                  id="drawer-endpoint"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                />
              </Field>
            </div>
            <DrawerFooter>
              <DrawerClose asChild>
                <Button onClick={() => setSaved(draft)}>Save changes</Button>
              </DrawerClose>
              <DrawerClose asChild>
                <Button
                  variant="outline"
                  onClick={() =>
                    setDraft(saved || 'https://hooks.example.test')
                  }
                >
                  Cancel
                </Button>
              </DrawerClose>
            </DrawerFooter>
          </DrawerContent>
        </Drawer>
        {saved && (
          <p role="status" className="break-all text-sm text-success">
            Saved locally: {saved}
          </p>
        )}
      </Specimen>
      <Specimen
        title="Hover card"
        description="Keyboard and hover disclosure. Tap the profile button on touch."
      >
        <HoverCard>
          <HoverCardTrigger asChild>
            <Button variant="link" className="px-0">
              @raka.pratama
            </Button>
          </HoverCardTrigger>
          <HoverCardContent className="w-64 max-w-[calc(100vw-2rem)] rounded-popover shadow-inspector">
            <div className="flex gap-3">
              <div className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-accent-foreground">
                RP
              </div>
              <div>
                <p className="font-medium text-sm">Raka Pratama</p>
                <p className="text-xs text-muted-foreground">
                  Security Operations · Jakarta
                </p>
                <p className="mt-1 text-xs">Joined Dec 2025</p>
              </div>
            </div>
          </HoverCardContent>
        </HoverCard>
        <details className="rounded-lg border p-3 text-sm">
          <summary className="cursor-pointer font-medium">
            Profile details (touch alternative)
          </summary>
          <p className="mt-2 text-muted-foreground">
            Raka Pratama · Security Operations · Jakarta
          </p>
        </details>
      </Specimen>
      <Specimen
        title="Empty and contextual loading"
        description="Task-oriented empty state instead of a decorative card."
      >
        {webhook ? (
          <div className="flex justify-between items-center rounded-lg border p-3">
            <p className="text-sm">Local endpoint created.</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setWebhook(false)}
            >
              Reset
            </Button>
          </div>
        ) : (
          <Empty className="border border-dashed p-5">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <CloudOff />
              </EmptyMedia>
              <EmptyTitle>No webhook endpoints</EmptyTitle>
              <EmptyDescription>
                Create an endpoint to receive workspace events.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button onClick={() => setWebhook(true)}>
                <Plus /> Add endpoint
              </Button>
            </EmptyContent>
          </Empty>
        )}
        <div
          className="flex items-center gap-3 rounded-lg border p-3"
          aria-label="Loading user record"
          aria-busy="true"
        >
          <Skeleton className="size-10 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3 w-3/5" />
            <Skeleton className="h-3 w-2/5" />
          </div>
        </div>
      </Specimen>
      <Specimen
        title="Progress and spinner"
        description="Visible state and independent control."
      >
        <div className="flex justify-between text-sm">
          <span>Export archive</span>
          <span className="font-mono">{progress}%</span>
        </div>
        <Progress value={progress} aria-label="Export archive progress" />
        <Button
          variant="outline"
          onClick={() =>
            setProgress((p) => (p === 100 ? 0 : Math.min(p + 16, 100)))
          }
        >
          {progress === 100 ? (
            'Reset export fixture'
          ) : (
            <>
              <Spinner /> Advance preview
            </>
          )}
        </Button>
        <p className="text-xs text-muted-foreground">
          {progress === 100
            ? 'Local fixture completed.'
            : 'Simulated progress only; no job was submitted.'}
        </p>
      </Specimen>
    </Grid>
  )
}

const chartConfig = {
  passkey: { label: 'Passkey', color: 'var(--chart-1)' },
  totp: { label: 'TOTP', color: 'var(--chart-2)' },
  challenged: { label: 'Challenged', color: 'var(--chart-3)' },
} satisfies ChartConfig
const accessData = [
  { day: 'Mon', passkey: 260, totp: 128, challenged: 14 },
  { day: 'Tue', passkey: 300, totp: 142, challenged: 16 },
  { day: 'Wed', passkey: 280, totp: 120, challenged: 18 },
  { day: 'Thu', passkey: 310, totp: 130, challenged: 20 },
  { day: 'Fri', passkey: 270, totp: 120, challenged: 16 },
]
function DataMedia() {
  const isMobile = useIsMobile()
  const [showChart, setShowChart] = useState(true)
  return (
    <Grid>
      <Specimen
        title="Aspect ratio and carousel"
        description="Swipe or use arrows; meaningful content rather than decorative graphics."
      >
        <Carousel className="min-w-0" opts={{ align: 'start' }}>
          <CarouselContent>
            {[
              [
                'Retention policy',
                '90-day archive window',
                'Hot 30d · Warm 60d',
              ],
              [
                'Permission scope',
                'Team workspace',
                'Effective policy resolved on server',
              ],
              [
                'Notification queue',
                'Export completion',
                'Expiry recorded per artifact',
              ],
            ].map(([tag, title, description]) => (
              <CarouselItem key={tag}>
                <AspectRatio ratio={16 / 9}>
                  <div className="flex h-full min-w-0 flex-col justify-between overflow-hidden rounded-xl border bg-accent/45 p-3 sm:p-5">
                    <Badge className="self-start" variant="outline">
                      {tag}
                    </Badge>
                    <div>
                      <p className="font-semibold text-sm sm:text-base">
                        {title}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {description}
                      </p>
                    </div>
                  </div>
                </AspectRatio>
              </CarouselItem>
            ))}
          </CarouselContent>
          <div className="mt-3 flex justify-end gap-2">
            <CarouselPrevious className="static translate-y-0 translate-x-0" />
            <CarouselNext className="static translate-y-0 translate-x-0" />
          </div>
        </Carousel>
      </Specimen>
      <Specimen
        title="Chart"
        description="Five-day synthetic sign-in sample, with semantic legend and data alternative."
      >
        <div className="flex justify-between items-center gap-3">
          <Label htmlFor="registry-chart">Show sample data</Label>
          <Switch
            id="registry-chart"
            checked={showChart}
            onCheckedChange={setShowChart}
          />
        </div>
        {showChart ? (
          <>
            <ChartContainer
              config={chartConfig}
              className="h-[220px] w-full min-w-0"
            >
              <BarChart
                accessibilityLayer
                data={accessData}
                margin={{ left: 0, right: 0, top: 6 }}
              >
                <CartesianGrid vertical={false} />
                <XAxis dataKey="day" tickLine={false} axisLine={false} />
                <YAxis width={34} tickLine={false} axisLine={false} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <ChartLegend content={<ChartLegendContent />} />
                <Bar
                  dataKey="passkey"
                  stackId="total"
                  fill="var(--color-passkey)"
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="totp"
                  stackId="total"
                  fill="var(--color-totp)"
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="challenged"
                  stackId="total"
                  fill="var(--color-challenged)"
                  radius={[3, 3, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ChartContainer>
            <details>
              <summary className="cursor-pointer font-medium text-sm">
                Data summary
              </summary>
              <dl className="mt-2 space-y-1 text-sm">
                {[
                  ['Passkey', 1420],
                  ['TOTP', 640],
                  ['Challenged', 84],
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-3">
                    <dt>{label}</dt>
                    <dd className="font-mono">{value}</dd>
                  </div>
                ))}
              </dl>
            </details>
          </>
        ) : (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>No recorded sign-ins</EmptyTitle>
              <EmptyDescription>
                Choose a populated fixture to preview the chart.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </Specimen>
      <Specimen
        title="Resizable panels"
        description="Desktop split panes with focusable separator; mobile stacked panels."
      >
        <ResizablePanelGroup
          key={String(isMobile)}
          orientation={isMobile ? 'vertical' : 'horizontal'}
          className="h-[190px] rounded-xl border min-w-0"
        >
          <ResizablePanel defaultSize="38%" minSize="25%">
            <div className="h-full overflow-auto p-3 text-sm">
              <p className="font-medium">Navigator</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Drag or use arrow keys.
              </p>
            </div>
          </ResizablePanel>
          <ResizableHandle withHandle />
          <ResizablePanel defaultSize="62%" minSize="30%">
            <div className="h-full overflow-auto bg-muted/40 p-3 text-sm">
              <p className="font-medium">Inspector</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Reflows vertically on mobile.
              </p>
            </div>
          </ResizablePanel>
        </ResizablePanelGroup>
      </Specimen>
      <Specimen
        title="Sidebar"
        description="This gallery itself uses the new official sidebar primitive."
      >
        <div className="flex items-start gap-3 rounded-lg border bg-muted/30 p-4">
          <FolderOpen className="mt-0.5 size-5 shrink-0" />
          <div>
            <p className="font-medium text-sm">Navigation rails</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Use the header trigger to switch between the icon rail and
              expanded menu, or open the mobile sheet. The approved product
              shell remains separate.
            </p>
          </div>
        </div>
      </Specimen>
    </Grid>
  )
}

function FamilyNavigation({
  active,
  onChange,
}: {
  active: Family
  onChange: (family: Family) => void
}) {
  const { isMobile, setOpenMobile } = useSidebar()
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild size="lg" tooltip="Back to components">
              <Link to="/preview/components" search={{ section: 'all' }}>
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                  <ArrowLeft />
                </span>
                <span className="min-w-0 truncate">Back to components</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Registry primitives</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {families.map((f) => (
                <SidebarMenuItem key={f.key}>
                  <SidebarMenuButton
                    isActive={active === f.key}
                    tooltip={f.label}
                    onClick={() => {
                      onChange(f.key)
                      if (isMobile) setOpenMobile(false)
                    }}
                  >
                    <f.icon />
                    <span>{f.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <p className="px-2 py-1 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">
          Synthetic, development only
        </p>
      </SidebarFooter>
    </Sidebar>
  )
}
export function RegistrySpecimen() {
  const { family: active = 'forms' } = useSearch({ strict: false })
  const navigate = useNavigate()
  const setActive = (family: Family) =>
    void navigate({ to: '/preview/components/registry', search: { family } })
  const { resolvedTheme, setTheme } = useTheme()
  const family = families.find((f) => f.key === active)!
  return (
    <SidebarProvider>
      <FamilyNavigation active={active} onChange={setActive} />
      <SidebarInset className="min-w-0 bg-background">
        <section
          aria-label="Registry gallery"
          className="min-w-0 overflow-hidden rounded-none bg-card sm:m-3 sm:rounded-workspace sm:border sm:shadow-workspace"
        >
          <header className="flex min-h-14 items-center justify-between gap-2 border-b px-3 sm:px-5">
            <div className="flex min-w-0 items-center gap-2">
              <SidebarTrigger className="shrink-0" />
              <span className="truncate text-sm font-medium">
                Registry primitives
              </span>
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label={
                resolvedTheme === 'dark'
                  ? 'Switch to light theme'
                  : 'Switch to dark theme'
              }
              onClick={() =>
                setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')
              }
            >
              {resolvedTheme === 'dark' ? <Sun /> : <Moon />}
            </Button>
          </header>
          <div className="space-y-5 px-3 py-4 sm:p-5 lg:p-6">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-semibold tracking-tight sm:text-[30px]">
                  {family.label}
                </h1>
                <Badge variant="outline">{family.count} components</Badge>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                Live registry specimens · local synthetic states · no product
                API or permissions
              </p>
            </div>
            {active === 'forms' && <Forms />}
            {active === 'navigation' && <Navigation />}
            {active === 'feedback' && <Feedback />}
            {active === 'media' && <DataMedia />}
            {active === 'communication' && (
              <Suspense fallback={<Skeleton className="h-48 w-full" />}>
                <Communication />
              </Suspense>
            )}
          </div>
        </section>
      </SidebarInset>
    </SidebarProvider>
  )
}
