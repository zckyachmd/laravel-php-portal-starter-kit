import { NavigationIcon } from '@/components/shared/navigation-icon'
export function ModuleIcon({
  name,
  className = 'size-4 shrink-0',
  picker = false,
}: {
  name: string | null
  className?: string
  picker?: boolean
}) {
  return (
    <NavigationIcon
      iconKey={name}
      aria-hidden="true"
      className={className}
      strokeWidth={picker ? 1.75 : undefined}
      fallback={picker ? null : undefined}
    />
  )
}
