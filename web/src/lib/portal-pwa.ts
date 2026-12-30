import { useEffect, useSyncExternalStore } from 'react'

let pending: ServiceWorker | null = null
let registration: ServiceWorkerRegistration | undefined
let started = false
let installPrompt: PortalInstallPrompt | null = null
let installed = false
let installObserved = false
const installListeners = new Set<() => void>()
type PortalInstallPrompt = Event & {
  prompt: () => Promise<unknown>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}
function installChanged() {
  for (const listener of installListeners) listener()
}
function observedInstall() {
  if (installObserved || !import.meta.env.PROD || !window.isSecureContext)
    return
  installObserved = true
  const display = window.matchMedia('(display-mode: standalone)')
  const update = () => {
    installed =
      display.matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    if (installed) installPrompt = null
    installChanged()
  }
  update()
  display.addEventListener('change', update)
  window.addEventListener('beforeinstallprompt', (event) => {
    const prompt = event as PortalInstallPrompt
    if (installed || typeof prompt.prompt !== 'function' || !prompt.userChoice)
      return
    event.preventDefault()
    installPrompt = prompt
    installChanged()
  })
  window.addEventListener('appinstalled', () => {
    installed = true
    installPrompt = null
    installChanged()
  })
}
export function usePortalInstallAvailable() {
  useEffect(observedInstall, [])
  return useSyncExternalStore(
    (listener) => {
      installListeners.add(listener)
      return () => {
        installListeners.delete(listener)
      }
    },
    () => !installed && installPrompt !== null,
    () => false,
  )
}
export async function requestPortalInstall() {
  const prompt = installPrompt
  if (!prompt || installed) return
  installPrompt = null
  installChanged()
  try {
    // Invoke the native prompt synchronously in the user's click gesture.
    await prompt.prompt()
    await prompt.userChoice
  } catch {
    // An unavailable native prompt is not installation success. The Guide has
    // manual platform instructions and Portal remains usable in the browser.
  }
}

const listeners = new Set<() => void>()

function publish(worker: ServiceWorker | null) {
  pending = worker
  for (const listener of listeners) listener()
}

function observe(reg: ServiceWorkerRegistration) {
  if (reg.waiting && navigator.serviceWorker.controller) publish(reg.waiting)
  const installing = reg.installing
  installing?.addEventListener('statechange', () => {
    if (installing.state === 'installed' && navigator.serviceWorker.controller)
      publish(reg.waiting)
  })
}

export function registerPortalWorker() {
  observedInstall()
  if (
    started ||
    !import.meta.env.PROD ||
    !('serviceWorker' in navigator) ||
    !window.isSecureContext
  )
    return
  started = true
  const base = import.meta.env.BASE_URL
  void navigator.serviceWorker
    .register(base + 'service-worker.js', {
      scope: base,
      updateViaCache: 'none',
    })
    .then((reg) => {
      registration = reg
      observe(reg)
      reg.addEventListener('updatefound', () => observe(reg))
    })
    .catch(() => {
      // Browser installation is optional; online Portal remains usable.
    })
}

export function usePortalUpdate() {
  useEffect(registerPortalWorker, [])
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    () => pending,
    () => null,
  )
}

export function requestPortalUpdate(
  worker: ServiceWorker,
  onDeferred: () => void,
) {
  if (!navigator.onLine || registration?.waiting !== worker) return false
  // Existing route blockers protect dirty drafts; a real beforeunload guard
  // still applies to the eventual user-requested reload.
  if (!window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
    return false
  const cleanup = () => {
    navigator.serviceWorker.removeEventListener('controllerchange', controller)
    navigator.serviceWorker.removeEventListener('message', deferred)
    window.clearTimeout(timer)
  }
  const controller = () => {
    cleanup()
    window.location.reload()
  }
  const deferred = (event: MessageEvent) => {
    if (
      event.source !== worker ||
      event.data?.type !== 'portal-update-deferred'
    )
      return
    cleanup()
    onDeferred()
  }
  const timer = window.setTimeout(cleanup, 15000)
  navigator.serviceWorker.addEventListener('controllerchange', controller)
  navigator.serviceWorker.addEventListener('message', deferred)
  worker.postMessage('portal-activate-update')
  return true
}
