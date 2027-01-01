import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DataTable,
  DataTableHeader,
  DataTableToolbar,
  type DataColumn,
} from '@/components/shared/data-table'

interface SpecimenRecord {
  id: string
  name: string
  status: 'Ready' | 'Pending'
  category: string
  updated: string
  description: string
}
const initialRecords: SpecimenRecord[] = [
  {
    id: '1',
    name: 'Button',
    status: 'Ready',
    category: 'Primitive',
    updated: '22 Dec',
    description: 'Action control',
  },
  {
    id: '2',
    name: 'Input',
    status: 'Ready',
    category: 'Primitive',
    updated: '22 Dec',
    description: 'Text and value entry',
  },
  {
    id: '3',
    name: 'Dialog',
    status: 'Ready',
    category: 'Overlay',
    updated: '22 Dec',
    description: 'Confirmation',
  },
  {
    id: '4',
    name: 'Notification',
    status: 'Ready',
    category: 'Shared',
    updated: '23 Dec',
    description: 'Inbox item',
  },
  {
    id: '5',
    name: 'Workflow',
    status: 'Pending',
    category: 'Shared',
    updated: '23 Dec',
    description: 'Future API integration',
  },
  {
    id: '6',
    name: 'Sheet',
    status: 'Ready',
    category: 'Overlay',
    updated: '23 Dec',
    description: 'Responsive panel',
  },
  {
    id: '7',
    name: 'Skeleton',
    status: 'Ready',
    category: 'Primitive',
    updated: '23 Dec',
    description: 'Loading state',
  },
  {
    id: '8',
    name: 'Timeline',
    status: 'Pending',
    category: 'Shared',
    updated: '23 Dec',
    description: 'Audit composition',
  },
]
const columns: DataColumn<SpecimenRecord>[] = [
  {
    id: 'name',
    label: 'Component',
    required: true,
    sortable: true,
    cell: (row) => row.name,
  },
  {
    id: 'status',
    label: 'Status',
    cell: (row) => (
      <Badge
        variant="outline"
        className={
          row.status === 'Ready'
            ? 'bg-success-surface text-success'
            : 'bg-warning-surface text-warning'
        }
      >
        {row.status}
      </Badge>
    ),
  },
  { id: 'category', label: 'Category', cell: (row) => row.category },
  { id: 'updated', label: 'Updated', cell: (row) => row.updated },
  { id: 'description', label: 'Description', cell: (row) => row.description },
]
export function TableSpecimen() {
  const [records, setRecords] = useState(initialRecords)
  const [search, setSearch] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [status, setStatus] = useState<string[]>([])
  const [hidden, setHidden] = useState<string[]>([])
  const [displayHidden, setDisplayHidden] = useState<string[]>([])
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc')
  useEffect(() => {
    const timeout = window.setTimeout(() => setDisplayHidden(hidden), 180)
    return () => window.clearTimeout(timeout)
  }, [hidden])
  const [selected, setSelected] = useState<string[]>([])
  const [page, setPage] = useState(1)
  const [size, setSize] = useState(5)
  const [scroll, setScroll] = useState(false)
  const [loaded, setLoaded] = useState(5)
  useEffect(() => {
    const id = window.setTimeout(() => {
      setAppliedSearch(search)
      setPage(1)
      setLoaded(5)
    }, 180)
    return () => window.clearTimeout(id)
  }, [search])
  const filtered = records
    .filter(
      (record) =>
        (!status.length || status.includes(record.status)) &&
        record.name.toLowerCase().includes(appliedSearch.trim().toLowerCase()),
    )
    .sort((a, b) =>
      sortDirection === 'asc'
        ? a.name.localeCompare(b.name)
        : b.name.localeCompare(a.name),
    )
  const load = useCallback(() => setLoaded((value) => value + 5), [])
  const visibleRows = scroll
    ? filtered.slice(0, loaded)
    : filtered.slice((page - 1) * size, page * size)
  function changeSelectedStatus(
    ids: readonly string[],
    nextStatus: SpecimenRecord['status'],
  ) {
    // Demo only: apply explicit selected IDs to local fixture records.
    const targets = new Set(ids)
    const changed = records.filter(
      (record) => targets.has(record.id) && record.status !== nextStatus,
    ).length
    setRecords((previous) =>
      previous.map((record) =>
        targets.has(record.id) ? { ...record, status: nextStatus } : record,
      ),
    )
    setSelected([])
    setPage(1)
    setLoaded(5)
    toast.success(
      changed > 0
        ? changed +
            ' specimen' +
            (changed === 1 ? '' : 's') +
            ' marked ' +
            nextStatus.toLowerCase()
        : 'Selected specimens already ' + nextStatus.toLowerCase(),
      { description: 'Local preview only; no API request.' },
    )
  }
  return (
    <section className="space-y-3">
      <DataTableHeader
        title="Data table"
        description="Synthetic component records. No user information."
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setScroll((value) => !value)
              setPage(1)
              setLoaded(5)
            }}
          >
            {scroll ? 'Use pagination' : 'Use load on scroll'}
          </Button>
        }
        columnVisibility={{
          columns,
          hiddenColumns: hidden,
          onColumnsChange: setHidden,
        }}
        exportMenu={{
          filterCount: Number(!!appliedSearch.trim()) + Number(!!status.length),
          rowCount: appliedSearch === search ? filtered.length : null,
          onRequest: (format) =>
            toast.info(format.toUpperCase() + ' preview only', {
              description: 'No file requested; export API not connected.',
            }),
        }}
      />
      <DataTableToolbar
        search={search}
        onSearch={(value) => {
          setSelected([])
          setSearch(value)
        }}
        facets={[
          {
            label: 'Status',
            values: ['Ready', 'Pending'],
            selected: status,
            onChange: (value) => {
              setStatus(value)
              setSelected([])
              setPage(1)
              setLoaded(5)
            },
          },
        ]}
        canClear={!!search || !!status.length}
        onClear={() => {
          setSearch('')
          setStatus([])
          setSelected([])
          setPage(1)
          setLoaded(5)
        }}
        bulkSelection={{
          selected,
          visibleIds: visibleRows.map((row) => row.id),
          disabled: search !== appliedSearch,
          onClear: () => setSelected([]),
          actions: [
            {
              label: 'Mark as ready',
              onSelect: (ids) => changeSelectedStatus(ids, 'Ready'),
            },
            {
              label: 'Mark as pending',
              onSelect: (ids) => changeSelectedStatus(ids, 'Pending'),
            },
          ],
        }}
      />
      <DataTable
        rows={visibleRows}
        rowId={(row) => row.id}
        columns={columns}
        hiddenColumns={displayHidden}
        sort={{
          columnId: 'name',
          direction: sortDirection,
          onChange: () => {
            setSortDirection((v) => (v === 'asc' ? 'desc' : 'asc'))
            setPage(1)
          },
        }}
        selection={{
          selected,
          onChange: setSelected,
          disabled: search !== appliedSearch,
        }}
        actions={[
          {
            label: 'Inspect specimen',
            onSelect: (row) =>
              toast.info(row.name, { description: row.description }),
          },
        ]}
        navigation={
          scroll
            ? {
                mode: 'scroll',
                hasMore: loaded < filtered.length,
                loadingMore: false,
                onLoadMore: load,
              }
            : {
                mode: 'pagination',
                page,
                pageSize: size,
                total: filtered.length,
                onPageChange: setPage,
                onPageSizeChange: (value) => {
                  setSize(value)
                  setPage(1)
                },
              }
        }
      />
    </section>
  )
}
