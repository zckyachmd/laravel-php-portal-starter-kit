/** Route-owned, allowlisted, shareable page state. Never use for form drafts. */
export type FilterValue = string | number | boolean
export type PageFilterField<T extends FilterValue> = {
  defaultValue: T
  parse: (value: unknown) => T | undefined
  history?: 'replace' | 'push'
}
type Fields = Record<string, PageFilterField<FilterValue>>
type State<F extends Fields> = {
  [K in keyof F]: F[K]['defaultValue']
}
type Query<F extends Fields> = { [K in keyof F]: State<F>[K] | undefined }
export type FilterPatch<F extends Fields> = Partial<Record<keyof F, unknown>>
export function pageFilterSchema<const F extends Fields>(fields: F) {
  function validate(input: Record<string, unknown>): Query<F> {
    return Object.fromEntries(
      Object.entries(fields).map(([key, field]) => {
        const parsed = field.parse(input[key])
        return [key, parsed === field.defaultValue ? undefined : parsed]
      }),
    ) as Query<F>
  }
  function read(input: Record<string, unknown>): State<F> {
    const parsed = validate(input)
    return Object.fromEntries(
      Object.entries(fields).map(([key, field]) => [
        key,
        parsed[key] ?? field.defaultValue,
      ]),
    ) as State<F>
  }
  function patch(input: Record<string, unknown>, changes: FilterPatch<F>) {
    return validate({ ...input, ...changes })
  }
  function replaceHistory(changes: FilterPatch<F>) {
    const keys = Object.keys(changes)
    return (
      keys.length > 0 && keys.every((key) => fields[key]?.history === 'replace')
    )
  }
  return { fields, validate, read, patch, replaceHistory }
}
export function filterChoice<const T extends string>(
  defaultValue: T,
  options: readonly T[],
): PageFilterField<T> {
  return {
    defaultValue,
    parse: (value) =>
      typeof value === 'string' && options.includes(value as T)
        ? (value as T)
        : undefined,
  }
}
export function filterText(maxLength: number): PageFilterField<string> {
  return {
    defaultValue: '',
    history: 'replace',
    parse(value) {
      const text =
        typeof value === 'number' && Number.isSafeInteger(value)
          ? String(value)
          : value
      return typeof text === 'string' && text.length <= maxLength
        ? text
        : undefined
    },
  }
}
export function filterPage(max = 10000): PageFilterField<number> {
  return {
    defaultValue: 1,
    parse(value) {
      const n =
        typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
      return typeof n === 'number' &&
        Number.isSafeInteger(n) &&
        n > 0 &&
        n <= max
        ? n
        : undefined
    },
  }
}
