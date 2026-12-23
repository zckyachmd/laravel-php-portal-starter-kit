import { useId, useState, type ComponentProps } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import {
  normalizeFixedChallenge,
  type FixedChallenge,
} from './challenge-format'

export function SecretInput({
  className,
  showLabel = 'Show value',
  hideLabel = 'Hide value',
  ...props
}: Omit<ComponentProps<typeof Input>, 'type'> & {
  showLabel?: string
  hideLabel?: string
}) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="relative min-w-0 w-full">
      <Input
        {...props}
        className={cn('pr-12', className)}
        type={visible ? 'text' : 'password'}
      />
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="portal-input-affordance absolute right-0 top-0"
        aria-label={visible ? hideLabel : showLabel}
        aria-pressed={visible}
        disabled={props.disabled}
        onClick={() => setVisible((value) => !value)}
      >
        {visible ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
      </Button>
    </div>
  )
}
export function ChallengeInput({
  label,
  description,
  format,
  value,
  onChange,
  error,
  disabled,
  showLabel,
  hideLabel,
}: {
  label: string
  description?: string
  format?: FixedChallenge
  value: string
  onChange: (value: string) => void
  error?: string
  disabled?: boolean
  showLabel?: string
  hideLabel?: string
}) {
  const id = useId()
  const [focused, setFocused] = useState(false)
  const segmented =
    format &&
    Number.isInteger(format.length) &&
    format.length >= 3 &&
    format.length <= 8
  return (
    <div className="space-y-2 min-w-0">
      <Label htmlFor={id}>{label}</Label>
      {description && (
        <p id={id + '-description'} className="text-sm text-muted-foreground">
          {description}
        </p>
      )}
      {segmented ? (
        <div
          className="relative w-full"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        >
          <div
            className="grid gap-1 sm:gap-2"
            aria-hidden="true"
            style={{
              gridTemplateColumns:
                'repeat(' + format.length + ', minmax(0, 1fr))',
            }}
          >
            {Array.from({ length: format.length }, (_, index) => (
              <div
                key={index}
                className={cn(
                  'flex h-12 sm:h-14 min-w-0 items-center justify-center rounded-lg border bg-card font-mono text-lg font-semibold',
                  error ? 'border-destructive' : 'border-input',
                  focused &&
                    index === Math.min(value.length, format.length - 1) &&
                    'ring-2 ring-ring',
                )}
              >
                {value[index] ?? ''}
              </div>
            ))}
          </div>
          <input
            id={id}
            className="absolute inset-0 w-full cursor-text opacity-0"
            value={value}
            onChange={(event) =>
              onChange(normalizeFixedChallenge(event.target.value, format))
            }
            inputMode={format.alphabet === 'digits' ? 'numeric' : 'text'}
            autoComplete="one-time-code"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-invalid={!!error}
            aria-describedby={description ? id + '-description' : undefined}
            aria-errormessage={error ? id + '-error' : undefined}
            disabled={disabled}
          />
        </div>
      ) : (
        <SecretInput
          showLabel={showLabel}
          hideLabel={hideLabel}
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="off"
          aria-invalid={!!error}
          aria-describedby={description ? id + '-description' : undefined}
          aria-errormessage={error ? id + '-error' : undefined}
          disabled={disabled}
        />
      )}
      {error && (
        <p id={id + '-error'} className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
