import { filterChoice, pageFilterSchema } from '../../lib/page-filter-schema.ts'
export const operationsSettingsFilters = pageFilterSchema({
  tab: filterChoice('analytics', ['analytics', 'logs', 'exports']),
})
