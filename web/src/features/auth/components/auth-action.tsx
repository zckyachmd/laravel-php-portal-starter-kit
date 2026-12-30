import { useEffect, useRef, type ReactNode } from 'react'
import { AlertCircle } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { useAuthLanguage } from './auth-language-context'
import { actionError } from './auth-action-state'
import { ApiHttpError } from '@/services/api/client'
import { notifyPortal } from '@/components/shared/notify-portal'

export function AuthError({
  error,
  invalid,
}: {
  error: unknown
  invalid?: string
}) {
  const { t } = useAuthLanguage()
  if (!error) return null
  return (
    <Alert variant="destructive">
      <AlertCircle aria-hidden="true" />
      <AlertDescription>{actionError(error, t, invalid)}</AlertDescription>
    </Alert>
  )
}
export function WorkingButton({
  busy,
  busyLabel,
  children,
  ...props
}: React.ComponentProps<typeof Button> & {
  busy: boolean
  busyLabel?: string
  children: ReactNode
}) {
  const { t } = useAuthLanguage()
  return (
    <Button {...props} disabled={busy || props.disabled} aria-busy={busy}>
      {/* Both labels occupy the same grid cell, so adjacent actions cannot jump
          when the submit label is replaced by the pending label. */}
      <span className="inline-grid min-w-0 gap-[inherit]">
        <span
          className={
            'col-start-1 row-start-1 inline-flex min-w-0 items-center justify-center gap-[inherit]' +
            (busy ? ' invisible' : '')
          }
          aria-hidden={busy}
        >
          {children}
        </span>
        <span
          className={
            'col-start-1 row-start-1 self-center' + (!busy ? ' invisible' : '')
          }
          aria-hidden={!busy}
        >
          {busyLabel ?? t('Please wait…', 'Mohon tunggu…')}
        </span>
      </span>
    </Button>
  )
}

/** Field validation stays by the input; retryable operation failures use Sonner. Persistent restrictions stay in context. */
export function AuthOperationFeedback({
  error,
  operationId,
  fieldHandled = false,
  invalid,
}: {
  error: unknown
  operationId: string
  fieldHandled?: boolean
  invalid?: string
}) {
  const { t } = useAuthLanguage()
  const previous = useRef<unknown>(null)
  const persistent =
    error instanceof ApiHttpError && [401, 403, 423].includes(error.status)
  const message = actionError(error, t, invalid)
  const shouldToast = Boolean(error) && !fieldHandled && !persistent
  useEffect(() => {
    if (!error) {
      previous.current = null
      return
    }
    if (shouldToast && previous.current !== error) {
      previous.current = error
      notifyPortal({
        operationId,
        title: message,
        variant: 'error',
        dismissLabel: t('Dismiss notification', 'Tutup notifikasi'),
      })
    }
  }, [error, shouldToast, operationId, message, t])
  return persistent ? <AuthError error={error} invalid={invalid} /> : null
}
