import {
  advertisedExportFormats,
  type ExportFormat,
} from '@/services/api/export-file'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ExportMenu } from '@/components/shared/export-menu'
import { notifyPortal } from '@/components/shared/notify-portal'
import { useAuthLanguage, useSessionIdentity } from '@/features/auth'
import { ApiHttpError } from '@/services/api/client'
import {
  INVITATION_EXPORT_MAX_ROWS,
  invitationExportInput,
  exportUserInvitations,
  downloadInvitations,
} from '../api/invitation-export'
import type { InvitationQuery } from '../api/invitations-client'

export function InvitationExportMenu({
  teamId,
  query,
  hiddenColumns,
  rowCount,
  authorized,
}: {
  teamId: string | null
  query: InvitationQuery
  hiddenColumns: readonly string[]
  rowCount: number | null
  authorized: boolean
}) {
  const operationId = 'user-invitation-export.' + useId()
  const formats = advertisedExportFormats(useSessionIdentity().export_formats)
  const { t, language } = useAuthLanguage()
  const [pending, setPending] = useState(false)
  const running = useRef(false)
  const alive = useRef(false)
  const generation = useRef(0)
  const allowed = useRef(authorized)
  useLayoutEffect(() => {
    allowed.current = authorized
    if (!authorized) {
      generation.current++
      if (running.current) toast.dismiss(operationId)
    }
  }, [authorized, operationId])
  useEffect(() => {
    alive.current = true
    const invalidate = () => {
      generation.current++
      if (running.current) toast.dismiss(operationId)
    }
    return () => {
      alive.current = false
      invalidate()
    }
  }, [operationId])
  async function run(format: ExportFormat) {
    if (!formats.includes(format)) return
    if (
      running.current ||
      !authorized ||
      rowCount === null ||
      rowCount < 1 ||
      rowCount > INVITATION_EXPORT_MAX_ROWS
    )
      return
    const operation = generation.current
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
      const csv = await exportUserInvitations(
        invitationExportInput(teamId, query, hiddenColumns),
        format,
      )
      if (generation.current !== operation || !allowed.current) return
      downloadInvitations(csv)
      notifyPortal({
        title: t('Download started', 'Unduhan dimulai'),
        variant: 'success',
        operationId,
      })
    } catch (error) {
      if (generation.current !== operation || !allowed.current) return
      notifyPortal({
        title: t('Export unavailable', 'Ekspor tidak tersedia'),
        description:
          error instanceof ApiHttpError && error.status === 422
            ? t(
                'Narrow your filters or update the selected columns.',
                'Persempit filter atau sesuaikan kolom yang dipilih.',
              )
            : t(
                'Refresh invitations and try again if you still have access.',
                'Muat ulang undangan dan coba lagi jika masih memiliki akses.',
              ),
        variant: 'error',
        operationId,
      })
    } finally {
      running.current = false
      if (alive.current) setPending(false)
    }
  }
  return (
    <ExportMenu
      filterCount={
        Number(!!query.search?.trim()) +
        Number(query.state !== 'all') +
        Number(teamId !== null)
      }
      rowCount={authorized ? rowCount : null}
      pending={pending && authorized}
      formats={formats}
      maxRows={INVITATION_EXPORT_MAX_ROWS}
      locale={language}
      onRequest={(format) => {
        void run(format)
      }}
    />
  )
}
