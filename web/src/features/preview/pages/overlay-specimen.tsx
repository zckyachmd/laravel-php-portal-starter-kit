import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import {
  AlertCircle,
  ArrowRight,
  Bell,
  CheckCircle2,
  FileText,
  PanelLeft,
  Search,
  UserRound,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Skeleton } from '@/components/ui/skeleton'
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert'
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import {
  Sheet,
  SheetBody,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import {
  Drawer,
  DrawerClose,
  DrawerBody,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useIsMobile } from '@/hooks/use-mobile'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { previewDraftState, type PreviewDraft } from './overlay-draft'

function focusSurface(event: Event) {
  event.preventDefault()
  if (event.target instanceof HTMLElement)
    event.target.focus({ preventScroll: true })
}
function SpecimenRow({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <div className="grid min-w-0 gap-2 border-b border-border/70 pb-3 last:border-b-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center xl:grid-cols-1 2xl:grid-cols-[minmax(0,1fr)_auto]">
      <div className="min-w-0">
        <h3 className="text-sm font-medium">{title}</h3>
        <p className="mt-0.5 text-xs text-muted-foreground leading-relaxed">
          {description}
        </p>
      </div>
      {children}
    </div>
  )
}
function FeedbackDialog({ error = false }: { error?: boolean }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline">
          {error ? 'View error' : 'View information'}
        </Button>
      </DialogTrigger>
      <DialogContent
        size="compact"
        tabIndex={-1}
        onOpenAutoFocus={focusSurface}
      >
        <DialogHeader className="pr-8">
          <DialogTitle>
            {error ? 'Preview unavailable' : 'About this preview'}
          </DialogTitle>
          <DialogDescription>
            {error
              ? 'The synthetic document could not be displayed. No records were changed.'
              : 'This is a local specimen of the shared portal. It uses simulated data rather than a production account.'}
          </DialogDescription>
        </DialogHeader>
        {error && (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertTitle>Unable to load document</AlertTitle>
            <AlertDescription>
              Choose Retry to display the local specimen again.
            </AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          {error ? (
            <>
              <DialogClose asChild>
                <Button variant="outline">Close</Button>
              </DialogClose>
              <DialogClose asChild>
                <Button onClick={() => toast.success('Local preview restored')}>
                  Retry preview
                </Button>
              </DialogClose>
            </>
          ) : (
            <DialogClose asChild>
              <Button>Got it</Button>
            </DialogClose>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
type Draft = PreviewDraft
const initialDraft: Draft = {
  name: 'Quarterly access review',
  description: 'Review team assignments and record any access changes.',
  enabled: true,
}
function usePreviewEditor() {
  const [open, setOpen] = useState(false)
  const [saved, setSaved] = useState<Draft>(initialDraft)
  const [draft, setDraft] = useState<Draft>(initialDraft)
  const [discardPrompt, setDiscardPrompt] = useState(false)
  const { dirty, valid } = previewDraftState(saved, draft)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const keepRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (discardPrompt) keepRef.current?.focus({ preventScroll: true })
  }, [discardPrompt])
  function onOpenChange(next: boolean) {
    if (next) {
      setDraft({ ...saved })
      setDiscardPrompt(false)
      setOpen(true)
    } else if (dirty) {
      setDiscardPrompt(true)
    } else setOpen(false)
  }
  function save() {
    if (!valid || !dirty) return
    setSaved({ ...draft, name: draft.name.trim() })
    setDiscardPrompt(false)
    setOpen(false)
    toast.success('Local draft saved')
  }
  function discard() {
    setDraft({ ...saved })
    setDiscardPrompt(false)
    setOpen(false)
  }
  return {
    open,
    saved,
    draft,
    setDraft,
    dirty,
    valid,
    discardPrompt,
    keepRef,
    cancelRef,
    onOpenChange,
    save,
    discard,
    keepEditing: () => {
      setDiscardPrompt(false)
      requestAnimationFrame(() =>
        cancelRef.current?.focus({ preventScroll: true }),
      )
    },
  }
}
function EditorFields({
  editor,
}: {
  editor: ReturnType<typeof usePreviewEditor>
}) {
  const id = useId()
  const { draft, setDraft } = editor
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor={id + '-name'}>
          Template name <span className="text-destructive">*</span>
        </Label>
        <Input
          id={id + '-name'}
          value={draft.name}
          required
          aria-invalid={!editor.valid}
          onChange={(event) => setDraft({ ...draft, name: event.target.value })}
        />
        {!editor.valid && (
          <p role="alert" className="text-xs text-destructive">
            Name is required.
          </p>
        )}
      </div>
      <div className="space-y-2">
        <Label htmlFor={id + '-description'}>Description</Label>
        <Textarea
          id={id + '-description'}
          rows={3}
          value={draft.description}
          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
        />
      </div>
      <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
        <div className="min-w-0">
          <Label htmlFor={id + '-enabled'}>Include archived teams</Label>
          <p className="text-xs text-muted-foreground mt-1">
            Only for this local preview.
          </p>
        </div>
        <Switch
          id={id + '-enabled'}
          checked={draft.enabled}
          onCheckedChange={(enabled) => setDraft({ ...draft, enabled })}
        />
      </div>
    </div>
  )
}
function EditorActions({
  editor,
}: {
  editor: ReturnType<typeof usePreviewEditor>
}) {
  return editor.discardPrompt ? (
    <div className="w-full min-w-0 space-y-2">
      <Alert className="py-2">
        <AlertCircle />
        <AlertTitle>Discard unsaved changes?</AlertTitle>
        <AlertDescription>
          Your last saved local draft stays unchanged.
        </AlertDescription>
      </Alert>
      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="outline"
          ref={editor.keepRef}
          onClick={editor.keepEditing}
        >
          Keep editing
        </Button>
        <Button type="button" variant="destructive" onClick={editor.discard}>
          Discard draft
        </Button>
      </div>
    </div>
  ) : (
    <>
      <Button
        ref={editor.cancelRef}
        type="button"
        variant="outline"
        onClick={() => editor.onOpenChange(false)}
      >
        Cancel
      </Button>
      <Button
        type="button"
        disabled={!editor.valid || !editor.dirty}
        onClick={editor.save}
      >
        Save changes
      </Button>
    </>
  )
}
function FormDialog() {
  const editor = usePreviewEditor()
  return (
    <Dialog open={editor.open} onOpenChange={editor.onOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline">Edit template</Button>
      </DialogTrigger>
      <DialogContent
        layout="scroll"
        tabIndex={-1}
        onOpenAutoFocus={focusSurface}
      >
        <DialogHeader>
          <DialogTitle>Edit review template</DialogTitle>
          <DialogDescription>Standard form · local preview</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <EditorFields editor={editor} />
        </DialogBody>
        <DialogFooter>
          <EditorActions editor={editor} />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
function Confirmation({ destructive = false }: { destructive?: boolean }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant={destructive ? 'destructive' : 'outline'}>
          {destructive ? 'Remove sample' : 'Confirm review'}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {destructive ? 'Remove sample record?' : 'Mark review complete?'}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {destructive
              ? 'Remove “Quarterly access review” from this synthetic preview. No real data is affected.'
              : 'Mark “Quarterly access review” as complete in this local preview.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant={destructive ? 'destructive' : 'default'}
            onClick={() =>
              toast.success(
                destructive
                  ? 'Sample removal confirmed'
                  : 'Preview review confirmed',
              )
            }
          >
            {destructive ? 'Remove sample' : 'Mark complete'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
function CriticalConfirmation() {
  const [value, setValue] = useState('')
  const id = useId()
  return (
    <AlertDialog
      onOpenChange={(open) => {
        if (open) setValue('')
      }}
    >
      <AlertDialogTrigger asChild>
        <Button variant="destructive">Critical confirmation</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Confirm archive?</AlertDialogTitle>
          <AlertDialogDescription>
            Demonstrate an irreversible-action confirmation with a synthetic
            template. Type ARCHIVE to unlock its action. This is not an API
            operation.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="min-w-0 space-y-2">
          <Label htmlFor={id}>Confirmation phrase</Label>
          <Input
            id={id}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="ARCHIVE"
            autoComplete="off"
          />
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={value !== 'ARCHIVE'}
            onClick={() => toast.success('Synthetic archive confirmed')}
          >
            Archive sample
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
const recordDetails = [
  ['Record ID', 'REV-2027-001'],
  ['Review scope', 'Application roles'],
  ['Review period', 'January – March 2027'],
  ['Status', 'Ready for review'],
  ['Owner', 'Preview team'],
  ['Review cadence', 'Quarterly'],
  ['Last updated', '23 Dec 2026, 08:30'],
  ['Created', '21 Dec 2026'],
  ['Change history', '3 local specimen events'],
  ['Retention', '90 days (sample policy)'],
  ['Notification', 'Preview only'],
  ['Data origin', 'Synthetic developer fixture'],
]
function DetailRows({ long = false }: { long?: boolean }) {
  return (
    <dl className="divide-y divide-border/60">
      {recordDetails
        .slice(0, long ? recordDetails.length : 6)
        .map(([label, value]) => (
          <div
            key={label}
            className="grid gap-1 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-start"
          >
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-medium text-sm break-words">{value}</dd>
          </div>
        ))}
    </dl>
  )
}
function DetailInspector() {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline">View details</Button>
      </SheetTrigger>
      <SheetContent
        presentation="inspector"
        tabIndex={-1}
        onOpenAutoFocus={focusSurface}
      >
        <SheetHeader>
          <SheetTitle>Review details</SheetTitle>
          <SheetDescription>
            REV-2027-001 · Read-only inspector
          </SheetDescription>
        </SheetHeader>
        <SheetBody className="space-y-4">
          <div className="rounded-lg border bg-card p-3 flex gap-3 items-center">
            <span className="grid size-10 place-items-center rounded-lg bg-muted">
              <FileText className="size-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold">Quarterly access review</h3>
              <Badge variant="outline" className="mt-1">
                Ready for review
              </Badge>
            </div>
          </div>
          <DetailRows long />
        </SheetBody>
      </SheetContent>
    </Sheet>
  )
}
function EditInspector() {
  const editor = usePreviewEditor()
  return (
    <Sheet open={editor.open} onOpenChange={editor.onOpenChange}>
      <SheetTrigger asChild>
        <Button variant="outline">Open edit sheet</Button>
      </SheetTrigger>
      <SheetContent
        presentation="wide-inspector"
        tabIndex={-1}
        onOpenAutoFocus={focusSurface}
      >
        <SheetHeader>
          <SheetTitle>Edit review template</SheetTitle>
          <SheetDescription>
            Wide task sheet · Body scrolls; actions remain visible.
          </SheetDescription>
        </SheetHeader>
        <SheetBody className="space-y-5">
          <EditorFields editor={editor} />
          <section
            aria-label="Review settings context"
            className="rounded-lg border p-4"
          >
            <h3 className="text-sm font-semibold">Review context</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Read-only system fields in this local specimen.
            </p>
            <DetailRows long />
          </section>
        </SheetBody>
        <SheetFooter className="flex-col-reverse sm:flex-row sm:justify-end">
          <EditorActions editor={editor} />
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
function QuickDetails() {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline">Quick details</Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={12}
        className="max-h-[var(--radix-popover-content-available-height)] max-w-[calc(100vw-24px)] overflow-hidden"
      >
        <div className="space-y-1">
          <h3 className="font-medium">Review context</h3>
          <p className="text-xs text-muted-foreground">
            Non-modal, anchored summary.
          </p>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain">
          <DetailRows />
        </div>
      </PopoverContent>
    </Popover>
  )
}
function BottomDrawer() {
  const [selection, setSelection] = useState('Comfortable')
  return (
    <Drawer>
      <DrawerTrigger asChild>
        <Button variant="outline">Open action drawer</Button>
      </DrawerTrigger>
      <DrawerContent
        className="mx-auto max-w-[420px]"
        tabIndex={-1}
        onOpenAutoFocus={focusSurface}
      >
        <DrawerHeader>
          <DrawerTitle>Table density</DrawerTitle>
          <DrawerDescription>
            Choose an action, or swipe down to dismiss.
          </DrawerDescription>
        </DrawerHeader>
        <div className="min-h-0 overflow-y-auto px-4 space-y-2 pb-4">
          {['Compact', 'Comfortable'].map((value) => (
            <DrawerClose asChild key={value}>
              <Button
                variant="outline"
                className="w-full justify-between"
                onClick={() => {
                  setSelection(value)
                  toast.success(value + ' preview selected')
                }}
              >
                {value}
                {selection === value && (
                  <CheckCircle2 className="text-primary" />
                )}
              </Button>
            </DrawerClose>
          ))}
        </div>
        <DrawerFooter className="border-t">
          <DrawerClose asChild>
            <Button variant="outline">Cancel</Button>
          </DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  )
}
function DocumentPreview() {
  const [state, setState] = useState('ready')
  return (
    <Dialog
      onOpenChange={(open) => {
        if (open) setState('ready')
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">Open preview</Button>
      </DialogTrigger>
      <DialogContent
        size="wide"
        layout="scroll"
        tabIndex={-1}
        onOpenAutoFocus={focusSurface}
      >
        <DialogHeader>
          <DialogTitle>Document preview</DialogTitle>
          <DialogDescription>
            Wide review · Choose any state to inspect its layout.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <Tabs value={state} onValueChange={setState}>
            <TabsList
              variant="line"
              className="w-full min-h-11 justify-between border-b"
            >
              <TabsTrigger value="ready" className="min-w-0 text-xs sm:text-sm">
                Ready
              </TabsTrigger>
              <TabsTrigger
                value="loading"
                className="min-w-0 text-xs sm:text-sm"
              >
                Loading
              </TabsTrigger>
              <TabsTrigger value="empty" className="min-w-0 text-xs sm:text-sm">
                Empty
              </TabsTrigger>
              <TabsTrigger value="error" className="min-w-0 text-xs sm:text-sm">
                Error
              </TabsTrigger>
            </TabsList>
            <TabsContent value="ready" className="pt-2">
              <article className="rounded-lg border bg-card p-4 sm:p-6 space-y-4">
                <div className="flex min-w-0 items-start gap-3">
                  <FileText className="size-5 mt-1 text-muted-foreground shrink-0" />
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold">
                      Quarterly access review
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Sample report · Synthetic data
                    </p>
                  </div>
                </div>
                <p className="text-sm">
                  Review active team membership and application roles. Confirm
                  assignments are necessary for each user.
                </p>
                <DetailRows />
              </article>
            </TabsContent>
            <TabsContent value="loading">
              <div
                role="status"
                aria-label="Simulated loading"
                className="rounded-lg border p-4 space-y-4"
              >
                <Skeleton className="h-6 w-2/3" />
                <Skeleton className="h-4 w-1/2" />
                {Array.from({ length: 5 }, (_, i) => (
                  <Skeleton key={i} className="h-9 w-full" />
                ))}
              </div>
            </TabsContent>
            <TabsContent value="empty">
              <Empty className="border min-h-48">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <FileText />
                  </EmptyMedia>
                  <EmptyTitle>No document available</EmptyTitle>
                  <EmptyDescription>
                    When a permitted document is available, it appears here.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            </TabsContent>
            <TabsContent value="error">
              <Alert variant="destructive">
                <AlertCircle />
                <AlertTitle>Preview unavailable</AlertTitle>
                <AlertDescription>
                  The local preview could not be displayed.
                </AlertDescription>
              </Alert>
              <Button
                variant="outline"
                className="mt-3"
                onClick={() => setState('ready')}
              >
                Retry preview
              </Button>
            </TabsContent>
          </Tabs>
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Close preview</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
function SizedDialog({
  size,
  label,
}: {
  size: 'sm' | 'md' | 'lg' | 'wide' | 'xl' | 'full'
  label: string
}) {
  const expanded = size === 'full' || size === 'xl'
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" className="w-full min-w-0">
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent
        size={size}
        layout="scroll"
        tabIndex={-1}
        onOpenAutoFocus={focusSurface}
      >
        <DialogHeader>
          <DialogTitle>{label} dialog</DialogTitle>
          <DialogDescription>
            Live size specimen ·{' '}
            {expanded
              ? 'long content and fixed actions'
              : 'content-sized with viewport clamp'}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <div className={expanded ? 'max-w-3xl mx-auto' : ''}>
            <DetailRows long={expanded} />
          </div>
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Close preview</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
function SizedConfirmation({
  size,
  label,
}: {
  size: 'sm' | 'md'
  label: string
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="outline" className="w-full min-w-0">
          {label}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent size={size}>
        <AlertDialogHeader>
          <AlertDialogTitle>Confirm sample review?</AlertDialogTitle>
          <AlertDialogDescription>
            Only the local specimen is affected. No data is changed.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => toast.success('Local review confirmed')}
          >
            Confirm
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
function SizedSheet({
  size,
  label,
}: {
  size: 'sm' | 'md' | 'lg' | 'xl'
  label: string
}) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline" className="w-full min-w-0">
          {label}
        </Button>
      </SheetTrigger>
      <SheetContent size={size} tabIndex={-1} onOpenAutoFocus={focusSurface}>
        <SheetHeader>
          <SheetTitle>{label} sheet</SheetTitle>
          <SheetDescription>
            Right inspector · edge-to-edge on phones.
          </SheetDescription>
        </SheetHeader>
        <SheetBody>
          <DetailRows long />
        </SheetBody>
        <SheetFooter>
          <SheetClose asChild>
            <Button variant="outline">Close preview</Button>
          </SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
function SizedDrawer({
  size,
  label,
  tall = false,
}: {
  size: 'sm' | 'md' | 'lg'
  label: string
  tall?: boolean
}) {
  return (
    <Drawer>
      <DrawerTrigger asChild>
        <Button variant="outline" className="w-full min-w-0">
          {label}
        </Button>
      </DrawerTrigger>
      <DrawerContent
        size={size}
        height={tall ? 'tall' : 'content'}
        tabIndex={-1}
        onOpenAutoFocus={focusSurface}
      >
        <DrawerHeader>
          <DrawerTitle>{label} drawer</DrawerTitle>
          <DrawerDescription>Bottom sheet · drag or close.</DrawerDescription>
        </DrawerHeader>
        <DrawerBody>
          {tall ? (
            <DetailRows long />
          ) : (
            <p className="text-muted-foreground">Content-sized task preview.</p>
          )}
        </DrawerBody>
        <DrawerFooter>
          <DrawerClose asChild>
            <Button variant="outline">Close preview</Button>
          </DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  )
}
function ControlSizeRow({ size }: { size: 'sm' | 'md' | 'lg' }) {
  const id = useId()
  const label = size.toUpperCase()
  return (
    <div className="grid min-w-0 items-start gap-2 border-b pb-3 last:border-b-0 last:pb-0 md:grid-cols-[70px_auto_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] md:items-center">
      <span className="text-xs font-semibold">
        {label}{' '}
        <span className="text-muted-foreground font-normal">
          {size === 'sm' ? 'Compact' : size === 'lg' ? 'Comfort' : 'Default'}
        </span>
      </span>
      <div>
        <Button
          size={size}
          onClick={() => toast.info(label + ' button selected')}
        >
          OK
        </Button>
      </div>
      <div className="min-w-0">
        <Label htmlFor={id}>Input {label}</Label>
        <Input
          id={id}
          controlSize={size}
          placeholder="Enter value"
          className="mt-1"
        />
      </div>
      <div className="min-w-0">
        <Label htmlFor={id + '-select'}>Select {label}</Label>
        <Select defaultValue="enabled">
          <SelectTrigger
            id={id + '-select'}
            size={size}
            className="w-full mt-1"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper" align="start">
            <SelectItem value="enabled">Enabled</SelectItem>
            <SelectItem value="disabled">Disabled</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="min-w-0">
        <Label htmlFor={id + '-native'}>Native {label}</Label>
        <NativeSelect
          id={id + '-native'}
          size={size}
          defaultValue="enabled"
          className="mt-1 w-full"
        >
          <NativeSelectOption value="enabled">Enabled</NativeSelectOption>
          <NativeSelectOption value="disabled">Disabled</NativeSelectOption>
        </NativeSelect>
      </div>
    </div>
  )
}
function SizeSpecimen() {
  return (
    <section aria-label="Component sizing" className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold">Component sizing</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Choose a size for the job, not a universal size. Open every real
          surface.
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Control density</CardTitle>
          <CardDescription>
            Compact 36, default 40, comfortable 44px desktop; 44/44/48px on
            touch. Buttons retain width even with short labels.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {(['sm', 'md', 'lg'] as const).map((size) => (
            <ControlSizeRow key={size} size={size} />
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">
              Extra compact & icon only
            </span>
            <Button
              size="xs"
              variant="outline"
              onClick={() => toast.info('Extra compact action')}
            >
              OK
            </Button>
            {(['icon-xs', 'icon-sm', 'icon', 'icon-lg'] as const).map(
              (size) => (
                <Button
                  key={size}
                  size={size}
                  variant="outline"
                  aria-label={size + ' size demonstration'}
                  onClick={() => toast.info(size)}
                >
                  <Search />
                </Button>
              ),
            )}
          </div>
        </CardContent>
      </Card>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader>
            <CardTitle>Dialog</CardTitle>
            <CardDescription>
              Desktop cap · full viewport only on request
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2">
            {(
              [
                ['sm', 'SM · 400'],
                ['md', 'MD · 448'],
                ['lg', 'LG · 640'],
                ['wide', 'Wide · 720'],
                ['xl', 'XL · 960'],
                ['full', 'Full screen'],
              ] as const
            ).map(([size, label]) => (
              <SizedDialog key={size} size={size} label={label} />
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>AlertDialog</CardTitle>
            <CardDescription>
              Short confirmation only; no XL/full
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2">
            <SizedConfirmation size="sm" label="SM · 320" />
            <SizedConfirmation size="md" label="MD · 384" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Sheet</CardTitle>
            <CardDescription>Inset right desktop, full mobile</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2">
            {(
              [
                ['sm', 'SM · 360'],
                ['md', 'MD · 480'],
                ['lg', 'LG · 640'],
                ['xl', 'XL · 832'],
              ] as const
            ).map(([size, label]) => (
              <SizedSheet key={size} size={size} label={label} />
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Drawer</CardTitle>
            <CardDescription>
              Bottom width and optional tall scroll
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2">
            <SizedDrawer size="sm" label="SM · 420" />
            <SizedDrawer size="md" label="MD · 512" />
            <SizedDrawer size="lg" label="LG · 640" />
            <SizedDrawer size="lg" label="Tall · 88%" tall />
          </CardContent>
        </Card>
      </div>
    </section>
  )
}
export function OverlaySpecimen() {
  return (
    <section aria-label="Overlay and preview components" className="space-y-3">
      <SizeSpecimen />
      <div>
        <h2 className="text-lg font-semibold">
          Dialogs, drawers, sheets & previews
        </h2>
        <p className="text-sm text-muted-foreground mt-1">
          Open each variant to inspect its real behavior. All actions use local
          synthetic data.
        </p>
      </div>
      <div className="grid items-start gap-3 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Dialog variants</CardTitle>
            <CardDescription>Centered, content-sized surfaces.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <SpecimenRow
              title="Information"
              description="Compact · one clear action"
            >
              <FeedbackDialog />
            </SpecimenRow>
            <SpecimenRow
              title="Recoverable error"
              description="Compact · retry or close"
            >
              <FeedbackDialog error />
            </SpecimenRow>
            <SpecimenRow
              title="Standard edit form"
              description="Validation and intentional draft discard"
            >
              <FormDialog />
            </SpecimenRow>
            <SpecimenRow
              title="Review preview"
              description="Wide · ready, loading, empty, error"
            >
              <DocumentPreview />
            </SpecimenRow>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Confirmation variants</CardTitle>
            <CardDescription>
              Safe initial focus, explicit outcome.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <SpecimenRow
              title="Confirm action"
              description="AlertDialog · cancel or mark complete"
            >
              <Confirmation />
            </SpecimenRow>
            <SpecimenRow
              title="Destructive"
              description="AlertDialog · removal target is explicit"
            >
              <Confirmation destructive />
            </SpecimenRow>
            <SpecimenRow
              title="Critical"
              description="Exact confirmation phrase"
            >
              <CriticalConfirmation />
            </SpecimenRow>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Sheet, drawer and details</CardTitle>
            <CardDescription>
              Responsive overlay surfaces, not duplicate dialogs.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <SpecimenRow
              title="Read-only inspector"
              description="Inset desktop · full-height mobile"
            >
              <DetailInspector />
            </SpecimenRow>
            <SpecimenRow
              title="Long edit sheet"
              description="Wide · body scroll and fixed actions"
            >
              <EditInspector />
            </SpecimenRow>
            <SpecimenRow
              title="Bottom action drawer"
              description="Real drag surface · swipe to dismiss"
            >
              <BottomDrawer />
            </SpecimenRow>
            <SpecimenRow
              title="Non-modal quick details"
              description="Anchored popover · no scrim"
            >
              <QuickDetails />
            </SpecimenRow>
          </CardContent>
        </Card>
      </div>
    </section>
  )
}
export function ShellSpecimen({
  teamsEnabled,
  onTeamsChange,
  collapsed,
  onCollapsedChange,
  unread,
  onResetNotice,
}: {
  teamsEnabled: boolean
  onTeamsChange: (value: boolean) => void
  collapsed: boolean
  onCollapsedChange: (value: boolean) => void
  unread: boolean
  onResetNotice: () => void
}) {
  const mobile = useIsMobile()
  const teamsId = useId()
  const railId = useId()
  return (
    <section aria-label="Portal shell preview">
      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-medium">
            Portal shell · live preview
          </h2>
          <CardDescription>
            These controls modify the real shell surrounding this page, not a
            duplicate mockup.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2 md:grid-cols-3">
            <div className="rounded-lg border p-3 flex min-w-0 items-center justify-between gap-3">
              <div className="min-w-0">
                <Label htmlFor={teamsId}>Teams mode</Label>
                <p className="text-xs text-muted-foreground mt-1">
                  {teamsEnabled
                    ? 'ON · team switcher in sidebar'
                    : 'OFF · Guide in footer position'}
                </p>
              </div>
              <Switch
                id={teamsId}
                checked={teamsEnabled}
                onCheckedChange={onTeamsChange}
              />
            </div>
            <div className="rounded-lg border p-3 flex min-w-0 items-center justify-between gap-3">
              <div className="min-w-0">
                <Label htmlFor={mobile ? undefined : railId}>Sidebar</Label>
                <p className="text-xs text-muted-foreground mt-1">
                  {mobile
                    ? 'Open mobile navigation from topbar'
                    : collapsed
                      ? 'Collapsed rail'
                      : 'Expanded navigation'}
                </p>
              </div>
              {mobile ? (
                <PanelLeft className="size-5 text-muted-foreground shrink-0" />
              ) : (
                <Switch
                  id={railId}
                  checked={collapsed}
                  onCheckedChange={onCollapsedChange}
                  aria-label="Collapse sidebar preview"
                />
              )}
            </div>
            <div className="rounded-lg border p-3 flex min-w-0 items-center justify-between gap-3">
              <div className="min-w-0">
                <Label>Notification specimen</Label>
                <p className="text-xs text-muted-foreground mt-1">
                  {unread
                    ? '1 unread · open the bell'
                    : 'All caught up · restore locally'}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={unread}
                onClick={onResetNotice}
              >
                Restore
              </Button>
            </div>
          </div>
          <div className="grid gap-2 text-sm sm:grid-cols-2 xl:grid-cols-4">
            <div className="flex items-start gap-2">
              <Search className="size-4 mt-0.5 text-muted-foreground shrink-0" />
              <span>Command search: use the sidebar or Ctrl/⌘ K.</span>
            </div>
            <div className="flex items-start gap-2">
              <Bell className="size-4 mt-0.5 text-muted-foreground shrink-0" />
              <span>
                Bell: compare All and Unread; select the notification.
              </span>
            </div>
            <div className="flex items-start gap-2">
              <UserRound className="size-4 mt-0.5 text-muted-foreground shrink-0" />
              <span>Account: open the actual avatar menu.</span>
            </div>
            <div className="flex items-start gap-2">
              <ArrowRight className="size-4 mt-0.5 text-muted-foreground shrink-0" />
              <span>
                Footer: compare copyright, release and live API status.
              </span>
            </div>
          </div>
        </CardContent>
      </Card>
    </section>
  )
}

export default function FoundationOverlayPreview({
  showShell = true,
  showOverlays = true,
  ...props
}: React.ComponentProps<typeof ShellSpecimen> & {
  showShell?: boolean
  showOverlays?: boolean
}) {
  return (
    <>
      {showShell && <ShellSpecimen {...props} />}
      {showOverlays && <OverlaySpecimen />}
    </>
  )
}
