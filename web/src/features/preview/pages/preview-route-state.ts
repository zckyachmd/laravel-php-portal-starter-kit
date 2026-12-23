export const previewSections = [
  { value: 'all', label: 'All components' },
  { value: 'forms', label: 'Forms & pickers' },
  { value: 'overlays', label: 'Overlays & sizing' },
  { value: 'feedback', label: 'Feedback & status' },
  { value: 'tables', label: 'Data tables' },
  { value: 'shell', label: 'Shell & navigation' },
] as const
export type PreviewSection = (typeof previewSections)[number]['value']
const families = [
  'forms',
  'navigation',
  'feedback',
  'media',
  'communication',
] as const
export type PreviewFamily = (typeof families)[number]
export function validatePreviewSection(search: Record<string, unknown>): {
  section: PreviewSection
} {
  return {
    section:
      previewSections.find((item) => item.value === search.section)?.value ??
      'all',
  }
}
export function validatePreviewFamily(search: Record<string, unknown>): {
  family: PreviewFamily
} {
  return { family: families.find((item) => item === search.family) ?? 'forms' }
}

export const pagePreviewStates = [
  401,
  403,
  404,
  419,
  422,
  429,
  500,
  'offline',
  'maintenance',
] as const
export type PagePreviewState = (typeof pagePreviewStates)[number]
export type PagePreviewContext = 'public' | 'workspace'
export function validatePreviewPageState(search: Record<string, unknown>): {
  state: PagePreviewState
  context: PagePreviewContext
} {
  const requested =
    typeof search.state === 'number' || typeof search.state === 'string'
      ? String(search.state)
      : undefined
  const state =
    pagePreviewStates.find((value) => String(value) === requested) ?? 404
  return {
    state,
    context: search.context === 'public' ? 'public' : 'workspace',
  }
}
