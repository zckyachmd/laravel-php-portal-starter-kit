import { ApiResponseError, assertPortalPrefix } from './client.ts'

export type ExportFormat = 'csv' | 'xlsx'
export type ExportFeature =
  | 'users-directory'
  | 'users-invitations'
  | 'logs-activity'
  | 'logs-audit'
  | 'teams-activity'
  | 'teams-audit'
  | 'announcements-readers'
export type ExportFile = { blob: Blob; filename: string; format: ExportFormat }

const types = {
  csv: 'text/csv',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const
const maxBytes = 8 * 1024 * 1024
const dateSuffix = '[0-9]{8}-[0-9]{6}[+-][0-9]{4}'
const legacyNames = {
  'users-directory': 'users.csv',
  'users-invitations': 'invitations.csv',
  'logs-activity': 'operations-export.csv',
  'logs-audit': 'operations-export.csv',
  'teams-activity': 'operations-export.csv',
  'teams-audit': 'operations-export.csv',
  'announcements-readers': null,
} satisfies Record<ExportFeature, string | null>

export const exportAccept = Object.values(types).join(', ')

/** Unknown/missing capability never exposes an unimplemented XLSX action. */
export function advertisedExportFormats(
  value: unknown,
): readonly ExportFormat[] {
  if (
    !Array.isArray(value) ||
    value.length > 2 ||
    value.some((v) => v !== 'csv' && v !== 'xlsx') ||
    new Set(value).size !== value.length ||
    !value.includes('csv')
  )
    return ['csv']
  return value.includes('xlsx') ? ['csv', 'xlsx'] : ['csv']
}

/** Exact server-controlled names only; legacy CSV jobs remain downloadable after deployment. */
export function exportAttachment(
  response: Response,
  features: readonly ExportFeature[],
  expectedFormat?: ExportFormat,
): { filename: string; format: ExportFormat } {
  const type = response.headers
    .get('Content-Type')
    ?.split(';')[0]
    .trim()
    .toLowerCase()
  const format =
    type === types.csv ? 'csv' : type === types.xlsx ? 'xlsx' : null
  const filename = /^attachment; filename="([a-z0-9+.-]{1,96})"$/.exec(
    response.headers.get('Content-Disposition') ?? '',
  )?.[1]
  if (
    response.status !== 200 ||
    !format ||
    (expectedFormat && expectedFormat !== format) ||
    !filename ||
    !response.headers
      .get('Cache-Control')
      ?.split(',')
      .map((v) => v.trim().toLowerCase())
      .includes('no-store') ||
    !features.some((feature) => {
      const qualifier =
        feature === 'announcements-readers'
          ? '[a-z0-9-]{1,10}-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}-'
          : ''
      return (
        new RegExp(
          '^' + feature + '-' + qualifier + dateSuffix + '\\.' + format + '$',
        ).test(filename) ||
        (format === 'csv' && legacyNames[feature] === filename)
      )
    })
  )
    throw new ApiResponseError('Unexpected export response')
  return { filename, format }
}

export async function readExportFile(
  response: Response,
  features: readonly ExportFeature[],
  expectedFormat?: ExportFormat,
): Promise<ExportFile> {
  assertPortalPrefix(response)
  const attachment = exportAttachment(response, features, expectedFormat)
  const reader = response.body?.getReader()
  if (!reader) throw new ApiResponseError('Missing export body')
  const parts: Uint8Array<ArrayBuffer>[] = []
  let bytes = 0
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      bytes += chunk.value.byteLength
      if (bytes > maxBytes) throw new ApiResponseError('Unexpected export size')
      parts.push(new Uint8Array(chunk.value))
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  if (bytes === 0) throw new ApiResponseError('Empty export body')
  return {
    ...attachment,
    blob: new Blob(parts, { type: types[attachment.format] }),
  }
}

export function downloadExportFile(file: ExportFile) {
  const url = URL.createObjectURL(file.blob),
    anchor = document.createElement('a')
  try {
    anchor.href = url
    anchor.download = file.filename
    anchor.style.display = 'none'
    document.body.append(anchor)
    anchor.click()
  } finally {
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
