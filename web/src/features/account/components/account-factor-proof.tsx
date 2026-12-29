import { KeyRound, LockKeyhole } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PasswordField, useAuthLanguage } from '@/features/auth'

import type { AccountProofMethod } from './account-factor-proof-state'

export function AccountFactorProof({
  passwordAvailable,
  passkeyAvailable,
  method,
  onMethodChange,
  password,
  onPasswordChange,
  passwordId,
  passwordError,
  busy,
}: {
  passwordAvailable: boolean
  passkeyAvailable: boolean
  method: AccountProofMethod | null
  onMethodChange: (method: AccountProofMethod) => void
  password: string
  onPasswordChange: (value: string) => void
  passwordId: string
  passwordError?: string
  busy: boolean
}) {
  const { t } = useAuthLanguage()
  if (!method)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {t(
          'No supported confirmation method is available on this device.',
          'Tidak ada metode konfirmasi yang didukung pada perangkat ini.',
        )}
      </p>
    )
  return (
    <div className="space-y-3">
      {passwordAvailable && passkeyAvailable && (
        <div className="space-y-2">
          <p className="text-sm font-medium">
            {t('Confirmation method', 'Metode konfirmasi')}
          </p>
          <div
            role="group"
            aria-label={t('Confirmation method', 'Metode konfirmasi')}
            className="grid grid-cols-2 gap-2"
          >
            {(['password', 'passkey'] as const).map((choice) => (
              <Button
                key={choice}
                type="button"
                variant="outline"
                aria-pressed={method === choice}
                disabled={busy}
                className="min-h-11 h-auto min-w-0 flex-wrap whitespace-normal px-2 aria-pressed:border-sidebar-primary aria-pressed:bg-sidebar-accent"
                onClick={() => onMethodChange(choice)}
              >
                {choice === 'password' ? (
                  <LockKeyhole aria-hidden="true" className="size-4 shrink-0" />
                ) : (
                  <KeyRound aria-hidden="true" className="size-4 shrink-0" />
                )}
                {choice === 'password'
                  ? t('Password', 'Kata sandi')
                  : t('Passkey', 'Passkey')}
              </Button>
            ))}
          </div>
        </div>
      )}
      {method === 'password' && passwordAvailable && (
        <PasswordField
          id={passwordId}
          label={t('Current password', 'Kata sandi saat ini')}
          value={password}
          onChange={onPasswordChange}
          error={passwordError}
          disabled={busy}
        />
      )}
      {method === 'passkey' && passkeyAvailable && (
        <p className="text-sm text-muted-foreground leading-relaxed">
          {t(
            'Follow your device security prompt to confirm this action.',
            'Ikuti petunjuk keamanan perangkat untuk mengonfirmasi tindakan ini.',
          )}
        </p>
      )}
    </div>
  )
}
