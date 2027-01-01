import { useRef, useState } from 'react'
import { ApiHttpError } from '@/services/api/client'
export type Translate = (en: string, id: string) => string
export function actionError(error: unknown, t: Translate, invalid?: string) {
  if (error instanceof ApiHttpError) {
    switch (error.status) {
      case 401:
        return t(
          'Your session has ended. Check your session and sign in again.',
          'Sesi Anda telah berakhir. Periksa sesi dan masuk kembali.',
        )
      case 403:
        return t(
          'This action is not available to your account.',
          'Tindakan ini tidak tersedia untuk akun Anda.',
        )
      case 419:
        return t(
          'Your security session expired. Please try again.',
          'Sesi keamanan Anda kedaluwarsa. Silakan coba lagi.',
        )
      case 423:
        return t(
          'Confirm your password again to continue.',
          'Konfirmasi kata sandi kembali untuk melanjutkan.',
        )
      case 422:
        return (
          invalid ??
          t(
            'Check the information and try again.',
            'Periksa informasi dan coba lagi.',
          )
        )
      case 503:
        return t(
          'The service is temporarily unavailable. Try again later.',
          'Layanan sementara tidak tersedia. Coba lagi nanti.',
        )
      case 409:
        return t(
          'The session or action has changed. Refresh and try again.',
          'Sesi atau tindakan telah berubah. Perbarui dan coba lagi.',
        )
      case 429:
        return t(
          'Too many attempts. Wait before trying again.',
          'Terlalu banyak percobaan. Tunggu sebelum mencoba lagi.',
        )
      default:
        break
    }
  }
  return t(
    'Unable to complete the request. Please try again.',
    'Permintaan tidak dapat diselesaikan. Silakan coba lagi.',
  )
}
let activeActions = 0
export function hasActiveAuthAction() {
  return activeActions > 0
}

export function useAuthAction() {
  const active = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  async function run(
    operation: () => Promise<void>,
    onError?: (error: unknown) => void,
  ) {
    if (active.current) return
    active.current = true
    activeActions += 1
    setBusy(true)
    setError(null)
    try {
      await operation()
    } catch (error) {
      setError(error)
      onError?.(error)
    } finally {
      active.current = false
      activeActions -= 1
      setBusy(false)
    }
  }
  return { busy, error, run, clear: () => setError(null) }
}
