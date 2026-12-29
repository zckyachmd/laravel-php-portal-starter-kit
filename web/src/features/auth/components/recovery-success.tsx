import { useCallback, useEffect, useRef, useState } from 'react'
import { CheckCircle2, Clock, KeyRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AuthLayout, AuthHeading } from './auth-layout'
import { useAuthLanguage } from './auth-language-context'
import { AuthError, WorkingButton } from './auth-action'
import { useAuthAction } from './auth-action-state'
import {
  recoveryReceiptDelayMs,
  canContinueToRecoverySecurity,
  type RecoveryReceipt,
} from './recovery-receipt'
import type { Session } from '../api/session-state'
import { useSessionRefresh } from '../api/use-auth-session'
import { sessionContext } from './auth-session-context'
import { RecoveryCodesReveal } from '@/features/account/components/recovery-codes-reveal'

export function RecoverySuccess({
  receipt,
  currentSession,
  sessionChecking,
  onFinish,
}: {
  receipt: RecoveryReceipt
  currentSession: Session
  sessionChecking: boolean
  onFinish: (viewRecovery: boolean, session: Session) => Promise<void> | void
}) {
  const { t } = useAuthLanguage()
  const refresh = useSessionRefresh()
  const action = useAuthAction()
  const durationMs = recoveryReceiptDelayMs(receipt.remaining)
  const [remainingMs, setRemainingMs] = useState(durationMs)
  const timeRef = useRef(durationMs)
  const [paused, setPaused] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const [hidden, setHidden] = useState(document.hidden)
  const attempted = useRef(false)
  const receiptViewButton = useRef<HTMLButtonElement>(null)
  const [viewerRequested, setViewerRequested] = useState(false)
  const viewerEligible =
    !sessionChecking && canContinueToRecoverySecurity(receipt, currentSession)
  const closeReceiptViewer = useCallback(() => {
    setViewerRequested(false)
    attempted.current = false
    queueMicrotask(() => receiptViewButton.current?.focus())
  }, [])
  useEffect(() => {
    if (viewerRequested && !viewerEligible) queueMicrotask(closeReceiptViewer)
  }, [viewerRequested, viewerEligible, closeReceiptViewer])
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
  function finish(viewRecovery = false) {
    attempted.current = true
    if (viewRecovery) setPaused(true)
    void action.run(async () => {
      const session = await refresh()
      if (viewRecovery && receipt.remaining > 0) {
        if (canContinueToRecoverySecurity(receipt, session)) {
          setViewerRequested(true)
          return
        }
        // Required sign-in gates still take precedence over revealing any codes.
        await onFinish(false, session)
        return
      }
      await onFinish(viewRecovery, session)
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
        <WorkingButton
          variant="outline"
          className="w-full min-h-11 h-auto whitespace-normal py-2"
          busy={action.busy}
          ref={receiptViewButton}
          onClick={() => finish(true)}
        >
          <KeyRound aria-hidden="true" className="size-4 shrink-0" />
          {receipt.remaining
            ? t('View remaining codes', 'Lihat kode tersisa')
            : t('Manage recovery codes', 'Kelola kode pemulihan')}
        </WorkingButton>
      </div>
      <div className="border-t pt-4 space-y-2">
        <h2 className="text-sm font-semibold">
          {t('What happens next', 'Langkah selanjutnya')}
        </h2>
        <p className="text-sm text-muted-foreground">
          {t(
            'Complete any required sign-in steps first. Viewing remaining codes here requires a separate password confirmation.',
            'Selesaikan langkah masuk yang diwajibkan terlebih dahulu. Untuk melihat kode tersisa di sini, konfirmasikan kata sandi secara terpisah.',
          )}
        </p>
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex gap-2 items-center text-sm font-medium text-muted-foreground">
            <Clock aria-hidden="true" className="size-4" />
            {paused
              ? t('Countdown paused', 'Hitung mundur dijeda') +
                ' · ' +
                seconds +
                's'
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
            style={{ width: (remainingMs / durationMs) * 100 + '%' }}
          />
        </div>
        <AuthError error={action.error} />
        <WorkingButton
          className="w-full min-h-11"
          busy={action.busy}
          onClick={() => finish()}
        >
          {t('Continue now', 'Lanjutkan sekarang')}
        </WorkingButton>
      </div>
      {viewerRequested && viewerEligible && (
        <sessionContext.Provider value={currentSession}>
          <RecoveryCodesReveal
            available
            remaining={receipt.remaining}
            total={receipt.total}
            onReceiptClose={closeReceiptViewer}
          />
        </sessionContext.Provider>
      )}
    </AuthLayout>
  )
}
