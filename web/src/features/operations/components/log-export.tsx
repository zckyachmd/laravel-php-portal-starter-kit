import { advertisedExportFormats } from '@/services/api/export-file'
import { ExportMenu } from '@/components/shared/export-menu'
import { useExportFeedback } from '@/features/account/components/export-feedback-context'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import type {
  OperationsScope,
  Projection,
  LogFilters,
  ExportColumn,
} from '../api/operations-client'
export function LogExport({
  accountId,
  scope,
  kind,
  filters,
  total,
  disabled,
  columns,
}: {
  accountId: string
  scope: OperationsScope
  kind: Projection
  filters: LogFilters
  total: number | null
  disabled: boolean
  columns: ExportColumn[]
}) {
  const formats = advertisedExportFormats(useSessionIdentity().export_formats)
  const { language } = useAuthLanguage()
  const feedback = useExportFeedback()
  return (
    <ExportMenu
      formats={formats}
      locale={language}
      filterCount={
        Number(!!filters.search) +
        Number(!!filters.module) +
        Number(!!filters.action) +
        Number(!!filters.outcome) +
        Number(!!filters.scope && filters.scope !== 'all') +
        1
      }
      rowCount={total}
      maxRows={2000}
      pending={disabled || !feedback?.available || feedback.requesting}
      onRequest={(format) => {
        if (formats.includes(format) && !disabled)
          void feedback?.request({
            accountId,
            scope,
            kind,
            filters,
            columns,
            format,
          })
      }}
    />
  )
}
