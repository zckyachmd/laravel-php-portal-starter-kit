import type { ReactNode } from 'react'
import { Label } from '@/components/ui/label'
import { SecretInput } from '@/components/shared/challenge-input'
import { useAuthLanguage } from './auth-language-context'
export function PasswordField({
  value,
  onChange,
  disabled,
  id = 'password',
  label,
  autoComplete = 'current-password',
  minLength,
  description,
  error,
  labelAction,
}: {
  value: string
  onChange: (value: string) => void
  disabled: boolean
  id?: string
  label: string
  autoComplete?: 'current-password' | 'new-password'
  minLength?: number
  description?: string
  error?: string
  labelAction?: ReactNode
}) {
  const { t } = useAuthLanguage()
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        {labelAction}
      </div>
      <SecretInput
        id={id}
        value={value}
        required
        autoComplete={autoComplete}
        minLength={minLength}
        aria-invalid={!!error}
        aria-describedby={
          [description ? id + '-description' : '', error ? id + '-error' : '']
            .filter(Boolean)
            .join(' ') || undefined
        }
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        showLabel={t('Show password', 'Tampilkan kata sandi')}
        hideLabel={t('Hide password', 'Sembunyikan kata sandi')}
        placeholder={t('Enter your password', 'Masukkan kata sandi')}
      />
      {error && (
        <p id={id + '-error'} className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      {description && (
        <p id={id + '-description'} className="text-sm text-muted-foreground">
          {description}
        </p>
      )}
    </div>
  )
}
