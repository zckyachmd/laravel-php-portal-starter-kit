import { useId, useState, type ComponentProps } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
  InputOTPSeparator,
} from '@/components/ui/input-otp'
import { cn } from '@/lib/utils'
import {
  normalizeFixedChallenge,
  parseCompleteTotpPaste,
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
  segmentedWidth?: 'compact' | 'full'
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
  segmentedWidth = 'compact',
  hideVisibleLabel = false,
  externalDescriptionId,
  onCompleteTotpPaste,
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
  segmentedWidth?: 'compact' | 'full'
  hideVisibleLabel?: boolean
  externalDescriptionId?: string
  onCompleteTotpPaste?: (code: string) => void
}) {
  const id = useId()
  const segmented =
    format &&
    Number.isInteger(format.length) &&
    format.length >= 3 &&
    format.length <= 8
  return (
    <div className="space-y-2 min-w-0">
      <Label htmlFor={id} className={hideVisibleLabel ? 'sr-only' : undefined}>
        {label}
      </Label>
      {description && (
        <p id={id + '-description'} className="text-sm text-muted-foreground">
          {description}
        </p>
      )}
      {segmented ? (
        <InputOTP
          id={id}
          maxLength={format.length}
          value={value}
          onChange={(next) => onChange(normalizeFixedChallenge(next, format))}
          pasteTransformer={(next) => normalizeFixedChallenge(next, format)}
          onPasteCapture={(event) => {
            if (
              disabled ||
              !onCompleteTotpPaste ||
              format.alphabet !== 'digits' ||
              format.length !== 6
            )
              return
            const code = parseCompleteTotpPaste(
              event.clipboardData.getData('text/plain'),
            )
            if (code === null) return
            // A complete copied code replaces the field, not the existing cursor
            // selection. Avoid input-otp's insertion handler for this one case.
            event.preventDefault()
            event.stopPropagation()
            onCompleteTotpPaste(code)
          }}
          inputMode={format.alphabet === 'digits' ? 'numeric' : 'text'}
          autoComplete="one-time-code"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={!!error}
          aria-describedby={
            [
              externalDescriptionId,
              description ? id + '-description' : '',
              error ? id + '-error' : '',
            ]
              .filter(Boolean)
              .join(' ') || undefined
          }
          disabled={disabled}
          containerClassName={cn(
            'w-full min-h-11 gap-2',
            segmentedWidth === 'compact' && 'max-w-[19rem]',
          )}
        >
          {(format.length === 6
            ? [
                [0, 1, 2],
                [3, 4, 5],
              ]
            : [Array.from({ length: format.length }, (_, index) => index)]
          ).map((indices, group) => (
            <OTPGroup
              key={group}
              indices={indices}
              separator={group > 0}
              error={!!error}
            />
          ))}
        </InputOTP>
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
          aria-describedby={
            [externalDescriptionId, description ? id + '-description' : '']
              .filter(Boolean)
              .join(' ') || undefined
          }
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

function OTPGroup({
  indices,
  separator,
  error,
}: {
  indices: number[]
  separator: boolean
  error: boolean
}) {
  return (
    <>
      {separator && (
        <InputOTPSeparator
          aria-hidden="true"
          className="shrink-0 text-muted-foreground [&_svg]:size-3"
        />
      )}
      <InputOTPGroup
        aria-hidden="true"
        className="grid flex-1 min-w-0 gap-1.5"
        style={{
          gridTemplateColumns: 'repeat(' + indices.length + ', minmax(0, 1fr))',
        }}
      >
        {indices.map((index) => (
          <InputOTPSlot
            key={index}
            index={index}
            aria-invalid={error}
            className="aspect-square h-auto sm:h-auto max-w-full rounded-md bg-card font-mono text-base sm:text-lg"
          />
        ))}
      </InputOTPGroup>
    </>
  )
}
