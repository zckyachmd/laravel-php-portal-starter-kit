import type { ReactNode } from 'react'
import { AlertCircle } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { useAuthLanguage } from './auth-language-context'
import { actionError } from './auth-action-state'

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
