import { useCallback, useEffect, useRef, useState } from 'react'
import { Copy, Eye } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useAuthLanguage } from '@/features/auth'
import { useAccessDate } from './access-date'
import type { InvitationRecord } from '../api/invitations-client'

const displayLifetime = 60_000

/** The secret is a one-time mutation receipt; it must not enter reusable state or query caches. */
export function InvitationReceiptDialog({
  invitation,
  consumeCode,
  onClose,
}: {
  invitation: InvitationRecord
  consumeCode: () => string | null
  onClose: () => void
}) {
  const { t } = useAuthLanguage()
  const format = useAccessDate()
  const [visibleCode, setVisibleCode] = useState<string | null>(null)
  const [copyStatus, setCopyStatus] = useState<
    'idle' | 'busy' | 'copied' | 'failed'
  >('idle')
  const generation = useRef(0)
  const copying = useRef(false)
  const manual = invitation.delivery_method === 'manual_code'
  const close = useCallback(() => {
    generation.current++
    setVisibleCode(null)
    onClose()
  }, [onClose])
  useEffect(() => {
    if (!manual) return
    const hidden = () => {
      if (document.hidden) close()
    }
    const timeout = window.setTimeout(close, displayLifetime)
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('pagehide', close)
    return () => {
      window.clearTimeout(timeout)
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('pagehide', close)
    }
  }, [manual, close])
  async function copy() {
    if (!visibleCode || copying.current || copyStatus === 'copied') return
    const current = generation.current
    copying.current = true
    setCopyStatus('busy')
    try {
      await navigator.clipboard.writeText(visibleCode)
      if (generation.current === current) setCopyStatus('copied')
    } catch {
      if (generation.current === current) setCopyStatus('failed')
    } finally {
      copying.current = false
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value) close()
      }}
    >
      <DialogContent size="standard" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>
            {manual
              ? t('One-time invitation code', 'Kode undangan sekali pakai')
              : t('Invitation created', 'Undangan dibuat')}
          </DialogTitle>
          <DialogDescription>
            {manual
              ? t(
                  'Show and share the code privately with the intended recipient. It cannot be retrieved after closing.',
                  'Tampilkan dan bagikan kode secara privat kepada penerima yang dituju. Kode tidak dapat diambil kembali setelah ditutup.',
                )
              : invitation.delivery_state === 'sent'
                ? t(
                    'The server reports the invitation email was sent.',
                    'Server melaporkan email undangan telah dikirim.',
                  )
                : invitation.delivery_state === 'failed'
                  ? t(
                      'The server reports email delivery failed. Review the invitation before retrying.',
                      'Server melaporkan pengiriman email gagal. Tinjau undangan sebelum mencoba lagi.',
                    )
                  : t(
                      'The email is queued. Delivery has not yet been confirmed.',
                      'Email masuk antrean. Pengiriman belum dikonfirmasi.',
                    )}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1 rounded-lg border bg-muted/30 p-3 text-sm">
          <p className="font-medium break-words">
            {invitation.recipient_name ?? t('New account', 'Akun baru')}
          </p>
          <p className="break-all text-muted-foreground">
            {invitation.recipient_email}
          </p>
          <p className="break-words">
            {invitation.role_name}
            {invitation.team_name ? ' · ' + invitation.team_name : ''}
          </p>
          <p className="text-muted-foreground">
            {t('Expires', 'Kedaluwarsa')}: {format(invitation.expires_at)}
          </p>
        </div>
        {manual && (
          <div className="space-y-3">
            {!visibleCode ? (
              <Button
                type="button"
                variant="outline"
                className="w-full min-h-11"
                onClick={() => {
                  const code = consumeCode()
                  if (code) setVisibleCode(code)
                  else close()
                }}
              >
                <Eye aria-hidden />
                {t('Show code', 'Tampilkan kode')}
              </Button>
            ) : (
              <>
                <div
                  className="rounded-lg border bg-card p-3 font-mono text-sm break-all select-all"
                  aria-label={t('Invitation code', 'Kode undangan')}
                >
                  {visibleCode}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full min-h-11"
                  onClick={() => void copy()}
                  disabled={copyStatus === 'busy' || copyStatus === 'copied'}
                >
                  <Copy aria-hidden />
                  {copyStatus === 'copied'
                    ? t('Copied', 'Disalin')
                    : t('Copy code', 'Salin kode')}
                </Button>
                {copyStatus === 'failed' && (
                  <p role="status" className="text-sm text-muted-foreground">
                    {t(
                      'Could not copy. Select the visible code and copy it manually before closing.',
                      'Tidak dapat menyalin. Pilih kode yang terlihat dan salin manual sebelum menutup.',
                    )}
                  </p>
                )}
              </>
            )}
            <p className="text-xs text-muted-foreground">
              {t(
                'The code closes after one minute or when you leave this page.',
                'Kode ditutup setelah satu menit atau ketika Anda meninggalkan halaman ini.',
              )}
            </p>
          </div>
        )}
        <DialogFooter>
          <Button type="button" className="min-h-11" onClick={close}>
            {t('Done', 'Selesai')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
