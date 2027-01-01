interface ColumnVisibilityOption {
  id: string
  required?: boolean
}

export function visibleTableColumns<T extends ColumnVisibilityOption>(
  columns: readonly T[],
  hidden: readonly string[],
) {
  const hiddenIds = new Set(hidden)
  return columns.filter(
    (column) => column.required || !hiddenIds.has(column.id),
  )
}

export function hiddenTableColumnIds(
  columns: readonly ColumnVisibilityOption[],
  hidden: readonly string[],
) {
  const hiddenIds = new Set(hidden)
  return columns
    .filter((column) => !column.required && hiddenIds.has(column.id))
    .map((column) => column.id)
}

export function hasOptionalTableColumns(
  columns: readonly ColumnVisibilityOption[],
) {
  return columns.some((column) => !column.required)
}

export function setTableColumnVisibility(
  columns: readonly ColumnVisibilityOption[],
  hidden: readonly string[],
  id: string,
  visible: boolean,
) {
  const next = new Set(hidden)
  const column = columns.find((candidate) => candidate.id === id)
  if (column && !column.required) {
    if (visible) next.delete(id)
    else next.add(id)
  }
  return hiddenTableColumnIds(columns, [...next])
}
