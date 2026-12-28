import { useEffect, useRef } from 'react'
import { ApiHttpError } from '@/services/api/client'

/** Focus the first invalid field only after a server-rejected intentional submit. */
export function useRejectedFormFocus(error: unknown) {
  const ref = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (!(error instanceof ApiHttpError) || error.status !== 422) return
    ref.current
      ?.querySelector<HTMLElement>(
        'input[aria-invalid=true], textarea[aria-invalid=true], select[aria-invalid=true]',
      )
      ?.focus()
  }, [error])
  return ref
}
