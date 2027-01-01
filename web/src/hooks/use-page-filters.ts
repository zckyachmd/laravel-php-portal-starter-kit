import { usePageRouteState } from './use-page-route-state'
import {
  pageFilterSchema,
  type PageFilterField,
  type FilterValue,
  type FilterPatch,
} from '@/lib/page-filter-schema'

type Fields = Record<string, PageFilterField<FilterValue>>

/** Page controls are URL-backed by default. A route registers the schema once. */
export function usePageFilters<const F extends Fields>(
  schema: ReturnType<typeof pageFilterSchema<F>>,
  validateRoute: (
    search: Record<string, unknown>,
  ) => Record<string, unknown> = schema.validate,
) {
  const page = usePageRouteState(validateRoute)
  const value = schema.read(page.value)
  function update(
    changes: FilterPatch<F>,
    replace = schema.replaceHistory(changes),
  ) {
    page.update((previous) => schema.patch(previous, changes), { replace })
  }
  function bind<K extends Extract<keyof F, string>>(key: K) {
    return {
      value: value[key],
      onChange: (next: unknown) => update({ [key]: next } as FilterPatch<F>),
    }
  }
  function tab<K extends Extract<keyof F, string>>(key: K) {
    const field = bind(key)
    return {
      value: String(field.value),
      onValueChange: (next: string) => field.onChange(next),
    }
  }
  return { value, update, bind, tab }
}
