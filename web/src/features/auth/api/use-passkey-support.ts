import { useEffect, useState } from 'react'
import { browserPasskeysAvailable } from './passkey-client'

export function usePasskeySupport(enabled = true): boolean {
  const [supported, setSupported] = useState(false)
  useEffect(() => {
    let active = true
    if (enabled && browserPasskeysAvailable()) {
      void import('@laravel/passkeys').then(
        ({ Passkeys }) => {
          if (active) setSupported(Passkeys.isSupported())
        },
        () => {
          if (active) setSupported(false)
        },
      )
    } else {
      setSupported(false)
    }
    return () => {
      active = false
    }
  }, [enabled])
  return enabled && supported && browserPasskeysAvailable()
}
