import { useState, type ReactNode } from 'react'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  closestCenter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
} from '@dnd-kit/core'
import {
  ArrowDown,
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
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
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
    [collapsed, setCollapsed] = useState<string[]>([]),
    [edit, setEdit] = useState<Edit | null>(null),
    [moving, setMoving] = useState<string | null>(null),
    [destination, setDestination] = useState<string | null>(null),
    [removing, setRemoving] = useState<string | null>(null),
    [announcement, setAnnouncement] = useState('')
  const locale = t('en', 'id') as 'en' | 'id'
  const label = (node: NavNode) =>
    locale === 'id' ? node.label_id : node.label_en
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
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
            <div className="min-w-0 border-l border-border/60 ml-3 sm:ml-5">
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
  return (
    <section className="min-w-0 space-y-4">
      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b p-4">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold">
              {t('Navigation organizer', 'Pengatur navigasi')}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {t(
                'Arrange menu links, groups and submenus. Access permissions and module scope stay unchanged.',
                'Atur tautan menu, grup, dan submenu. Izin akses serta cakupan modul tetap sama.',
              )}
            </p>
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <Button
              variant="outline"
              disabled={locked || tree.length >= 100}
              className="min-h-11 flex-[1_0_9.5rem] whitespace-nowrap sm:flex-none"
              onClick={() =>
                setEdit({ kind: 'group', parent: null, label: '', labelId: '' })
              }
            >
              <Plus className="shrink-0" />
              {t('New group', 'Grup baru')}
            </Button>
            <Button
              variant="outline"
              disabled={locked || tree.length >= 100}
              className="min-h-11 flex-[1_0_9.5rem] whitespace-nowrap sm:flex-none"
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
        {conflict && (
          <Alert variant="destructive" className="m-3 w-auto">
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
        <div className="grid min-w-0 gap-0 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <div className="min-w-0 lg:border-r">
            <DndContext
              sensors={sensors}
              collisionDetection={collision}
              autoScroll
              onDragStart={(e) => setActive(String(e.active.id))}
              onDragCancel={() => setActive(null)}
              onDragEnd={(e) => {
                const p = e.over?.data.current?.placement as
                  Placement | undefined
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
          <div className="min-w-0 space-y-3 p-4">
            <h3 className="font-semibold">
              {t('Navigation preview', 'Pratinjau navigasi')}
            </h3>
            <p className="text-sm text-muted-foreground">
              {t(
                'Shown, available routes only. Individual access is still checked by the server.',
                'Hanya rute yang ditampilkan dan tersedia. Hak akses tetap diperiksa server.',
              )}
            </p>
            <Preview
              availableKeys={availableKeys}
              name={t('Before', 'Sebelum')}
              tree={baseline}
              locale={locale}
            />
            <Preview
              availableKeys={availableKeys}
              name={t('After', 'Sesudah')}
              tree={tree}
              locale={locale}
            />
            <Preview
              availableKeys={availableKeys}
              name={t('Command search', 'Pencarian perintah')}
              tree={tree}
              locale={locale}
              commands
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t p-4">
          <span className="text-sm text-muted-foreground" role="status">
            {dirty ? t('Unsaved navigation', 'Navigasi belum disimpan') : ''}
          </span>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <Button
              variant="outline"
              className="min-h-11 flex-[1_0_10.5rem] whitespace-nowrap sm:flex-none"
              disabled={busy}
              onClick={onCancel}
            >
              {t('Cancel', 'Batal')}
            </Button>
            <Button
              className="min-h-11 flex-[1_0_10.5rem] whitespace-nowrap sm:flex-none"
              disabled={!dirty || locked}
              onClick={onSave}
            >
              {busy
                ? t('Saving…', 'Menyimpan…')
                : t('Save navigation', 'Simpan navigasi')}
            </Button>
          </div>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {t(
          'Scope and permissions are defined by the application. Hiding a navigation item never grants or removes access.',
          'Cakupan dan izin ditentukan aplikasi. Menyembunyikan item navigasi tidak memberikan atau menghapus akses.',
        )}
      </p>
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
                  ? t('Rename navigation container', 'Ubah nama wadah navigasi')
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
                {t('Indonesian label (optional)', 'Label Indonesia (opsional)')}
              </Label>
              <Input
                id="nav-label-id"
                maxLength={80}
                value={edit.labelId}
                onChange={(e) => setEdit({ ...edit, labelId: e.target.value })}
              />
              {edit.kind === 'folder' && !edit.id && (
                <>
                  <Label htmlFor="nav-container-parent">
                    {t('Location', 'Lokasi')}
                  </Label>
                  <NativeSelect
                    size="lg"
                    id="nav-container-parent"
                    className="w-full"
                    value={edit.parent ?? ''}
                    onChange={(e) =>
                      setEdit({ ...edit, parent: e.target.value || null })
                    }
                  >
                    <NativeSelectOption value="">
                      {t('Ungrouped', 'Tanpa grup')}
                    </NativeSelectOption>
                    {groups.map((g) => (
                      <NativeSelectOption key={g.id} value={g.id}>
                        {label(g)}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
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
      className={
        caption
          ? 'mx-2 my-2 min-h-10 rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground ' +
            (enabled && active ? 'border-primary/60 bg-primary/5 ' : '') +
            (isOver ? 'ring-2 ring-primary' : '')
          : 'h-2 ' +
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
      ref={setNodeRef}
      className={
        'flex min-w-0 flex-wrap items-center gap-2 px-2 py-2 sm:flex-nowrap sm:px-3 ' +
        (container ? 'bg-muted/35 ' : '') +
        (isDragging ? 'opacity-40 ' : '')
      }
      style={{ paddingInlineStart: Math.min(depth, 2) * 8 + 8 }}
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
      <ModuleIcon name={node.icon} />
      <div className="min-w-[5rem] flex-1">
        <div className="break-words text-sm font-medium">{name}</div>
        <p className="text-xs text-muted-foreground">
          {node.locked
            ? t('Protected · fixed', 'Dilindungi · tetap')
            : container
              ? t('Presentation only', 'Tampilan saja')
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
              <div className="hidden shrink-0 flex-wrap gap-1 xl:flex">
                <Button
                  variant="outline"
                  size="icon"
                  className="size-9"
                  disabled={upDisabled || disabled}
                  aria-label={t('Move up', 'Pindah ke atas') + ' ' + name}
                  onClick={actions.up}
                >
                  <ArrowUp />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  className="size-9"
                  disabled={downDisabled || disabled}
                  aria-label={t('Move down', 'Pindah ke bawah') + ' ' + name}
                  onClick={actions.down}
                >
                  <ArrowDown />
                </Button>
                {node.kind !== 'group' && (
                  <Button
                    variant="outline"
                    size="icon"
                    className="size-9"
                    disabled={disabled}
                    aria-label={t('Move to…', 'Pindahkan ke…') + ' ' + name}
                    onClick={actions.move}
                  >
                    <ArrowRightLeft />
                  </Button>
                )}
                {container && (
                  <>
                    <Button
                      variant="outline"
                      size="icon"
                      className="size-9"
                      disabled={disabled}
                      aria-label={t('Rename', 'Ubah nama') + ' ' + name}
                      onClick={actions.edit}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      className="size-9"
                      disabled={disabled || count > 0}
                      aria-label={
                        t('Delete empty', 'Hapus kosong') + ' ' + name
                      }
                      onClick={actions.remove}
                    >
                      <Trash2 />
                    </Button>
                  </>
                )}
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    className="size-11 shrink-0 xl:hidden"
                    disabled={disabled}
                    aria-label={t('Actions for ', 'Aksi untuk ') + name}
                  >
                    <Ellipsis />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem disabled={upDisabled} onSelect={actions.up}>
                    <ArrowUp />
                    {t('Move up', 'Pindah ke atas')}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={downDisabled}
                    onSelect={actions.down}
                  >
                    <ArrowDown />
                    {t('Move down', 'Pindah ke bawah')}
                  </DropdownMenuItem>
                  {node.kind !== 'group' && (
                    <DropdownMenuItem onSelect={actions.move}>
                      <ArrowRightLeft />
                      {t('Move to…', 'Pindahkan ke…')}
                    </DropdownMenuItem>
                  )}
                  {container && (
                    <>
                      <DropdownMenuItem onSelect={actions.edit}>
                        <Pencil />
                        {t('Rename', 'Ubah nama')}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={count > 0}
                        onSelect={actions.remove}
                      >
                        <Trash2 />
                        {t('Delete empty', 'Hapus kosong')}
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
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
  name,
  tree,
  locale,
  commands = false,
}: {
  name: string
  availableKeys: string[]
  tree: NavNode[]
  locale: 'en' | 'id'
  commands?: boolean
}) {
  const { t } = useAuthLanguage()
  const nodes = tree.filter(
    (n) =>
      n.kind === 'link' &&
      n.shown &&
      n.module_key !== null &&
      availableKeys.includes(n.module_key),
  )
  return (
    <div className="rounded-lg border bg-muted/25 p-3">
      <p className="mb-2 text-xs font-medium">{name}</p>
      {nodes.length ? (
        nodes.map((n) => (
          <div
            key={n.id}
            className="flex min-w-0 items-start gap-2 py-1 text-xs"
          >
            <ModuleIcon name={n.icon} />
            <div className="min-w-0 break-words">
              {locale === 'id' ? n.label_id : n.label_en}
              {commands ? (
                <span className="text-muted-foreground">
                  {' '}
                  · {locationLabel(tree, n.parent_id, locale)}
                </span>
              ) : (
                <div className="text-muted-foreground">
                  {locationLabel(tree, n.parent_id, locale)}
                </div>
              )}
            </div>
          </div>
        ))
      ) : (
        <p className="text-xs text-muted-foreground">
          {t('No visible items', 'Tidak ada item terlihat')}
        </p>
      )}
    </div>
  )
}
