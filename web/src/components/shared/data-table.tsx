import {
  DataCellSkeleton,
  type DataCellSkeletonShape,
} from './data-cell-skeleton'
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ChevronDown,
  Check,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Ellipsis,
  Search,
  X,
  type LucideIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  ContextMenu,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { cn } from '@/lib/utils'
import {
  Drawer,
  DrawerTrigger,
  DrawerTitle,
  DrawerDescription,
  DrawerBody,
  DrawerClose,
} from '@/components/ui/drawer'
import { ExpandableDrawerContent } from './expandable-drawer'
import { useExpandableDrawer } from './use-expandable-drawer'
import {
  RowActionMenuContent,
  RowActionMenuItem,
  RowActionContextContent,
  RowActionContextItem,
} from './action-menu'
import { ExportMenu, type ExportMenuProps } from './export-menu'
import {
  hasOptionalTableColumns,
  hiddenTableColumnIds,
  setTableColumnVisibility,
  visibleTableColumns,
} from './table-columns'
import { selectionState, toggleRecord, toggleVisible } from './table-selection'
import { tablePaginationInfo } from './table-pagination'
import { resolveRowPrimary, useRowPrimaryAction } from './row-primary-action'

export interface DataColumn<T> {
  id: string
  label: string
  cell: (row: T) => ReactNode
  required?: boolean
  sortable?: boolean
  skeleton?: DataCellSkeletonShape
}
export interface DataRowAction<T> {
  label: string
  icon?: LucideIcon
  destructive?: boolean
  available?: (row: T) => boolean
  onSelect: (row: T) => void
}
export interface DataFacet {
  label: string
  values: readonly string[]
  selected: readonly string[]
  onChange: (selected: string[]) => void
}
export interface DataTableSelection {
  selected: readonly string[]
  onChange: (ids: string[]) => void
  disabled?: boolean
}
export interface DataTableBulkAction {
  label: string
  // Callers must reauthorize these explicit IDs on the API; use a confirmation
  // workflow before invoking a destructive mutation.
  onSelect: (ids: readonly string[]) => void
  disabled?: boolean
}
export interface DataTableBulkSelection {
  selected: readonly string[]
  visibleIds: readonly string[]
  onClear: () => void
  actions: readonly DataTableBulkAction[]
  disabled?: boolean
}
type TableNavigation =
  | {
      mode: 'pagination'
      page: number
      pageSize: number
      total: number
      onPageChange: (page: number) => void
      onPageSizeChange?: (size: number) => void
    }
  | {
      mode: 'scroll'
      hasMore: boolean
      loadingMore: boolean
      onLoadMore: () => void
    }

export function DataTableOrder({
  columns,
  columnId,
  direction,
  onSelect,
  label,
  ascendingLabel,
  descendingLabel,
  disabled = false,
  updating = false,
  compact = false,
  locale = 'en',
}: {
  columns: readonly { id: string; label: string; sortable?: boolean }[]
  columnId: string
  direction: 'asc' | 'desc'
  onSelect: (id: string, direction: 'asc' | 'desc') => void
  label: string
  ascendingLabel: string
  descendingLabel: string
  disabled?: boolean
  updating?: boolean
  compact?: boolean
  locale?: 'en' | 'id'
}) {
  const sortable = columns.filter((c) => c.sortable)
  const selected = sortable.find((c) => c.id === columnId)
  const [open, setOpen] = useState(false)
  const drawer = useExpandableDrawer()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const restorePending = useRef(false)
  useEffect(() => {
    if (!open && !disabled && restorePending.current) {
      restorePending.current = false
      triggerRef.current?.focus({ preventScroll: true })
    }
  }, [open, disabled])
  const t = (en: string, id: string) => (locale === 'id' ? id : en)
  return (
    <Drawer
      open={open}
      onOpenChange={(next) => {
        if (next) drawer.reset()
        setOpen(next)
      }}
      {...drawer.rootProps}
    >
      <DrawerTrigger asChild>
        <Button
          variant="outline"
          className="min-h-12 w-full min-w-0 justify-between gap-2 px-3"
          aria-label={label}
          aria-busy={updating || undefined}
          ref={triggerRef}
          disabled={disabled || !sortable.length}
        >
          <span className="min-w-0 truncate">
            {selected
              ? compact
                ? selected.label + (direction === 'asc' ? ' ↑' : ' ↓')
                : selected.label +
                  ' · ' +
                  (direction === 'asc' ? ascendingLabel : descendingLabel)
              : label}
          </span>
          <ChevronDown
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground"
          />
        </Button>
      </DrawerTrigger>
      <ExpandableDrawerContent
        state={drawer}
        expandLabel={t('Expand ordering', 'Perluas pengurutan')}
        collapseLabel={t('Collapse ordering', 'Ciutkan pengurutan')}
        size="md"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (triggerRef.current?.disabled) restorePending.current = true
          else {
            restorePending.current = false
            triggerRef.current?.focus({ preventScroll: true })
          }
        }}
      >
        <div className="flex shrink-0 items-start justify-between gap-2 px-4 pb-2">
          <div>
            <DrawerTitle>{t('Order by', 'Urutkan berdasarkan')}</DrawerTitle>
            <DrawerDescription>
              {t('Choose a column and direction.', 'Pilih kolom dan arah.')}
            </DrawerDescription>
          </div>
          <DrawerClose asChild>
            <Button
              variant="ghost"
              className="size-11"
              aria-label={t('Close', 'Tutup')}
            >
              <X aria-hidden />
            </Button>
          </DrawerClose>
        </div>
        <DrawerBody className="space-y-1 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {sortable.flatMap((col) =>
            (['asc', 'desc'] as const).map((dir) => {
              const active = col.id === columnId && dir === direction
              const Icon = dir === 'asc' ? ArrowUp : ArrowDown
              return (
                <Button
                  key={col.id + ':' + dir}
                  variant="ghost"
                  className={cn(
                    'min-h-12 w-full min-w-0 justify-start gap-3 px-3 text-left whitespace-normal',
                    active && 'bg-accent text-accent-foreground',
                  )}
                  aria-pressed={active}
                  disabled={disabled}
                  onClick={() => {
                    restorePending.current = true
                    setOpen(false)
                    onSelect(col.id, dir)
                  }}
                >
                  <Icon aria-hidden className="shrink-0" />
                  <span className="min-w-0 flex-1 break-words">
                    {col.label} ·{' '}
                    {dir === 'asc' ? ascendingLabel : descendingLabel}
                  </span>
                  {active && <Check aria-hidden className="shrink-0" />}
                </Button>
              )
            }),
          )}
        </DrawerBody>
      </ExpandableDrawerContent>
    </Drawer>
  )
}
interface DataTableProps<T> {
  rows: readonly T[]
  rowId: (row: T) => string
  columns: readonly DataColumn<T>[]
  hiddenColumns: readonly string[]
  actions?: readonly DataRowAction<T>[]
  /** Optional exact primary action per row. Context menu actions remain independent.
   * Return undefined to disable it; destructive actions are never primary.
   */
  getRowAction?: (row: T) => DataRowAction<T> | undefined
  compactMobile?: {
    identity?: (row: T) => ReactNode
    skeletonIdentity?: DataCellSkeletonShape
    skeletonTrailing?: readonly DataCellSkeletonShape[]
    skeletonSummary?: readonly DataCellSkeletonShape[]
    summary?: (row: T) => ReactNode
    summaryColumnIds?: readonly string[]
    sortLabel: string
    ascendingLabel: string
    descendingLabel: string
    orderInToolbar?: boolean
  }
  rowLabel?: (row: T) => string
  locale?: 'en' | 'id'
  sort?: {
    columnId: string
    direction: 'asc' | 'desc'
    onChange: (id: string) => void
    onSelect?: (id: string, direction: 'asc' | 'desc') => void
  }
  selection?: DataTableSelection
  navigation: TableNavigation
  loading?: boolean
  refreshing?: boolean
  /** Previous rows from the exact same authorized scope, visibly read-only during filter replacement. */
  retainingResults?: boolean
  error?: boolean
  onRetry?: () => void
  emptyTitle?: string
  emptyDescription?: string
}

function RowActions<T>({
  row,
  actions,
  label,
  locale,
  disabled,
}: {
  row: T
  actions: readonly DataRowAction<T>[]
  label: string
  locale: 'en' | 'id'
  disabled?: boolean
}) {
  if (!actions.length) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="max-md:size-11"
          disabled={disabled}
          aria-label={
            (locale === 'id' ? 'Tindakan untuk ' : 'Actions for ') + label
          }
        >
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <RowActionMenuContent>
        {actions.map((action, index) => (
          <Fragment key={action.label}>
            {action.destructive &&
              index > 0 &&
              !actions[index - 1]?.destructive && <DropdownMenuSeparator />}
            <RowActionMenuItem
              label={action.label}
              variant={action.destructive ? 'destructive' : 'default'}
              disabled={disabled}
              onSelect={() => {
                if (!disabled) action.onSelect(row)
              }}
            >
              {action.icon && (
                <action.icon aria-hidden="true" className="size-4" />
              )}
            </RowActionMenuItem>
          </Fragment>
        ))}
      </RowActionMenuContent>
    </DropdownMenu>
  )
}

/** Keep the row itself mounted while a same-authority refresh temporarily
 * disables its actions. Changing its wrapper during a pointer press discards
 * both the click and the local state of nested read-only controls. */
function RowContextActions<T>({
  row,
  actions,
  disabled,
  children,
}: {
  row: T
  actions: readonly DataRowAction<T>[]
  disabled: boolean
  children: ReactNode
}) {
  const enabled = !disabled && actions.length > 0
  const [open, setOpen] = useState(false)
  // Close rather than restoring a previously open action menu when a fresh
  // result arrives. No action from a retained row can be selected.
  if (!enabled && open) setOpen(false)
  return (
    <ContextMenu
      open={enabled && open}
      onOpenChange={(value) => setOpen(enabled && value)}
    >
      <ContextMenuTrigger
        asChild
        disabled={!enabled}
        className={!enabled ? 'select-text' : undefined}
      >
        {children}
      </ContextMenuTrigger>
      {enabled && (
        <RowActionContextContent>
          {actions.map((action, index) => (
            <Fragment key={action.label}>
              {action.destructive &&
                index > 0 &&
                !actions[index - 1]?.destructive && <ContextMenuSeparator />}
              <RowActionContextItem
                label={action.label}
                variant={action.destructive ? 'destructive' : 'default'}
                onSelect={() => {
                  if (enabled && (!action.available || action.available(row)))
                    action.onSelect(row)
                }}
              >
                {action.icon && (
                  <action.icon aria-hidden="true" className="size-4" />
                )}
              </RowActionContextItem>
            </Fragment>
          ))}
        </RowActionContextContent>
      )}
    </ContextMenu>
  )
}

export function DataTable<T>({
  rows,
  rowId,
  columns,
  hiddenColumns,
  actions = [],
  getRowAction,
  compactMobile,
  rowLabel = rowId,
  locale = 'en',
  selection,
  sort,
  navigation,
  loading,
  refreshing,
  retainingResults = false,
  error,
  onRetry,
  emptyTitle,
  emptyDescription,
}: DataTableProps<T>) {
  const tr = (en: string, id: string) => (locale === 'id' ? id : en)
  const visible = visibleTableColumns(columns, hiddenColumns)
  const pagination =
    navigation.mode === 'pagination'
      ? tablePaginationInfo(
          navigation.page,
          navigation.pageSize,
          navigation.total,
        )
      : { first: 0, last: 0, totalPages: 1 }
  const identity = visible[0]
  const [expanded, setExpanded] = useState<string[]>([])
  const sentinel = useRef<HTMLDivElement>(null)
  const scrollMode = navigation.mode === 'scroll' ? navigation : undefined
  const hasMore = scrollMode?.hasMore
  const loadingMore = scrollMode?.loadingMore
  const onLoadMore = scrollMode?.onLoadMore
  useEffect(() => {
    const node = sentinel.current
    if (
      !node ||
      !hasMore ||
      loadingMore ||
      !onLoadMore ||
      typeof IntersectionObserver === 'undefined'
    )
      return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect()
          onLoadMore()
        }
      },
      { rootMargin: '120px' },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [hasMore, loadingMore, onLoadMore, rows.length, loading, error])
  function toggleSelection(id: string) {
    if (selection && !selection.disabled)
      selection.onChange(toggleRecord(selection.selected, id))
  }
  const visibleIds = rows.map(rowId)
  const { all: allSelected, some: someSelected } = selectionState(
    selection?.selected ?? [],
    visibleIds,
  )
  const selectAllChecked = allSelected
    ? true
    : someSelected
      ? 'indeterminate'
      : false
  function toggleAll() {
    if (selection && !selection.disabled)
      selection.onChange(toggleVisible(selection.selected, visibleIds))
  }
  const busy = !!(loading || refreshing || retainingResults || error)
  const primaryHandlers = useRowPrimaryAction()
  const primaryFor = (row: T) => resolveRowPrimary(row, busy, getRowAction)
  const showRows = !loading && !error
  const skeletonCount = Math.min(5, Math.max(1, rows.length || 5))
  const emptyState = (
    <div className="p-8 text-center">
      <Search className="mx-auto mb-3 size-6 text-muted-foreground" />
      <p className="font-medium">
        {retainingResults
          ? tr('Updating records…', 'Memperbarui data…')
          : (emptyTitle ??
            tr('No matching records', 'Tidak ada data yang cocok'))}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">
        {retainingResults
          ? tr('Waiting for matching results.', 'Menunggu hasil yang sesuai.')
          : (emptyDescription ??
            tr(
              'Adjust your search or filters to try again.',
              'Sesuaikan pencarian atau filter untuk mencoba lagi.',
            ))}
      </p>
    </div>
  )
  const errorState = (
    <div className="p-8 text-center">
      <p className="font-medium">
        {tr('Could not load records', 'Data tidak dapat dimuat')}
      </p>
      {onRetry && (
        <Button variant="outline" className="mt-3 min-h-11" onClick={onRetry}>
          {tr('Retry', 'Coba lagi')}
        </Button>
      )}
    </div>
  )
  return (
    <div
      className="min-w-0 overflow-hidden rounded-xl border"
      aria-busy={!!(loading || refreshing || retainingResults)}
      data-retaining-results={retainingResults ? true : undefined}
    >
      {loading && (
        <span
          role="status"
          aria-label={tr('Loading records', 'Memuat data')}
          className="sr-only"
        >
          {tr('Loading records', 'Memuat data')}
        </span>
      )}
      {(refreshing || retainingResults) && !loading && (
        <span role="status" className="sr-only">
          {tr('Updating records', 'Memperbarui data')}
        </span>
      )}
      <div className={cn('hidden md:block', retainingResults && 'opacity-75')}>
        <Table>
          <TableHeader>
            <TableRow>
              {selection && (
                <TableHead className="w-12">
                  <Checkbox
                    aria-label="Select all visible records"
                    checked={selectAllChecked}
                    disabled={busy || selection.disabled}
                    onCheckedChange={toggleAll}
                  />
                </TableHead>
              )}
              {visible.map((column) => (
                <TableHead
                  key={column.id}
                  className="whitespace-nowrap"
                  aria-sort={
                    sort?.columnId === column.id
                      ? sort.direction === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : undefined
                  }
                >
                  {column.sortable && sort ? (
                    <button
                      type="button"
                      className="flex min-h-9 items-center gap-2 font-medium"
                      onClick={() => sort.onChange(column.id)}
                    >
                      {column.label}
                      {sort.columnId === column.id ? (
                        sort.direction === 'asc' ? (
                          <ArrowUp size={13} />
                        ) : (
                          <ArrowDown size={13} />
                        )
                      ) : (
                        <ArrowUpDown size={13} />
                      )}
                    </button>
                  ) : (
                    column.label
                  )}
                </TableHead>
              ))}
              {actions.length > 0 && (
                <TableHead className="w-12 text-right pr-4">
                  {tr('Actions', 'Tindakan')}
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading &&
              Array.from({ length: skeletonCount }, (_, i) => (
                <TableRow key={'skeleton-' + i} aria-hidden="true">
                  {selection && (
                    <TableCell>
                      <Skeleton className="size-4" />
                    </TableCell>
                  )}
                  {visible.map((col) => (
                    <TableCell key={col.id} className="h-[56px]">
                      <DataCellSkeleton shape={col.skeleton} />
                    </TableCell>
                  ))}
                  {actions.length > 0 && (
                    <TableCell>
                      <Skeleton className="ml-auto size-8" />
                    </TableCell>
                  )}
                </TableRow>
              ))}
            {!loading && (error || !rows.length) && (
              <TableRow>
                <TableCell
                  colSpan={
                    visible.length +
                    Number(!!selection) +
                    Number(actions.length > 0)
                  }
                >
                  {error ? errorState : emptyState}
                </TableCell>
              </TableRow>
            )}
            {showRows &&
              rows.map((row) => {
                const id = rowId(row)
                const rowActions = actions.filter(
                  (action) => !action.available || action.available(row),
                )
                const primary = primaryFor(row)
                const rowElement = (
                  <TableRow
                    key={id}
                    data-row-id={id}
                    data-state={
                      selection?.selected.includes(id) ? 'selected' : undefined
                    }
                    tabIndex={
                      !busy && (rowActions.length || primary) ? 0 : undefined
                    }
                    data-primary-row={primary ? 'true' : undefined}
                    aria-keyshortcuts={primary ? 'Enter' : undefined}
                    aria-description={
                      primary
                        ? primary.label +
                          ' · ' +
                          tr('Press Enter', 'Tekan Enter')
                        : undefined
                    }
                    className={
                      primary
                        ? 'cursor-pointer focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-2'
                        : undefined
                    }
                    {...primaryHandlers(
                      primary ? () => primary.onSelect(row) : undefined,
                    )}
                  >
                    {selection && (
                      <TableCell>
                        <Checkbox
                          aria-label={'Select record ' + id}
                          checked={selection.selected.includes(id)}
                          disabled={busy || selection.disabled}
                          onCheckedChange={() => toggleSelection(id)}
                        />
                      </TableCell>
                    )}
                    {visible.map((column) => (
                      <TableCell key={column.id} className="whitespace-nowrap">
                        {column.cell(row)}
                      </TableCell>
                    ))}
                    {actions.length > 0 && (
                      <TableCell className="text-right">
                        <RowActions
                          row={row}
                          actions={rowActions}
                          disabled={busy}
                          label={rowLabel(row)}
                          locale={locale}
                        />
                      </TableCell>
                    )}
                  </TableRow>
                )
                return (
                  <RowContextActions
                    key={id}
                    row={row}
                    actions={rowActions}
                    disabled={busy}
                  >
                    {rowElement}
                  </RowContextActions>
                )
              })}
          </TableBody>
        </Table>
      </div>
      <div
        className={cn('divide-y md:hidden', retainingResults && 'opacity-75')}
      >
        {selection && (
          <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 text-xs font-medium">
            <Checkbox
              aria-label="Select all visible records"
              checked={selectAllChecked}
              disabled={busy || selection.disabled}
              onCheckedChange={toggleAll}
            />
            Select all {visibleIds.length} shown
          </label>
        )}
        {compactMobile && sort?.onSelect ? (
          compactMobile.orderInToolbar ? null : (
            <div className="p-3">
              <DataTableOrder
                columns={visible}
                updating={retainingResults}
                columnId={sort.columnId}
                direction={sort.direction}
                onSelect={sort.onSelect}
                label={compactMobile.sortLabel}
                locale={locale}
                ascendingLabel={compactMobile.ascendingLabel}
                descendingLabel={compactMobile.descendingLabel}
              />
            </div>
          )
        ) : (
          sort &&
          visible.some((column) => column.sortable) && (
            <div
              className="flex flex-wrap items-center gap-2 p-3"
              aria-label="Sort records"
            >
              <span className="text-xs text-muted-foreground">Sort by</span>
              {visible
                .filter((column) => column.sortable)
                .map((column) => (
                  <Button
                    key={column.id}
                    size="sm"
                    variant={
                      sort.columnId === column.id ? 'secondary' : 'outline'
                    }
                    aria-pressed={sort.columnId === column.id}
                    aria-label={
                      'Sort by ' +
                      column.label +
                      (sort.columnId === column.id
                        ? ', ' +
                          (sort.direction === 'asc'
                            ? 'ascending'
                            : 'descending')
                        : '')
                    }
                    onClick={() => sort.onChange(column.id)}
                  >
                    {column.label}
                    {sort.columnId === column.id ? (
                      sort.direction === 'asc' ? (
                        <ArrowUp />
                      ) : (
                        <ArrowDown />
                      )
                    ) : (
                      <ArrowUpDown />
                    )}
                  </Button>
                ))}
            </div>
          )
        )}
        {loading &&
          Array.from({ length: skeletonCount }, (_, i) => (
            <div
              key={'skeleton-' + i}
              className="min-w-0 p-3"
              aria-hidden="true"
            >
              <div className="flex min-h-11 min-w-0 items-center gap-2">
                {selection && <Skeleton className="size-4 shrink-0" />}
                <div className="min-w-0 flex-1">
                  <DataCellSkeleton
                    shape={
                      compactMobile?.skeletonIdentity ?? identity?.skeleton
                    }
                    mobile
                  />
                </div>
                {compactMobile?.skeletonTrailing?.map((shape, index) => (
                  <div key={index} className="shrink-0">
                    <DataCellSkeleton shape={shape} />
                  </div>
                ))}
                {visible
                  .slice(1)
                  .some(
                    (column) =>
                      !compactMobile?.summaryColumnIds?.includes(column.id),
                  ) && <Skeleton className="size-9 shrink-0" />}
                {actions.length > 0 && <Skeleton className="size-9 shrink-0" />}
              </div>
              {compactMobile?.summary && (
                <div className="mt-1 flex min-w-0 items-center gap-1.5">
                  {(compactMobile.skeletonSummary ?? ['text']).map(
                    (shape, index) => (
                      <DataCellSkeleton key={index} shape={shape} />
                    ),
                  )}
                </div>
              )}
            </div>
          ))}
        {!loading &&
          (error || !rows.length) &&
          (error ? errorState : emptyState)}
        {showRows &&
          rows.map((row) => {
            const id = rowId(row)
            const isExpanded = expanded.includes(id)
            const rowActions = actions.filter(
              (action) => !action.available || action.available(row),
            )
            const primary = primaryFor(row)
            const mobilePrimary =
              primary ??
              (retainingResults
                ? resolveRowPrimary(row, false, getRowAction)
                : undefined)
            const mobileIdentity =
              compactMobile?.identity?.(row) ?? identity?.cell(row) ?? id
            const detailColumns = visible
              .slice(1)
              .filter((c) => !compactMobile?.summaryColumnIds?.includes(c.id))
            return (
              <div
                key={id}
                data-row-id={id}
                data-primary-row={primary ? 'true' : undefined}
                className={cn('p-3', primary && 'cursor-pointer')}
                {...primaryHandlers(
                  primary ? () => primary.onSelect(row) : undefined,
                )}
              >
                <div className="flex items-center gap-2">
                  {selection && (
                    <Checkbox
                      aria-label={'Select record ' + id}
                      checked={selection.selected.includes(id)}
                      disabled={busy || selection.disabled}
                      onCheckedChange={() => toggleSelection(id)}
                    />
                  )}
                  {mobilePrimary ? (
                    <>
                      <button
                        type="button"
                        className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left rounded-md focus-visible:outline-2 focus-visible:outline-ring"
                        disabled={!primary}
                        aria-label={mobilePrimary.label + ': ' + rowLabel(row)}
                        {...primaryHandlers(
                          primary ? () => primary.onSelect(row) : undefined,
                          {
                            nativeButton: true,
                          },
                        )}
                      >
                        <span className="min-w-0 flex-1 break-words font-medium">
                          {mobileIdentity}
                        </span>
                      </button>
                      {detailColumns.length > 0 && (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="size-11 shrink-0"
                          disabled={retainingResults}
                          aria-expanded={isExpanded}
                          aria-label={
                            (isExpanded
                              ? tr(
                                  'Hide row fields for ',
                                  'Sembunyikan kolom untuk ',
                                )
                              : tr(
                                  'Show row fields for ',
                                  'Tampilkan kolom untuk ',
                                )) + rowLabel(row)
                          }
                          onClick={() =>
                            setExpanded((value) =>
                              isExpanded
                                ? value.filter((key) => key !== id)
                                : [...value, id],
                            )
                          }
                        >
                          <ChevronDown
                            aria-hidden
                            className={cn(
                              'size-4 transition-transform',
                              isExpanded && 'rotate-180',
                            )}
                          />
                        </Button>
                      )}
                    </>
                  ) : detailColumns.length > 0 ? (
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 items-center gap-3 text-left min-h-11"
                      disabled={retainingResults}
                      aria-expanded={isExpanded}
                      onClick={() =>
                        setExpanded((value) =>
                          isExpanded
                            ? value.filter((key) => key !== id)
                            : [...value, id],
                        )
                      }
                    >
                      <span className="min-w-0 flex-1 break-words font-medium">
                        {mobileIdentity}
                      </span>
                      <ChevronDown
                        className={cn(
                          'size-4 shrink-0 transition-transform',
                          isExpanded && 'rotate-180',
                        )}
                        aria-hidden="true"
                      />
                    </button>
                  ) : (
                    <span className="min-w-0 flex-1 break-words font-medium">
                      {mobileIdentity}
                    </span>
                  )}
                  {rowActions.length > 0 && (
                    <RowActions
                      row={row}
                      actions={rowActions}
                      disabled={busy}
                      label={rowLabel(row)}
                      locale={locale}
                    />
                  )}
                </div>
                {compactMobile?.summary && (
                  <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    {compactMobile.summary(row)}
                  </div>
                )}
                {isExpanded && detailColumns.length > 0 && (
                  <dl className="mt-2 grid gap-3 rounded-lg bg-muted p-3">
                    {detailColumns.map((column) => (
                      <div
                        key={column.id}
                        className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-3 text-sm"
                      >
                        <dt className="text-muted-foreground">
                          {column.label}
                        </dt>
                        <dd className="break-words text-right">
                          {column.cell(row)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            )
          })}
      </div>
      {navigation.mode === 'pagination' ? (
        <div
          data-slot="table-pagination"
          className="@container min-w-0 border-t px-3 py-2.5"
        >
          <div className="grid min-w-0 items-center gap-3 @min-[38rem]:grid-cols-[minmax(0,1fr)_auto]">
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 @min-[38rem]:flex">
              <p
                aria-live="polite"
                className="min-w-0 break-words text-sm leading-5 text-muted-foreground"
              >
                {retainingResults ? (
                  tr(
                    'Updating · previous results',
                    'Memperbarui · hasil sebelumnya',
                  )
                ) : (
                  <>
                    <span className="font-medium tabular-nums text-foreground">
                      {loading ? '—' : `${pagination.first}–${pagination.last}`}
                    </span>{' '}
                    {tr('of', 'dari')}{' '}
                    <span className="font-medium tabular-nums text-foreground">
                      {loading ? '—' : navigation.total}
                    </span>{' '}
                    {tr('records', 'data')}
                  </>
                )}
              </p>
              {navigation.onPageSizeChange && (
                <label className="flex shrink-0 items-center gap-2 border-l border-border/75 pl-3 text-sm font-medium text-foreground">
                  {tr('Per page', 'Per halaman')}
                  <Select
                    disabled={busy}
                    value={String(navigation.pageSize)}
                    onValueChange={(value) =>
                      navigation.onPageSizeChange?.(Number(value))
                    }
                  >
                    <SelectTrigger
                      size="sm"
                      aria-label={tr('Records per page', 'Data per halaman')}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent
                      position="popper"
                      align="start"
                      sideOffset={6}
                      className="portal-select-options min-w-24"
                    >
                      {[5, 10, 20, 25, 50].map((size) => (
                        <SelectItem key={size} value={String(size)}>
                          {size}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </label>
              )}
            </div>
            <div className="flex min-w-0 items-center justify-between gap-2 border-t border-border/75 pt-2.5 @min-[38rem]:justify-end @min-[38rem]:border-t-0 @min-[38rem]:pt-0">
              <p className="text-sm text-muted-foreground">
                {tr('Page', 'Halaman')}{' '}
                <span className="font-medium tabular-nums text-foreground">
                  {retainingResults ? '—' : navigation.page}
                </span>{' '}
                {tr('of', 'dari')}{' '}
                <span className="font-medium tabular-nums text-foreground">
                  {loading || retainingResults ? '—' : pagination.totalPages}
                </span>
              </p>
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label={tr('Previous page', 'Halaman sebelumnya')}
                  disabled={busy || navigation.page <= 1}
                  onClick={() => navigation.onPageChange(navigation.page - 1)}
                >
                  <ChevronLeft />
                </Button>
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label={tr('Next page', 'Halaman berikutnya')}
                  disabled={busy || navigation.page >= pagination.totalPages}
                  onClick={() => navigation.onPageChange(navigation.page + 1)}
                >
                  <ChevronRight />
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div
          ref={sentinel}
          className="border-t p-3 text-center text-xs text-muted-foreground"
        >
          {navigation.loadingMore ? (
            'Loading more…'
          ) : navigation.hasMore ? (
            <Button variant="text" size="sm" onClick={navigation.onLoadMore}>
              Load more
            </Button>
          ) : (
            'End of results'
          )}
        </div>
      )}
    </div>
  )
}

interface DataTableColumnVisibility<T> {
  columns: readonly DataColumn<T>[]
  hiddenColumns: readonly string[]
  onColumnsChange: (value: string[]) => void
}

export function DataTableColumnsMenu<T>({
  columns,
  hiddenColumns,
  onColumnsChange,
  locale = 'en',
}: DataTableColumnVisibility<T> & { locale?: 'en' | 'id' }) {
  const tr = (en: string, id: string) => (locale === 'id' ? id : en)
  const [columnQuery, setColumnQuery] = useState('')
  return (
    <Popover
      onOpenChange={(open) => {
        if (!open) setColumnQuery('')
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="w-full min-w-0 min-h-(--portal-control-height-sm)"
        >
          <Columns3 /> {tr('Columns', 'Kolom')}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[min(18rem,calc(100vw-2rem))] p-3"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="font-medium text-sm">
            {tr('Visible columns', 'Kolom terlihat')}
          </p>
          <p className="text-xs text-muted-foreground">
            {visibleTableColumns(columns, hiddenColumns).length} of{' '}
            {columns.length}
          </p>
        </div>
        <Input
          className="mt-2"
          controlSize="sm"
          aria-label={tr('Find column', 'Cari kolom')}
          placeholder={tr('Find column…', 'Cari kolom…')}
          value={columnQuery}
          onChange={(event) => setColumnQuery(event.target.value)}
        />
        <div className="mt-2 max-h-64 overflow-y-auto">
          {columns
            .filter((column) =>
              column.label.toLowerCase().includes(columnQuery.toLowerCase()),
            )
            .map((column) => (
              <label
                key={column.id}
                className="portal-option-row flex items-center gap-2 rounded-md px-1 text-sm"
              >
                <Checkbox
                  disabled={column.required}
                  checked={
                    column.required || !hiddenColumns.includes(column.id)
                  }
                  onCheckedChange={(checked) =>
                    onColumnsChange(
                      setTableColumnVisibility(
                        columns,
                        hiddenColumns,
                        column.id,
                        checked === true,
                      ),
                    )
                  }
                />
                <span className="flex-1">{column.label}</span>
                {column.required && (
                  <span className="text-xs text-muted-foreground">
                    {tr('Required', 'Wajib')}
                  </span>
                )}
              </label>
            ))}
        </div>
        {!columns.some((column) =>
          column.label.toLowerCase().includes(columnQuery.toLowerCase()),
        ) && (
          <p className="px-1 py-3 text-sm text-muted-foreground">
            {tr('No matching columns.', 'Tidak ada kolom yang cocok.')}
          </p>
        )}
        {hiddenTableColumnIds(columns, hiddenColumns).length > 0 && (
          <Button
            variant="text"
            className="mt-2 w-full"
            size="sm"
            onClick={() => onColumnsChange([])}
          >
            {tr('Reset columns', 'Reset kolom')}
          </Button>
        )}
      </PopoverContent>
    </Popover>
  )
}

export function DataTableHeader<T>({
  title,
  description,
  actions,
  columnVisibility,
  exportMenu,
}: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  columnVisibility?: DataTableColumnVisibility<T>
  exportMenu?: ExportMenuProps
}) {
  const showColumns =
    columnVisibility && hasOptionalTableColumns(columnVisibility.columns)
  const showUtilities = showColumns || exportMenu
  return (
    <header
      data-slot="data-table-header"
      className="flex min-w-0 flex-wrap items-start justify-between gap-2"
    >
      <div className="min-w-0 flex-[1_1_15rem]">
        <h2 className="break-words text-lg font-semibold">{title}</h2>
        {description && (
          <p className="text-sm text-muted-foreground">{description}</p>
        )}
      </div>
      {(actions || showUtilities) && (
        <div className="ml-auto flex max-w-full min-w-0 flex-[0_1_auto] flex-wrap items-center justify-end gap-2">
          {actions && (
            <div
              data-slot="data-table-header-actions"
              className="flex min-w-0 flex-wrap items-center justify-end gap-2"
            >
              {actions}
            </div>
          )}
          {showUtilities && (
            <div
              role="group"
              aria-label="Table utilities"
              data-slot="data-table-utilities"
              className="ml-auto inline-grid shrink-0 grid-flow-col auto-cols-fr items-center gap-2"
            >
              {showColumns && <DataTableColumnsMenu {...columnVisibility} />}
              {exportMenu && <ExportMenu {...exportMenu} />}
            </div>
          )}
        </div>
      )}
    </header>
  )
}

export function DataTableToolbar({
  search,
  onSearch,
  facets,
  onClear,
  canClear,
  bulkSelection,
}: {
  search: string
  onSearch: (value: string) => void
  facets: readonly DataFacet[]
  onClear: () => void
  canClear: boolean
  bulkSelection?: DataTableBulkSelection
}) {
  const searchRef = useRef<HTMLInputElement>(null)
  const bulkTriggerRef = useRef<HTMLButtonElement>(null)
  const selectionIds = [...new Set(bulkSelection?.selected ?? [])]
  const selectedHere = selectionState(
    selectionIds,
    bulkSelection?.visibleIds ?? [],
  ).count
  return (
    <div
      className="flex flex-wrap items-center gap-2"
      aria-label="Table toolbar"
      data-portal-shortcut-context
      role="group"
      tabIndex={0}
    >
      <div className="relative min-w-0 flex-1 basis-full sm:basis-44 sm:max-w-[22rem]">
        <Search
          className="absolute top-1/2 -translate-y-1/2 left-3 size-4 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          ref={searchRef}
          data-portal-shortcut-search
          controlSize="sm"
          aria-label="Search records"
          placeholder="Search records…"
          className="pl-9"
          value={search}
          onChange={(event) => onSearch(event.target.value)}
        />
      </div>
      {facets.map((facet) => (
        <Popover key={facet.label}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className={cn(
                'justify-start min-w-0',
                !facet.selected.length ? 'border-dashed' : 'border-solid',
              )}
            >
              {facet.label}
              {facet.selected.length === 1
                ? ': ' + facet.selected[0]
                : facet.selected.length > 1
                  ? ': ' + facet.selected.length + ' selected'
                  : ''}
              <ChevronDown />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-52 p-2">
            {facet.values.map((value) => (
              <label
                key={value}
                className="portal-option-row flex cursor-pointer items-center gap-2 rounded-md px-2 text-sm hover:bg-muted"
              >
                <Checkbox
                  checked={facet.selected.includes(value)}
                  onCheckedChange={(checked) =>
                    facet.onChange(
                      checked
                        ? [...facet.selected, value]
                        : facet.selected.filter((item) => item !== value),
                    )
                  }
                />
                {value}
              </label>
            ))}
          </PopoverContent>
        </Popover>
      ))}
      {canClear && (
        <Button variant="text" size="sm" className="min-w-0" onClick={onClear}>
          <X /> Clear
        </Button>
      )}
      {bulkSelection && selectionIds.length > 0 && (
        <div
          role="group"
          aria-label="Selected records"
          className="flex min-w-0 basis-full flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-lg border bg-accent/50 px-3 py-1"
        >
          <div role="status" aria-live="polite" className="min-w-0 text-xs">
            <span className="font-semibold text-foreground">
              {selectionIds.length} selected
            </span>
            {selectedHere !== selectionIds.length && (
              <span className="ml-2 text-muted-foreground">
                {selectedHere} shown · {selectionIds.length - selectedHere}{' '}
                elsewhere
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {bulkSelection.actions.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    ref={bulkTriggerRef}
                    variant="outline"
                    size="sm"
                    className="min-w-0"
                    aria-label="Bulk actions"
                    disabled={bulkSelection.disabled}
                  >
                    Actions <ChevronDown aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="min-w-40"
                  onCloseAutoFocus={(event) => {
                    if (!bulkTriggerRef.current?.isConnected) {
                      event.preventDefault()
                      searchRef.current?.focus({ preventScroll: true })
                    }
                  }}
                >
                  {bulkSelection.actions.map((action) => (
                    <DropdownMenuItem
                      key={action.label}
                      disabled={action.disabled || bulkSelection.disabled}
                      onSelect={() => action.onSelect(selectionIds)}
                    >
                      {action.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            <Button
              type="button"
              variant="text"
              size="sm"
              className="min-w-0"
              aria-label="Clear selection"
              onClick={() => {
                searchRef.current?.focus({ preventScroll: true })
                bulkSelection.onClear()
              }}
            >
              Clear
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
