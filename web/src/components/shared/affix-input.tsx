import { useId, type ComponentProps, type ReactNode } from 'react'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '@/components/ui/input-group'
import { cn } from '@/lib/utils'

type AffixInputProps = ComponentProps<typeof InputGroupInput> & {
  leading?: ReactNode
  trailing?: ReactNode
  groupClassName?: string
}

/** A single native input with non-interactive contextual text or icons. */
export function AffixInput({
  leading,
  trailing,
  groupClassName,
  className,
  'aria-describedby': description,
  ...props
}: AffixInputProps) {
  const id = useId()
  const describedBy = [
    description,
    leading != null && id + '-leading',
    trailing != null && id + '-trailing',
  ]
    .filter(Boolean)
    .join(' ')
  const addon = 'h-full shrink-0 bg-muted/30 px-2.5 text-muted-foreground'
  return (
    <InputGroup className={cn('bg-card dark:bg-card', groupClassName)}>
      {leading != null && (
        <InputGroupAddon
          align="inline-start"
          className={cn(
            addon,
            'rounded-s-[calc(var(--radius)-1px)] border-e border-input/70',
          )}
        >
          <InputGroupText
            id={id + '-leading'}
            className="text-xs whitespace-nowrap"
          >
            {leading}
          </InputGroupText>
        </InputGroupAddon>
      )}
      <InputGroupInput
        {...props}
        aria-describedby={describedBy || undefined}
        className={cn('min-w-0 disabled:opacity-100', className)}
      />
      {trailing != null && (
        <InputGroupAddon
          align="inline-end"
          className={cn(
            addon,
            'rounded-e-[calc(var(--radius)-1px)] border-s border-input/70',
          )}
        >
          <InputGroupText
            id={id + '-trailing'}
            className="text-xs whitespace-nowrap"
          >
            {trailing}
          </InputGroupText>
        </InputGroupAddon>
      )}
    </InputGroup>
  )
}
