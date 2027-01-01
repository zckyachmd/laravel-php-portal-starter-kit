import { flushSync } from 'react-dom'

let activeTransition: ViewTransition | undefined
let generation = 0

export type AppearanceMotionSample = {
  result:
    | 'radial reveal completed'
    | 'instant (reduced motion)'
    | 'instant (fallback)'
    | 'instant (interrupted)'
    | 'snapshot skipped'
  animation?: string
  milliseconds?: number
  origin?: string
  surface: string
}
let sample: AppearanceMotionSample | undefined
const sampleListeners = new Set<() => void>()
export function subscribeAppearanceMotion(listener: () => void) {
  sampleListeners.add(listener)
  return () => {
    sampleListeners.delete(listener)
  }
}
export const getAppearanceMotion = () => sample
function reportAppearance(details: Omit<AppearanceMotionSample, 'surface'>) {
  if (!import.meta.env.DEV) return
  sample = {
    ...details,
    surface: getComputedStyle(document.documentElement)
      .getPropertyValue('--background')
      .trim(),
  }
  for (const listener of sampleListeners) listener()
}

export function revealAppearance(trigger: HTMLElement, update: () => void) {
  const version = ++generation
  const root = document.documentElement
  const reduce =
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
    root.dataset.portalMotion === 'reduce'
  const previous = activeTransition
  // A repeated activation finishes the old reveal before requesting the new state.
  if (previous) {
    previous.skipTransition()
    activeTransition = undefined
  }
  if (
    reduce ||
    !document.startViewTransition ||
    previous ||
    document.visibilityState !== 'visible'
  ) {
    flushSync(update)
    reportAppearance({
      result: reduce
        ? 'instant (reduced motion)'
        : previous
          ? 'instant (interrupted)'
          : 'instant (fallback)',
    })
    return
  }
  const rect = trigger.getBoundingClientRect()
  const x = rect.left + rect.width / 2
  const y = rect.top + rect.height / 2
  const radius =
    4 +
    Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    )
  root.style.setProperty('--portal-theme-x', x + 'px')
  root.style.setProperty('--portal-theme-y', y + 'px')
  root.style.setProperty('--portal-theme-radius', radius + 'px')
  root.dataset.portalThemeReveal = 'active'
  let transition: ViewTransition
  try {
    transition = document.startViewTransition(() => {
      if (version === generation) flushSync(update)
    })
  } catch {
    delete root.dataset.portalThemeReveal
    root.style.removeProperty('--portal-theme-x')
    root.style.removeProperty('--portal-theme-y')
    root.style.removeProperty('--portal-theme-radius')
    flushSync(update)
    reportAppearance({ result: 'instant (fallback)' })
    return
  }
  activeTransition = transition
  let readyAt: number | undefined
  let animation: string | undefined
  void transition.ready
    .then(() => {
      readyAt = performance.now()
      if (import.meta.env.DEV)
        animation = getComputedStyle(
          root,
          '::view-transition-new(root)',
        ).animationName
    })
    .catch(() => {
      // A skipped snapshot still commits the theme.
    })
  void transition.finished
    .catch(() => {})
    .finally(() => {
      if (version === generation)
        reportAppearance({
          result:
            readyAt === undefined
              ? 'snapshot skipped'
              : 'radial reveal completed',
          animation,
          milliseconds:
            readyAt === undefined
              ? undefined
              : Math.round(performance.now() - readyAt),
          origin: Math.round(x) + ', ' + Math.round(y),
        })
      if (activeTransition === transition) activeTransition = undefined
      if (!activeTransition) {
        delete root.dataset.portalThemeReveal
        root.style.removeProperty('--portal-theme-x')
        root.style.removeProperty('--portal-theme-y')
        root.style.removeProperty('--portal-theme-radius')
      }
    })
}
