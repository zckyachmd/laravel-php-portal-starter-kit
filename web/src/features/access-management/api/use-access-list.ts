import { ApiHttpError } from '@/services/api/client'
import { useEffect, useState } from 'react'
export function useDebouncedSearch(value: string, delay = 180) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return value === '' ? '' : debounced
}

export function accessDenied(error: unknown) {
  return error instanceof ApiHttpError && [401, 403, 404].includes(error.status)
}
