import { ChevronDown, Globe } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export type PortalLocale = 'en' | 'id'

/** Fixed SVG artwork keeps flag geometry and contrast consistent on every OS. */
export function LanguageFlag({ locale }: { locale: PortalLocale }) {
  return locale === 'id' ? (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 16"
      className="size-auto h-4 w-6 shrink-0 rounded-[2px] ring-1 ring-border overflow-hidden"
      fill="none"
    >
      <path fill="#CE1126" d="M0 0h24v8H0z" />
      <path fill="#fff" d="M0 8h24v8H0z" />
    </svg>
  ) : (
    <svg
      aria-hidden="true"
      viewBox="0 0 60 40"
      className="size-auto h-4 w-6 shrink-0 rounded-[2px] ring-1 ring-border overflow-hidden"
      fill="none"
    >
      <path fill="#012169" d="M0 0h60v40H0z" />
      <path stroke="#fff" strokeWidth="8" d="m0 0 60 40M60 0 0 40" />
      <path stroke="#C8102E" strokeWidth="2.8" d="m0 0 60 40M60 0 0 40" />
      <path stroke="#fff" strokeWidth="12" d="M30 0v40M0 20h60" />
      <path stroke="#C8102E" strokeWidth="7" d="M30 0v40M0 20h60" />
    </svg>
  )
}

export function LanguageSelector({
  value,
  onChange,
  disabled = false,
  label = 'Language',
  presentation = 'flag',
  triggerClassName = '',
  variant = 'ghost',
}: {
  value: PortalLocale
  onChange: (locale: PortalLocale) => void
  disabled?: boolean
  label?: string
  presentation?: 'flag' | 'code'
  triggerClassName?: string
  variant?: 'ghost' | 'outline'
}) {
  const options = [
    { locale: 'en' as const, name: 'English' },
    { locale: 'id' as const, name: 'Indonesia' },
  ]
  const current = options.find((option) => option.locale === value)!
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant={variant}
          size="icon"
          className={
            (presentation === 'code'
              ? 'portal-locale-trigger portal-locale-code gap-1'
              : 'portal-locale-trigger gap-0.5') +
            ' ' +
            triggerClassName
          }
          disabled={disabled}
          aria-label={label + ': ' + current.name}
          title={label + ': ' + current.name}
        >
          {presentation === 'code' ? (
            <>
              <Globe aria-hidden="true" />
              <span className="text-xs font-medium">{value.toUpperCase()}</span>
            </>
          ) : (
            <LanguageFlag locale={value} />
          )}
          <ChevronDown
            className="size-2.5 text-muted-foreground"
            aria-hidden="true"
          />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={7}
        className="min-w-40 p-1.5"
      >
        <DropdownMenuLabel>{label}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(next) => {
            if (next === 'en' || next === 'id') onChange(next)
          }}
        >
          {options.map((option) => (
            <DropdownMenuRadioItem
              key={option.locale}
              value={option.locale}
              className="gap-2 rounded-md min-h-11 pl-2.5"
            >
              <LanguageFlag locale={option.locale} />
              <span className="flex-1">{option.name}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
