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
