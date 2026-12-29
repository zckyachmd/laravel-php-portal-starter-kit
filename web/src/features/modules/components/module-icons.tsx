import { NavigationIcon } from '@/components/shared/navigation-icon'
export function ModuleIcon({
  name,
  className = 'size-4 shrink-0',
}: {
  name: string | null
  className?: string
}) {
  return (
    <NavigationIcon iconKey={name} aria-hidden="true" className={className} />
  )
}
