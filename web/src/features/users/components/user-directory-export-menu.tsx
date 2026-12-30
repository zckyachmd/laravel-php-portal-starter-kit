import {
  advertisedExportFormats,
  type ExportFormat,
} from '@/services/api/export-file'
import { useEffect, useId, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ExportMenu } from '@/components/shared/export-menu'
import { notifyPortal } from '@/components/shared/notify-portal'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { ApiHttpError } from '@/services/api/client'
import {
  DIRECTORY_EXPORT_MAX_ROWS,
  directoryExportInput,
  downloadUserDirectory,
  exportUserDirectory,
} from '../api/user-directory-export'
import type { UserQuery } from '../api/users-client'
export function UserDirectoryExportMenu({
  query,
  hiddenColumns,
  teamsEnabled,
  rowCount,
}: {
  query: UserQuery
  hiddenColumns: readonly string[]
  teamsEnabled: boolean
  rowCount: number | null
}) {
  const operationId = 'user-directory-export.' + useId()
  const formats = advertisedExportFormats(useSessionIdentity().export_formats)
  const { t, language } = useAuthLanguage(),
    [pending, setPending] = useState(false),
    running = useRef(false),
    generation = useRef(0)
  useEffect(
    () => () => {
      generation.current++
      if (running.current) toast.dismiss(operationId)
    },
    [operationId],
  )
  async function run(format: ExportFormat) {
    if (!formats.includes(format)) return
    if (
      running.current ||
      rowCount === null ||
      rowCount < 1 ||
      rowCount > DIRECTORY_EXPORT_MAX_ROWS
    )
      return
    const request = directoryExportInput(query, hiddenColumns, teamsEnabled),
      operation = generation.current
    running.current = true
    setPending(true)
    notifyPortal({
      title: t(
        `Preparing ${format.toUpperCase()}…`,
        `Menyiapkan ${format.toUpperCase()}…`,
      ),
      variant: 'loading',
      operationId,
    })
    try {
      const blob = await exportUserDirectory(request, format)
      if (generation.current !== operation) return
      downloadUserDirectory(blob)
      notifyPortal({
        title: t('Download started', 'Unduhan dimulai'),
        variant: 'success',
        operationId,
      })
    } catch (error) {
      if (generation.current !== operation) return
      const rejected = error instanceof ApiHttpError && error.status === 422
      notifyPortal({
        title: t('Export unavailable', 'Ekspor tidak tersedia'),
        description: rejected
          ? t(
              'Narrow your filters or update the selected columns.',
              'Persempit filter atau sesuaikan kolom yang dipilih.',
            )
          : t(
              'Refresh the directory and try again if you still have access.',
              'Muat ulang direktori dan coba lagi jika masih memiliki akses.',
            ),
        variant: 'error',
        operationId,
      })
    } finally {
      running.current = false
      if (generation.current === operation) setPending(false)
    }
  }
  return (
    <ExportMenu
      filterCount={
        Number(!!query.q.trim()) +
        Number(query.status !== 'all') +
        Number(!!query.role_id)
      }
      rowCount={rowCount}
      pending={pending}
      formats={formats}
      maxRows={DIRECTORY_EXPORT_MAX_ROWS}
      locale={language}
      onRequest={(format) => {
        void run(format)
      }}
    />
  )
}
