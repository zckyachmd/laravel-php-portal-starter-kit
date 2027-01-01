import type { ComponentProps } from 'react'
import { IconPicker } from '@/components/shared/icon-picker'
import { useAuthLanguage } from '@/features/auth'

export function ModuleIconPicker(
  props: Omit<ComponentProps<typeof IconPicker>, 't'>,
) {
  const { t } = useAuthLanguage()
  return <IconPicker {...props} t={t} />
}
