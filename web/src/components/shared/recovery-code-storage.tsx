import { useId, useState } from 'react'
import { Check, Copy, Download, ShieldCheck, LockKeyhole } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { notifyPortal } from '@/components/shared/notify-portal'
import { downloadRecoveryCodes } from './recovery-code-storage-state'

export function RecoveryCodeStorage({
  codes,
  exported,
  saved = false,
  onExported,
  onSavedChange,
  t,
  disabled = false,
  wide = true,
  requireAcknowledgment = true,
  presentation = 'standard',
}: {
  codes: readonly string[]
  exported: boolean
  onExported: () => void
  t: (en: string, id: string) => string
  disabled?: boolean
  wide?: boolean
} & (
  | {
      presentation: 'enrollment' | 'rotation'
      saved?: never
      onSavedChange?: never
      requireAcknowledgment?: never
    }
  | {
      presentation?: 'standard'
      saved: boolean
      onSavedChange: (value: boolean) => void
      requireAcknowledgment?: boolean
    }
)) {
  const simple = presentation !== 'standard'
  const id = useId()
  const [copied, setCopied] = useState(false)
  const [downloaded, setDownloaded] = useState(false)
  const [copying, setCopying] = useState(false)
  async function copy() {
    if (copying || !codes.length) return
    setCopying(true)
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(codes.join('\n'))
      setCopied(true)
      onExported()
      notifyPortal({
        operationId: 'auth.recovery-storage.copy',
        title: t('Recovery codes copied', 'Kode pemulihan disalin'),
        variant: 'success',
        dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
      })
    } catch {
      notifyPortal({
        operationId: 'auth.recovery-storage.copy',
        title: t(
          'Could not copy recovery codes',
          'Kode pemulihan gagal disalin',
        ),
        variant: 'error',
        dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
      })
    } finally {
      setCopying(false)
    }
  }
  function download() {
    try {
      downloadRecoveryCodes(codes)
      setDownloaded(true)
      onExported()
      notifyPortal({
        operationId: 'auth.recovery-storage.download',
        title: t('Download requested', 'Unduhan diminta'),
        description: t(
          'Check that the file is saved securely.',
          'Pastikan file tersimpan dengan aman.',
        ),
        variant: 'success',
        dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
      })
    } catch {
      notifyPortal({
        operationId: 'auth.recovery-storage.download',
        title: t(
          'Could not download recovery codes',
          'Kode pemulihan gagal diunduh',
        ),
        variant: 'error',
        dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
      })
    }
  }
  return (
    <div className="@container/recovery min-w-0">
      <div
        className={
          'grid min-w-0 gap-5 items-stretch ' +
          (wide && !simple
            ? '@min-[680px]/recovery:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] @min-[680px]/recovery:gap-6'
            : '')
        }
      >
        <section className="@container/codes min-w-0 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <h3 className="font-semibold text-sm">
              {t('Your recovery codes', 'Kode pemulihan Anda')}
            </h3>
            <Badge variant="secondary" className="tabular-nums">
              {codes.length} {t('codes', 'kode')}
            </Badge>
          </div>
          <ul
            aria-label={t('Recovery codes', 'Kode pemulihan')}
            className={
              simple
                ? 'min-w-0 grid grid-cols-2 @min-[560px]/codes:grid-cols-4 gap-2'
                : 'min-w-0 grid grid-cols-1 @min-[320px]/codes:grid-cols-2 gap-2 rounded-lg border bg-muted/30 p-3'
            }
          >
            {codes.map((code, index) => (
              <li
                key={index}
                className={
                  'min-w-0 grid place-items-center rounded-md bg-card px-2 py-2.5 text-sm leading-5 font-mono text-center [overflow-wrap:anywhere] select-all ' +
                  (simple ? 'border shadow-xs' : '')
                }
              >
                <code className="min-w-0">{code}</code>
              </li>
            ))}
          </ul>
          {simple && (
            <p className="text-sm text-muted-foreground leading-relaxed">
              {presentation === 'rotation'
                ? t(
                    'Store these one-time codes privately. Your previous codes remain active until you select Finish.',
                    'Simpan kode sekali pakai ini secara pribadi. Kode sebelumnya tetap aktif hingga Anda memilih Selesai.',
                  )
                : t(
                    'Keep your copy somewhere private, separate from your authenticator. Copy or download before activating.',
                    'Simpan salinan secara pribadi, terpisah dari autentikator. Salin atau unduh sebelum mengaktifkan.',
                  )}
            </p>
          )}
          <div
            className={
              simple
                ? 'flex min-w-0 flex-wrap gap-2'
                : 'mt-auto flex min-w-0 flex-wrap gap-2'
            }
          >
            <Button
              type="button"
              variant="outline"
              className="min-h-11 h-auto min-w-max flex-[1_0_auto] gap-2 px-3 py-2 whitespace-nowrap [&>svg]:size-4 [&>svg]:shrink-0 max-[359px]:w-full"
              disabled={disabled || copying || !codes.length}
              onClick={() => void copy()}
            >
              {copied ? (
                <Check aria-hidden="true" />
              ) : (
                <Copy aria-hidden="true" />
              )}
              {copied && !simple
                ? t('Copied', 'Disalin')
                : t('Copy codes', 'Salin kode')}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 h-auto min-w-max flex-[1_0_auto] gap-2 px-3 py-2 whitespace-nowrap [&>svg]:size-4 [&>svg]:shrink-0 max-[359px]:w-full"
              disabled={disabled || !codes.length}
              aria-label={
                simple
                  ? t('Download recovery codes', 'Unduh kode pemulihan')
                  : undefined
              }
              onClick={download}
            >
              <Download aria-hidden="true" />
              {simple
                ? t('Download', 'Unduh')
                : downloaded
                  ? t('Download again', 'Unduh lagi')
                  : t('Download codes', 'Unduh kode')}
            </Button>
          </div>
        </section>
        {!simple && (
          <aside
            className={
              'min-w-0 flex flex-col gap-4 border-t pt-5 ' +
              (wide
                ? '@min-[680px]/recovery:border-t-0 @min-[680px]/recovery:pt-0 @min-[680px]/recovery:border-l @min-[680px]/recovery:pl-6'
                : '')
            }
          >
            <h3 className="font-semibold text-sm">
              {t('Keep your codes safe', 'Amankan kode Anda')}
            </h3>
            <ul className="min-w-0 space-y-3">
              <li className="flex items-start gap-3">
                <LockKeyhole
                  className="size-5 shrink-0 text-muted-foreground mt-0.5"
                  aria-hidden="true"
                />
                <div className="min-w-0 space-y-1">
                  <p className="font-medium text-sm">
                    {t('Store them privately', 'Simpan secara pribadi')}
                  </p>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    {t(
                      'Use a trusted password manager or private offline location. Never share your codes.',
                      'Gunakan pengelola kata sandi terpercaya atau penyimpanan luring pribadi. Jangan bagikan kode Anda.',
                    )}
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <ShieldCheck
                  className="size-5 shrink-0 text-muted-foreground mt-0.5"
                  aria-hidden="true"
                />
                <div className="min-w-0 space-y-1">
                  <p className="font-medium text-sm">
                    {t('One-time use', 'Sekali pakai')}
                  </p>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    {requireAcknowledgment
                      ? t(
                          'Each code can be used once. A new set invalidates your previous codes.',
                          'Setiap kode berlaku sekali. Set kode baru membatalkan kode sebelumnya.',
                        )
                      : t(
                          'Your previous codes remain active until you finish.',
                          'Kode sebelumnya tetap aktif hingga Anda menyelesaikan proses.',
                        )}
                  </p>
                </div>
              </li>
            </ul>
            <div className="mt-auto border-t pt-3 space-y-1">
              <p
                id={id + '-status'}
                role="status"
                className="text-xs text-muted-foreground"
              >
                {exported
                  ? requireAcknowledgment
                    ? t(
                        'Confirm once your codes are stored securely.',
                        'Konfirmasi setelah kode tersimpan dengan aman.',
                      )
                    : t(
                        'Store the exported codes privately before selecting Finish.',
                        'Simpan kode yang diekspor secara pribadi sebelum memilih Selesai.',
                      )
                  : t(
                      'Copy or download your codes first.',
                      'Salin atau unduh kode terlebih dahulu.',
                    )}
              </p>
              {requireAcknowledgment && (
                <div className="flex items-center min-w-0 gap-3">
                  <Checkbox
                    id={id}
                    aria-describedby={id + '-status'}
                    checked={saved}
                    disabled={disabled || !exported}
                    onCheckedChange={(value) => onSavedChange?.(value === true)}
                  />
                  <Label
                    htmlFor={id}
                    className="min-h-11 flex-1 min-w-0 py-2 leading-relaxed"
                  >
                    {t(
                      'I have saved my recovery codes securely.',
                      'Saya telah menyimpan kode pemulihan dengan aman.',
                    )}
                  </Label>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  )
}
