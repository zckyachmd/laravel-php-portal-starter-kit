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
  children,
  ...props
}: React.ComponentProps<typeof Button> & {
  busy: boolean
  children: ReactNode
}) {
  const { t } = useAuthLanguage()
  return (
    <Button {...props} disabled={busy || props.disabled} aria-busy={busy}>
      {busy ? t('Please wait…', 'Mohon tunggu…') : children}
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
