export interface SelectOption {
  value: string
  label: string
  description?: string
  category?: string
  disabled?: boolean
}

export function optionCategories(options: readonly SelectOption[]) {
  return [
    ...new Set(
      options.flatMap((option) => (option.category ? [option.category] : [])),
    ),
  ]
}

function normalizeSearch(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
}

export function filterSelectOptions(
  options: readonly SelectOption[],
  query: string,
  category?: string,
) {
  const terms = normalizeSearch(query).split(/\s+/).filter(Boolean)
  return options.filter((option) => {
    if (category !== undefined && option.category !== category) return false
    const searchable = normalizeSearch(
      [option.label, option.description, option.category]
        .filter(Boolean)
        .join(' '),
    )
    return terms.every((term) => searchable.includes(term))
  })
}

/** A short known list needs typeahead, not a second search field. Remote
 * search and category/description-rich lists keep searchable semantics. */
export function needsOptionSearch(
  options: readonly SelectOption[],
  explicit?: boolean,
  remote = false,
  categories = false,
) {
  if (remote || categories) return true
  if (explicit !== undefined) return explicit
  return (
    options.length > 6 ||
    options.some((option) => !!option.description || !!option.category)
  )
}

/** Choose a compact snap once per open; query results never resize the sheet. */
export function optionDrawerCompactFraction(
  initialOptionCount: number,
  viewportHeight: number,
) {
  const rows = Math.max(3, Math.min(6, initialOptionCount))
  const desired = 44 + 56 + 44 + rows * 44 + 20
  return Math.min(0.56, Math.max(0.34, desired / Math.max(viewportHeight, 1)))
}
