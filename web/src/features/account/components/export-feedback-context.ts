import { createContext, useContext } from 'react'
import type { ExportFormat } from '@/services/api/export-file'
import type {
  ExportColumn,
  LogFilters,
  OperationsScope,
  Projection,
} from '@/features/operations/api/operations-client'

export type OperationsExportRequest = {
  accountId: string
  scope: OperationsScope
  kind: Projection
  filters: LogFilters
  columns: ExportColumn[]
  format: ExportFormat
}
export type AnnouncementReadersExportRequest = {
  accountId: string
  announcementId: string
  teamId?: string
  format: ExportFormat
}
export type ExportRequest =
  OperationsExportRequest | AnnouncementReadersExportRequest
type ExportFeedback = {
  request: (input: ExportRequest) => Promise<void>
  requesting: boolean
  available: boolean
  download: (noticeId: string) => Promise<boolean>
}
export const ExportFeedbackContext = createContext<ExportFeedback | null>(null)
export function useExportFeedback() {
  return useContext(ExportFeedbackContext)
}
