import { CardSectionHeader } from '@/components/ui/card'
import {
  PageActionLayout,
  PageActionStatus,
} from '@/components/shared/page-action-dock'
import {
  pageActionLabels,
  pageActionState,
  pageActionDetail,
} from '@/components/shared/page-action-dock-state'
import {
  RowActionMenuContent,
  RowActionMenuItem,
} from '@/components/shared/action-menu'
import { useState, useSyncExternalStore, type ReactNode } from 'react'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  MeasuringStrategy,
  pointerWithin,
  closestCenter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type KeyboardCoordinateGetter,
} from '@dnd-kit/core'
import {
  ArrowDown,
  ArrowLeft,
  Info,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Ellipsis,
  GripVertical,
  Lock,
  Plus,
  ArrowRightLeft,
  Pencil,
  Trash2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Label } from '@/components/ui/label'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from '@/components/ui/popover'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  DropdownMenu,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useAuthLanguage } from '@/features/auth'
import {
  addContainer,
  canMove,
  deleteContainer,
  locationLabel,
  moveNode,
  siblings,
  stepNode,
  type NavNode,
  type Placement,
} from '../navigation-tree'
import { ModuleIcon } from './module-icons'

type OrganizerProps = {
  availableKeys: string[]
  tree: NavNode[]
  baseline: NavNode[]
  onChange: (tree: NavNode[]) => void
  dirty: boolean
  busy: boolean
  conflict: boolean
  onSave: () => void
  onCancel: () => void
  onReload: () => void
}
type Edit = {
  kind: 'group' | 'folder'
  id?: string
  parent: string | null
  label: string
  labelId: string
}
const dropId = (p: Placement) => JSON.stringify(p)
const collision: CollisionDetection = (args) =>
  args.pointerCoordinates ? pointerWithin(args) : closestCenter(args)
const WIDE_ORGANIZER = '(min-width: 1100px)'
const subscribeWide = (notify: () => void) => {
  const query = window.matchMedia(WIDE_ORGANIZER)
  query.addEventListener('change', notify)
  return () => query.removeEventListener('change', notify)
}
const wideSnapshot = () => window.matchMedia(WIDE_ORGANIZER).matches
const keyboardCoordinates: KeyboardCoordinateGetter = (
  event,
  { currentCoordinates, context },
) => {
  if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code))
    return
  if (!context.collisionRect) return
  event.preventDefault()
  const current = context.collisionRect
  const targets = context.droppableContainers
    .getEnabled()
    .flatMap((item) => {
      const rect = context.droppableRects.get(item.id)
      return rect ? [{ id: item.id, rect }] : []
    })
    .sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left)
  const down = event.code === 'ArrowDown' || event.code === 'ArrowRight'
  const currentIndex = targets.findIndex((item) => item.id === context.over?.id)
  const target =
    currentIndex >= 0
      ? targets[currentIndex + (down ? 1 : -1)]
      : down
        ? targets.find((item) => item.rect.top > current.top)
        : [...targets].reverse().find((item) => item.rect.top < current.top)
  if (!target) return
  return {
    x:
      currentCoordinates.x +
      target.rect.left +
      target.rect.width / 2 -
      (current.left + current.width / 2),
    y:
      currentCoordinates.y +
      target.rect.top +
      target.rect.height / 2 -
      (current.top + current.height / 2),
  }
}

export function NavigationOrganizer({
  availableKeys,
  tree,
  baseline,
  onChange,
  dirty,
  busy,
  conflict,
  onSave,
  onCancel,
  onReload,
}: OrganizerProps) {
  const { t } = useAuthLanguage()
  const [active, setActive] = useState<string | null>(null),
    [collapsed, setCollapsed] = useState<string[]>(() =>
      tree.filter((n) => n.locked && n.kind !== 'link').map((n) => n.id),
    ),
    [edit, setEdit] = useState<Edit | null>(null),
    [moving, setMoving] = useState<string | null>(null),
    [destination, setDestination] = useState<string | null>(null),
    [removing, setRemoving] = useState<string | null>(null),
    [announcement, setAnnouncement] = useState(''),
    [mobileView, setMobileView] = useState<'organize' | 'preview'>('organize'),
    [preview, setPreview] = useState<'before' | 'after' | 'commands'>('after')
  const wide = useSyncExternalStore(subscribeWide, wideSnapshot, () => false)
  const locale = t('en', 'id') as 'en' | 'id'
  const label = (node: NavNode) =>
    locale === 'id' ? node.label_id : node.label_en
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: keyboardCoordinates }),
  )
  const locked = busy || conflict
  function applyMove(id: string, p: Placement) {
    if (locked || !canMove(tree, id, p)) return
    onChange(moveNode(tree, id, p))
    setCollapsed((c) => c.filter((k) => k !== p.parent))
    setAnnouncement(t('Menu moved.', 'Menu dipindahkan.'))
  }
  const groups = tree.filter((n) => n.kind === 'group')
  const movingNode = tree.find((n) => n.id === moving)
  const destinations = movingNode
    ? [null, ...tree.filter((n) => n.kind !== 'link').map((n) => n.id)].filter(
        (p) =>
          p !== movingNode.parent_id &&
          canMove(tree, movingNode.id, { parent: p, before: null }),
      )
    : []
  function editContainer(node: NavNode) {
    if (node.kind === 'link') return
    setEdit({
      kind: node.kind,
      id: node.id,
      parent: node.parent_id,
      label: node.label_en,
      labelId: node.label_id,
    })
  }
  function saveContainer() {
    if (!edit || locked || !edit.label.trim()) return
    const nextLabel = edit.label.trim(),
      nextId = edit.labelId.trim() || nextLabel
    if (edit.id) {
      onChange(
        tree.map((n) =>
          n.id === edit.id
            ? { ...n, label_en: nextLabel, label_id: nextId }
            : n,
        ),
      )
    } else {
      const id = edit.kind + '-' + crypto.randomUUID()
      onChange(
        addContainer(tree, {
          id,
          kind: edit.kind,
          parent_id: edit.parent,
          position: 0,
          label_en: nextLabel,
          label_id: nextId,
          icon: edit.kind,
          module_key: null,
          shown: true,
          locked: false,
        }),
      )
      setCollapsed((c) => c.filter((k) => k !== edit.parent))
    }
    setEdit(null)
  }
  const duplicate =
    edit &&
    tree.some(
      (n) =>
        n.kind !== 'link' &&
        n.parent_id === edit.parent &&
        n.id !== edit.id &&
        (n.label_en.toLowerCase() === edit.label.trim().toLowerCase() ||
          n.label_id.toLowerCase() ===
            (edit.labelId.trim() || edit.label.trim()).toLowerCase()),
    )
  function drop(p: Placement, caption?: string) {
    if (p.parent === 'settings') return null
    const allowed = active !== null && canMove(tree, active, p)
    return (
      <DropZone
        key={dropId(p)}
        placement={p}
        enabled={allowed && !locked}
        active={active !== null}
        caption={caption}
      />
    )
  }
  function rows(parent: string | null, depth: number): ReactNode {
    const nodes = siblings(tree, parent)
    return nodes.map((node) => {
      const container = node.kind !== 'link',
        children = siblings(tree, node.id),
        expanded = !collapsed.includes(node.id),
        movable = nodes.filter((n) => !n.locked),
        position = movable.findIndex((n) => n.id === node.id)
      const actions = {
        up: () => onChange(stepNode(tree, node.id, -1)),
        down: () => onChange(stepNode(tree, node.id, 1)),
        move: () => {
          setMoving(node.id)
          setDestination(node.parent_id)
        },
        edit: () => editContainer(node),
        remove: () => setRemoving(node.id),
      }
      return (
        <div key={node.id} className="min-w-0">
          {drop({ parent, before: node.id })}
          <TreeRow
            node={node}
            name={label(node)}
            depth={depth}
            disabled={locked}
            expanded={expanded}
            count={children.length}
            toggle={() =>
              setCollapsed((c) =>
                expanded ? [...c, node.id] : c.filter((k) => k !== node.id),
              )
            }
            upDisabled={position <= 0}
            downDisabled={position < 0 || position >= movable.length - 1}
            actions={actions}
          />
          {container && expanded && (
            <div className="min-w-0 border-l border-border/60 ml-2 sm:ml-3">
              {rows(node.id, depth + 1)}
              {drop(
                { parent: node.id, before: null },
                children.length
                  ? t('Move here', 'Pindahkan ke sini')
                  : t(
                      'Empty · move items here',
                      'Kosong · pindahkan item ke sini',
                    ),
              )}
            </div>
          )}
        </div>
      )
    })
  }
  const treePanel = (
    <section
      className="min-w-0 overflow-hidden rounded-xl border bg-card"
      data-organizer-panel="organize"
    >
      <CardSectionHeader className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-semibold">
            {t('Navigation structure', 'Struktur navigasi')}
          </h2>
          <p className="text-xs text-muted-foreground mt-1">
            {t(
              'Drag to reorder or use row actions.',
              'Seret untuk mengurutkan atau gunakan aksi baris.',
            )}
          </p>
        </div>
        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant="text"
              size="icon"
              className="size-11 shrink-0 text-muted-foreground"
              aria-label={t(
                'About navigation structure',
                'Tentang struktur navigasi',
              )}
            >
              <Info className="size-4" />
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            className="max-w-[min(20rem,calc(100vw-2rem))] text-sm"
          >
            {t(
              'Protected routes stay fixed. Moving groups and menus affects navigation only, not permissions.',
              'Rute dilindungi tetap. Memindahkan grup dan menu hanya memengaruhi navigasi, bukan izin.',
            )}
          </PopoverContent>
        </Popover>
      </CardSectionHeader>
      <div className="min-w-0 px-2 pb-2">
        <DndContext
          sensors={sensors}
          collisionDetection={collision}
          measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
          autoScroll
          accessibility={{
            screenReaderInstructions: {
              draggable: t(
                'Press Space to pick up a menu, arrow keys to move between valid targets, Space to drop, Escape to cancel.',
                'Tekan Spasi untuk mengambil menu, tombol arah untuk berpindah ke tujuan yang valid, Spasi untuk meletakkan, Escape untuk membatalkan.',
              ),
            },
          }}
          onDragStart={(e) => setActive(String(e.active.id))}
          onDragCancel={() => setActive(null)}
          onDragEnd={(e) => {
            const p = e.over?.data.current?.placement as Placement | undefined
            if (p) applyMove(String(e.active.id), p)
            setActive(null)
          }}
        >
          {drop(
            { parent: null, before: null },
            t(
              'Ungrouped · move here to leave a group or submenu',
              'Tanpa grup · pindahkan ke sini untuk keluar dari grup atau submenu',
            ),
          )}
          {rows(null, 0)}
          <DragOverlay dropAnimation={null}>
            {active && (
              <div className="flex w-max max-w-[80vw] items-center gap-2 rounded-lg border bg-popover p-3 shadow-lg">
                <GripVertical className="size-4 shrink-0" />
                {label(tree.find((n) => n.id === active)!)}
              </div>
            )}
          </DragOverlay>
        </DndContext>
        <span role="status" className="sr-only">
          {announcement}
        </span>
        {!tree.some((n) => n.kind === 'link' && !n.locked) && (
          <p className="px-4 py-3 text-xs text-muted-foreground">
            {t(
              'The registered routes are protected or unavailable. You can organize custom groups and submenus; movable routes will appear when available.',
              'Rute terdaftar dilindungi atau belum tersedia. Kamu dapat mengatur grup dan submenu kustom; rute yang dapat dipindahkan muncul saat tersedia.',
            )}
          </p>
        )}
      </div>
    </section>
  )
  const previewPanel = (
    <section
      data-organizer-panel="preview"
      className="min-w-0 overflow-hidden rounded-xl border bg-card"
    >
      <CardSectionHeader>
        <h2 className="font-semibold">
          {t('Navigation preview', 'Pratinjau navigasi')}
        </h2>
        <p className="text-xs text-muted-foreground mt-1">
          {t(
            'Current draft · shown routes only',
            'Draf saat ini · hanya rute ditampilkan',
          )}
        </p>
      </CardSectionHeader>
      <Tabs
        value={preview}
        onValueChange={(value) => setPreview(value as typeof preview)}
        className="min-w-0 gap-0"
      >
        <TabsList
          variant="line"
          className="h-auto min-h-11 w-full justify-start gap-2 border-b rounded-none px-3 py-0"
        >
          <TabsTrigger
            value="before"
            className="min-h-11 h-auto flex-none px-2 after:bottom-0"
          >
            {t('Before', 'Sebelum')}
          </TabsTrigger>
          <TabsTrigger
            value="after"
            className="min-h-11 h-auto flex-none px-2 after:bottom-0"
          >
            {t('After', 'Sesudah')}
          </TabsTrigger>
          <TabsTrigger
            value="commands"
            className="min-h-11 h-auto flex-none px-2 after:bottom-0"
          >
            {t('Commands', 'Perintah')}
          </TabsTrigger>
        </TabsList>
        <p className="px-3 pt-3 text-xs text-muted-foreground leading-relaxed">
          {t(
            'Preview does not grant access. Actual routes remain permission-filtered.',
            'Pratinjau tidak memberikan akses. Rute tetap disaring sesuai izin.',
          )}
        </p>
        <TabsContent value="before" className="p-3">
          <Preview
            availableKeys={availableKeys}
            tree={baseline}
            locale={locale}
          />
        </TabsContent>
        <TabsContent value="after" className="p-3">
          <Preview availableKeys={availableKeys} tree={tree} locale={locale} />
        </TabsContent>
        <TabsContent value="commands" className="p-3">
          <Preview
            availableKeys={availableKeys}
            tree={tree}
            locale={locale}
            commands
          />
        </TabsContent>
      </Tabs>
    </section>
  )
  const dockState = pageActionState({
    dirty,
    busy: busy || !!active || !!edit || !!moving || !!removing,
    conflict,
  })
  return (
    <PageActionLayout
      className="space-y-4 min-w-0"
      dirty={dirty}
      busy={busy || !!active || !!edit || !!moving || !!removing}
      conflict={conflict}
      labels={pageActionLabels(t)}
      left={
        <PageActionStatus
          title={t('Navigation draft', 'Draf navigasi')}
          state={dockState}
          detail={pageActionDetail(t, dockState)}
        />
      }
      right={
        <>
          <Button
            variant="outline"
            className="min-h-11 h-auto min-w-0 whitespace-normal"
            disabled={busy}
            onClick={onCancel}
          >
            {t('Cancel', 'Batal')}
          </Button>
          <Button
            className="min-h-11 h-auto min-w-0 whitespace-normal"
            disabled={!dirty || locked}
            onClick={onSave}
          >
            {busy
              ? t('Saving...', 'Menyimpan...')
              : t('Save changes', 'Simpan perubahan')}
          </Button>
        </>
      }
    >
      <section className="min-w-0 space-y-4" data-module-navigation-workspace>
        <header className="space-y-2">
          <Button
            variant="text"
            className="min-h-11 px-0"
            onClick={onCancel}
            disabled={busy}
          >
            <ArrowLeft aria-hidden="true" />
            {t('Back to Modules', 'Kembali ke Modul')}
          </Button>
          <div className="flex min-w-0 flex-wrap items-end justify-between gap-3">
            <div className="min-w-0 flex-1 basis-56">
              <h1
                data-module-organizer-heading
                tabIndex={-1}
                className="text-2xl font-semibold tracking-tight sm:text-3xl outline-none"
              >
                {t('Manage navigation', 'Kelola navigasi')}
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {t(
                  'Arrange groups, submenus and links. Scope and permissions do not change.',
                  'Atur grup, submenu, dan tautan. Cakupan dan izin tidak berubah.',
                )}
              </p>
            </div>
            <div className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:flex">
              <Button
                variant="outline"
                disabled={locked || tree.length >= 100}
                className="min-h-11 min-w-0 h-auto whitespace-normal"
                onClick={() =>
                  setEdit({
                    kind: 'group',
                    parent: null,
                    label: '',
                    labelId: '',
                  })
                }
              >
                <Plus className="shrink-0" />
                {t('New group', 'Grup baru')}
              </Button>
              <Button
                variant="outline"
                disabled={locked || tree.length >= 100}
                className="min-h-11 min-w-0 h-auto whitespace-normal"
                onClick={() =>
                  setEdit({
                    kind: 'folder',
                    parent: null,
                    label: '',
                    labelId: '',
                  })
                }
              >
                <Plus className="shrink-0" />
                {t('New submenu', 'Submenu baru')}
              </Button>
            </div>
          </div>
        </header>
        {conflict && (
          <Alert variant="destructive" className="w-auto">
            <AlertDescription className="space-y-2">
              {t(
                'Navigation was changed elsewhere. Your draft is retained. Reload to discard it and get the latest version.',
                'Navigasi berubah di tempat lain. Draf tetap disimpan. Muat ulang untuk membuangnya dan mengambil versi terbaru.',
              )}
              <div>
                <Button variant="outline" onClick={onReload}>
                  {t('Reload latest', 'Muat versi terbaru')}
                </Button>
              </div>
            </AlertDescription>
          </Alert>
        )}
        {wide ? (
          <div
            data-organizer-layout="split"
            className="grid min-w-0 grid-cols-[minmax(0,1.7fr)_minmax(16rem,1fr)] items-stretch gap-3"
          >
            {treePanel}
            {previewPanel}
          </div>
        ) : (
          <Tabs
            value={mobileView}
            onValueChange={(value) => {
              setMobileView(value as typeof mobileView)
              requestAnimationFrame(() =>
                document
                  .querySelector('[data-organizer-view-tabs]')
                  ?.scrollIntoView({ block: 'nearest' }),
              )
            }}
            className="min-w-0 gap-3"
            data-organizer-layout="tabs"
          >
            <TabsList
              data-organizer-view-tabs
              variant="line"
              className="w-full h-auto min-h-11 border-b rounded-none gap-1 px-0 py-0"
            >
              <TabsTrigger
                value="organize"
                className="min-h-11 after:bottom-0"
                disabled={!!active}
              >
                {t('Organize', 'Atur')}
              </TabsTrigger>
              <TabsTrigger
                value="preview"
                className="min-h-11 after:bottom-0"
                disabled={!!active}
              >
                {t('Preview', 'Pratinjau')}
              </TabsTrigger>
            </TabsList>
            <TabsContent value="organize" className="min-w-0">
              {treePanel}
            </TabsContent>
            <TabsContent value="preview" className="min-w-0">
              {previewPanel}
            </TabsContent>
          </Tabs>
        )}

        <Dialog
          open={!!edit}
          onOpenChange={(open) => {
            if (!open) setEdit(null)
          }}
        >
          {edit && (
            <DialogContent>
              <DialogHeader>
                <DialogTitle>
                  {edit.id
                    ? t(
                        'Rename navigation container',
                        'Ubah nama wadah navigasi',
                      )
                    : edit.kind === 'group'
                      ? t('Create group', 'Buat grup')
                      : t('Create submenu', 'Buat submenu')}
                </DialogTitle>
                <DialogDescription>
                  {t(
                    'This organizes navigation only. It does not create a route or permission.',
                    'Ini hanya mengatur navigasi, bukan membuat rute atau izin.',
                  )}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <Label htmlFor="nav-label-en">
                  {t('English label', 'Label Inggris')}
                </Label>
                <Input
                  id="nav-label-en"
                  maxLength={80}
                  value={edit.label}
                  onChange={(e) => setEdit({ ...edit, label: e.target.value })}
                />
                <Label htmlFor="nav-label-id">
                  {t(
                    'Indonesian label (optional)',
                    'Label Indonesia (opsional)',
                  )}
                </Label>
                <Input
                  id="nav-label-id"
                  maxLength={80}
                  value={edit.labelId}
                  onChange={(e) =>
                    setEdit({ ...edit, labelId: e.target.value })
                  }
                />
                {edit.kind === 'folder' && !edit.id && (
                  <>
                    <Label htmlFor="nav-container-parent">
                      {t('Location', 'Lokasi')}
                    </Label>
                    <Select
                      value={edit.parent ?? 'root'}
                      onValueChange={(value) =>
                        setEdit({
                          ...edit,
                          parent: value === 'root' ? null : value,
                        })
                      }
                    >
                      <SelectTrigger
                        size="lg"
                        id="nav-container-parent"
                        className="min-h-11 w-full"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent position="popper" align="start">
                        <SelectItem value="root">
                          {t('Ungrouped', 'Tanpa grup')}
                        </SelectItem>
                        {groups.map((g) => (
                          <SelectItem key={g.id} value={g.id}>
                            {label(g)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </>
                )}
                {duplicate && (
                  <p role="alert" className="text-sm text-destructive">
                    {t(
                      'A container with this label already exists here.',
                      'Wadah dengan label ini sudah ada di sini.',
                    )}
                  </p>
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setEdit(null)}>
                  {t('Cancel', 'Batal')}
                </Button>
                <Button
                  disabled={!edit.label.trim() || !!duplicate || locked}
                  onClick={saveContainer}
                >
                  {edit.id ? t('Rename', 'Ubah nama') : t('Create', 'Buat')}
                </Button>
              </DialogFooter>
            </DialogContent>
          )}
        </Dialog>
        <Dialog
          open={!!movingNode}
          onOpenChange={(open) => {
            if (!open) setMoving(null)
          }}
        >
          {movingNode && (
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{t('Move menu', 'Pindahkan menu')}</DialogTitle>
                <DialogDescription>
                  {t(
                    'Choose where this menu should appear. It is added to the end of the destination.',
                    'Pilih tempat menu akan muncul. Menu ditambahkan di akhir lokasi tujuan.',
                  )}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <p className="rounded-lg border bg-muted/40 p-3 text-sm">
                  {label(movingNode)} ·{' '}
                  {locationLabel(tree, movingNode.parent_id, locale)}
                </p>
                <Label htmlFor="nav-move-destination">
                  {t('Move to', 'Pindahkan ke')}
                </Label>
                <Select
                  value={
                    destination === movingNode.parent_id
                      ? ''
                      : (destination ?? 'root')
                  }
                  onValueChange={(value) =>
                    setDestination(value === 'root' ? null : value)
                  }
                >
                  <SelectTrigger
                    size="lg"
                    id="nav-move-destination"
                    className="min-h-11 w-full"
                  >
                    <SelectValue
                      placeholder={t('Choose destination', 'Pilih tujuan')}
                    />
                  </SelectTrigger>
                  <SelectContent position="popper" align="start">
                    {destinations.map((p) => (
                      <SelectItem
                        key={p ?? 'root'}
                        value={p ?? 'root'}
                        className="min-h-11 whitespace-normal"
                      >
                        {locationLabel(tree, p, locale)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  {t(
                    'Choose Ungrouped to leave a group or submenu.',
                    'Pilih Tanpa grup untuk keluar dari grup atau submenu.',
                  )}
                </p>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setMoving(null)}>
                  {t('Cancel', 'Batal')}
                </Button>
                <Button
                  disabled={
                    destination === movingNode.parent_id ||
                    !canMove(tree, movingNode.id, {
                      parent: destination,
                      before: null,
                    }) ||
                    locked
                  }
                  onClick={() => {
                    applyMove(movingNode.id, {
                      parent: destination,
                      before: null,
                    })
                    setMoving(null)
                  }}
                >
                  {t('Move', 'Pindahkan')}
                </Button>
              </DialogFooter>
            </DialogContent>
          )}
        </Dialog>
        <Dialog
          open={!!removing}
          onOpenChange={(open) => {
            if (!open) setRemoving(null)
          }}
        >
          <DialogContent size="compact">
            <DialogHeader>
              <DialogTitle>
                {t('Delete empty container?', 'Hapus wadah kosong?')}
              </DialogTitle>
              <DialogDescription>
                {t(
                  'Only this empty navigation container will be removed from the draft.',
                  'Hanya wadah navigasi kosong ini yang dihapus dari draf.',
                )}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setRemoving(null)}>
                {t('Cancel', 'Batal')}
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  if (removing && !locked)
                    onChange(deleteContainer(tree, removing))
                  setRemoving(null)
                }}
              >
                {t('Delete', 'Hapus')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </section>
    </PageActionLayout>
  )
}
function DropZone({
  placement,
  enabled,
  active,
  caption,
}: {
  placement: Placement
  enabled: boolean
  active: boolean
  caption?: string
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: dropId(placement),
    disabled: !enabled,
    data: { placement },
  })
  return (
    <div
      ref={setNodeRef}
      data-drop-parent={placement.parent ?? 'root'}
      data-drop-before={placement.before ?? 'end'}
      data-drop-over={isOver}
      data-drop-enabled={enabled}
      className={
        caption
          ? 'mx-1 my-2 min-h-11 rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground ' +
            (enabled && active ? 'border-primary/60 bg-primary/5 ' : '') +
            (isOver ? 'ring-2 ring-primary' : '')
          : 'h-3 rounded-sm ' +
            (enabled && active ? 'bg-primary/10 ' : '') +
            (isOver ? 'bg-primary' : '')
      }
    >
      {caption}
    </div>
  )
}
function TreeRow({
  node,
  name,
  depth,
  disabled,
  expanded,
  count,
  toggle,
  upDisabled,
  downDisabled,
  actions,
}: {
  node: NavNode
  name: string
  depth: number
  disabled: boolean
  expanded: boolean
  count: number
  toggle: () => void
  upDisabled: boolean
  downDisabled: boolean
  actions: {
    up: () => void
    down: () => void
    move: () => void
    edit: () => void
    remove: () => void
  }
}) {
  const { t } = useAuthLanguage()
  const container = node.kind !== 'link'
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } =
    useDraggable({ id: node.id, disabled: node.locked || disabled })
  return (
    <div
      data-nav-node={node.id}
      data-nav-parent={node.parent_id ?? 'root'}
      data-nav-locked={node.locked}
      ref={setNodeRef}
      className={
        'flex min-w-0 flex-nowrap items-center gap-1.5 rounded-lg border-b px-1 py-1.5 sm:px-2 ' +
        (container ? 'bg-muted/35 ' : '') +
        (isDragging ? 'opacity-40 ' : '')
      }
      data-nav-depth={depth}
    >
      {node.locked ? (
        <span className="grid size-11 shrink-0 place-items-center text-muted-foreground">
          <Lock className="size-4" aria-hidden="true" />
        </span>
      ) : (
        <Button
          ref={setActivatorNodeRef}
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 shrink-0 touch-none cursor-grab active:cursor-grabbing"
          disabled={disabled}
          aria-label={t('Drag ', 'Seret ') + name}
          {...attributes}
          {...listeners}
        >
          <GripVertical className="size-4 shrink-0" />
        </Button>
      )}
      <ModuleIcon
        name={node.icon ?? (container ? node.kind : null)}
        className="size-4 shrink-0"
      />
      <div className="min-w-0 flex-1">
        <div className="break-words text-sm font-medium">{name}</div>
        <p className="text-xs text-muted-foreground">
          {node.locked
            ? t('Protected · fixed', 'Dilindungi · tetap')
            : container
              ? node.kind === 'group'
                ? t('Group', 'Grup')
                : t('Submenu', 'Submenu')
              : node.shown
                ? t('Shown', 'Ditampilkan')
                : t('Hidden', 'Disembunyikan')}
          {container ? ' · ' + count : ''}
        </p>
      </div>
      {(container || !node.locked) && (
        <div className="ml-auto flex shrink-0 flex-nowrap items-center justify-end gap-1.5">
          {container && (
            <Button
              size="icon"
              variant="ghost"
              className="size-11 shrink-0"
              aria-label={
                (expanded ? t('Collapse ', 'Tutup ') : t('Expand ', 'Buka ')) +
                name
              }
              aria-expanded={expanded}
              onClick={toggle}
            >
              {expanded ? <ChevronDown /> : <ChevronRight />}
            </Button>
          )}
          {!node.locked && (
            <>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    className="size-11 shrink-0"
                    disabled={disabled}
                    aria-label={t('Actions for ', 'Aksi untuk ') + name}
                  >
                    <Ellipsis />
                  </Button>
                </DropdownMenuTrigger>
                <RowActionMenuContent>
                  <RowActionMenuItem
                    label={t('Move up', 'Pindah ke atas')}
                    className="min-h-11"
                    disabled={upDisabled}
                    onSelect={actions.up}
                  >
                    <ArrowUp />
                  </RowActionMenuItem>
                  <RowActionMenuItem
                    label={t('Move down', 'Pindah ke bawah')}
                    className="min-h-11"
                    disabled={downDisabled}
                    onSelect={actions.down}
                  >
                    <ArrowDown />
                  </RowActionMenuItem>
                  {node.kind !== 'group' && (
                    <RowActionMenuItem
                      label={t('Move to…', 'Pindahkan ke…')}
                      className="min-h-11"
                      onSelect={actions.move}
                    >
                      <ArrowRightLeft />
                    </RowActionMenuItem>
                  )}
                  {container && (
                    <>
                      <RowActionMenuItem
                        label={t('Rename', 'Ubah nama')}
                        className="min-h-11"
                        onSelect={actions.edit}
                      >
                        <Pencil />
                      </RowActionMenuItem>
                      <RowActionMenuItem
                        label={t('Delete empty', 'Hapus kosong')}
                        className="min-h-11"
                        disabled={count > 0}
                        onSelect={actions.remove}
                      >
                        <Trash2 />
                      </RowActionMenuItem>
                    </>
                  )}
                </RowActionMenuContent>
              </DropdownMenu>
            </>
          )}
        </div>
      )}
    </div>
  )
}
function Preview({
  availableKeys,
  tree,
  locale,
  commands = false,
}: {
  availableKeys: string[]
  tree: NavNode[]
  locale: 'en' | 'id'
  commands?: boolean
}) {
  const { t } = useAuthLanguage()
  const shown = new Set(
    tree
      .filter(
        (n) =>
          n.kind === 'link' &&
          n.shown &&
          n.module_key !== null &&
          availableKeys.includes(n.module_key),
      )
      .map((n) => n.id),
  )
  const label = (n: NavNode) => (locale === 'id' ? n.label_id : n.label_en)
  const hasVisible = (node: NavNode): boolean =>
    node.kind === 'link'
      ? shown.has(node.id)
      : siblings(tree, node.id).some(hasVisible)
  function rows(parent: string | null, depth: number): ReactNode {
    return siblings(tree, parent)
      .filter(hasVisible)
      .map((n) =>
        n.kind === 'group' ? (
          <section key={n.id} className="space-y-1">
            <p className="mt-2 text-[11px] font-semibold uppercase text-muted-foreground break-words">
              {label(n)}
            </p>
            {rows(n.id, depth)}
          </section>
        ) : n.kind === 'folder' ? (
          <div key={n.id} className="min-w-0">
            <div className="flex items-center gap-2 py-1.5 text-sm">
              <ModuleIcon
                name={n.icon ?? 'folder'}
                className="size-4 shrink-0"
              />
              <span className="min-w-0 break-words">{label(n)}</span>
              <ChevronDown className="size-3 shrink-0" />
            </div>
            <div className="ml-4 border-l pl-2">{rows(n.id, depth + 1)}</div>
          </div>
        ) : (
          <div
            key={n.id}
            className="flex min-w-0 items-start gap-2 py-1.5 text-sm"
          >
            <ModuleIcon name={n.icon} className="size-4 shrink-0" />
            <span className="break-words min-w-0">{label(n)}</span>
          </div>
        ),
      )
  }
  if (!shown.size)
    return (
      <p className="text-sm text-muted-foreground">
        {t('No visible items', 'Tidak ada item terlihat')}
      </p>
    )
  return (
    <div className="space-y-1 min-w-0">
      {commands
        ? tree
            .filter((n) => shown.has(n.id))
            .map((n) => (
              <div
                key={n.id}
                className="flex min-w-0 items-start gap-2 py-1.5 text-sm"
              >
                <ModuleIcon name={n.icon} className="size-4 shrink-0" />
                <div className="min-w-0 break-words">
                  {label(n)}
                  <p className="text-xs text-muted-foreground">
                    {locationLabel(tree, n.parent_id, locale)}
                  </p>
                </div>
              </div>
            ))
        : rows(null, 0)}
    </div>
  )
}
