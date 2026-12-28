import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Clock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AuthLayout, AuthHeading } from './auth-layout'
import { useAuthLanguage } from './auth-language-context'
import { AuthError, WorkingButton } from './auth-action'
import { useAuthAction } from './auth-action-state'
import type { RecoveryReceipt } from './recovery-receipt'
import { useSessionRefresh } from '../api/use-auth-session'

export function RecoverySuccess({
  receipt,
  onFinish,
}: {
  receipt: RecoveryReceipt
  onFinish: () => void
}) {
  const { t } = useAuthLanguage()
  const refresh = useSessionRefresh()
  const action = useAuthAction()
  const duration = receipt.remaining <= 1 ? 10 : 5
  const [remainingMs, setRemainingMs] = useState(duration * 1000)
  const timeRef = useRef(duration * 1000)
  const [paused, setPaused] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const [hidden, setHidden] = useState(document.hidden)
  const attempted = useRef(false)
  const seconds = Math.ceil(remainingMs / 1000)
  useEffect(() => {
    const update = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', update)
    return () => document.removeEventListener('visibilitychange', update)
  }, [])
  useEffect(() => {
    if (paused || hidden || action.busy || timeRef.current <= 0) return
    let last = performance.now()
    const id = window.setInterval(() => {
      const now = performance.now()
      if (!document.hidden) {
        timeRef.current = Math.max(0, timeRef.current - (now - last))
        setRemainingMs(timeRef.current)
      }
      last = now
      if (timeRef.current === 0) window.clearInterval(id)
    }, 120)
    return () => window.clearInterval(id)
    // Countdown uses a monotonic ref; remainingMs only triggers the expiration effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused, hidden, action.busy])
  function finish() {
    attempted.current = true
    void action.run(async () => {
      await refresh()
      onFinish()
    })
  }
  useEffect(() => {
    if (remainingMs === 0 && !attempted.current && !paused && !hidden) finish()
    // The guarded one-shot effect must not restart for callback identity changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remainingMs, paused, hidden])
  return (
    <AuthLayout>
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-success">
          <CheckCircle2 aria-hidden="true" className="size-4" />
          {t('Identity verified', 'Identitas terverifikasi')}
        </div>
        <AuthHeading
          title={t('Recovery code accepted', 'Kode pemulihan diterima')}
          description={t(
            'You used a one-time recovery code. This code cannot be used again.',
            'Kode pemulihan sekali pakai sudah digunakan. Kode ini tidak dapat digunakan kembali.',
          )}
        />
      </div>
      <div className="space-y-3 rounded-lg border bg-muted/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium">
            {t('Recovery codes remaining', 'Sisa kode pemulihan')}
          </p>
          <strong className="text-2xl font-semibold tabular-nums">
            {receipt.remaining} {t('of', 'dari')} {receipt.total}
          </strong>
        </div>
        {receipt.total <= 20 ? (
          <div aria-hidden="true" className="flex gap-1">
            {Array.from({ length: receipt.total }, (_, index) => (
              <span
                key={index}
                className={
                  'h-1.5 min-w-0 flex-1 rounded-full ' +
                  (index < receipt.remaining
                    ? 'bg-sidebar-primary'
                    : 'bg-border')
                }
              />
            ))}
          </div>
        ) : (
          <div
            aria-hidden="true"
            className="h-2 overflow-hidden rounded-full bg-border"
          >
            <div
              className="h-full bg-sidebar-primary rounded-full"
              style={{ width: (receipt.remaining / receipt.total) * 100 + '%' }}
            />
          </div>
        )}
        <p
          className={
            'text-sm leading-relaxed ' +
            (receipt.remaining <= 1 ? 'text-warning' : 'text-muted-foreground')
          }
        >
          {receipt.remaining <= 1
            ? t(
                'Generate new recovery codes in Account Security once signed in.',
                'Buat kode pemulihan baru pada Keamanan Akun setelah masuk.',
              )
            : t(
                'Keep your remaining codes somewhere secure.',
                'Simpan kode yang tersisa di tempat aman.',
              )}
        </p>
      </div>
      <div className="border-t pt-4 space-y-2">
        <h2 className="text-sm font-semibold">
          {t('What happens next', 'Langkah selanjutnya')}
        </h2>
        <p className="text-sm text-muted-foreground">
          {t(
            'You will continue to the next available step for your account.',
            'Anda akan melanjutkan ke langkah yang tersedia untuk akun Anda.',
          )}
        </p>
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex gap-2 items-center text-sm font-medium text-muted-foreground">
            <Clock aria-hidden="true" className="size-4" />
            {paused
              ? t('Countdown paused', 'Hitung mundur dijeda')
              : t('Continuing in', 'Melanjutkan dalam') + ' ' + seconds + 's'}
          </span>
          {remainingMs > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="min-h-11"
              onClick={() => setPaused((value) => !value)}
              disabled={action.busy}
            >
              {paused ? t('Resume', 'Lanjutkan') : t('Pause', 'Jeda')}
            </Button>
          )}
        </div>
        <div
          aria-hidden="true"
          className="h-1 overflow-hidden rounded-full bg-muted"
        >
          <div
            className="h-full rounded-full bg-sidebar-primary"
            style={{ width: (remainingMs / (duration * 1000)) * 100 + '%' }}
          />
        </div>
        <AuthError error={action.error} />
        <WorkingButton
          className="w-full min-h-11"
          busy={action.busy}
          onClick={finish}
        >
          {t('Continue now', 'Lanjutkan sekarang')}
        </WorkingButton>
      </div>
    </AuthLayout>
  )
}
