import { useEffect, useRef, useState } from 'react'
import { ExportMenu } from '@/components/shared/export-menu'
import { notifyPortal } from '@/components/shared/notify-portal'
import { useAuthLanguage } from '@/features/auth'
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
  const { t, language } = useAuthLanguage()
  const [pending, setPending] = useState(false)
  const running = useRef(false)
  const alive = useRef(false)
  const generation = useRef(0)
  const allowed = useRef(authorized)
  allowed.current = authorized
  useEffect(() => {
    if (!authorized) generation.current++
  }, [authorized])
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      generation.current++
    }
  }, [])
  async function run() {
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
      title: t('Preparing CSV…', 'Menyiapkan CSV…'),
      variant: 'loading',
      operationId: 'user-invitation-export',
    })
    try {
      const csv = await exportUserInvitations(
        invitationExportInput(teamId, query, hiddenColumns),
      )
      if (generation.current !== operation || !allowed.current) return
      downloadInvitations(csv)
      notifyPortal({
        title: t('Download started', 'Unduhan dimulai'),
        variant: 'success',
        operationId: 'user-invitation-export',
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
        operationId: 'user-invitation-export',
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
      formats={['csv']}
      maxRows={INVITATION_EXPORT_MAX_ROWS}
      locale={language}
      onRequest={(format) => {
        if (format === 'csv') void run()
      }}
    />
  )
}
