import { createElement, useEffect, useSyncExternalStore } from 'react'
import { Grid2X2, type LucideIcon, type LucideProps } from 'lucide-react'
import {
  canonicalNavigationIconKey,
  iconChoice,
  navigationIconNames,
} from './navigation-icon-catalog'
import {
  navigationIconBatchLoaders,
  navigationIconBatchSize,
} from './navigation-icon-batches/index'

const names = new Map(
  navigationIconNames.map((name, index) => ['lucide:' + name, index]),
)
const loaded = new Map<string, LucideIcon>()
const pending = new Map<number, Promise<void>>()
const subscribers = new Set<() => void>()
function subscribe(callback: () => void) {
  subscribers.add(callback)
  return () => {
    subscribers.delete(callback)
  }
}
function readIcon(key: string | null | undefined) {
  return key ? loaded.get(key) : undefined
}
function loadIcon(key: string) {
  const index = names.get(key)
  if (index === undefined || loaded.has(key)) return
  const batch = Math.floor(index / navigationIconBatchSize)
  if (pending.has(batch)) return
  const loader = navigationIconBatchLoaders[batch]
  if (!loader) return
  // Explicit generated imports only; persisted values are never import paths.
  const request = loader()
    .then(({ icons }) => {
      for (const [name, Icon] of Object.entries(icons))
        loaded.set('lucide:' + name, Icon)
      for (const callback of subscribers) callback()
    })
    .catch(() => {
      // Preserve the stable fallback; a later mount can retry.
    })
    .finally(() => pending.delete(batch))
  pending.set(batch, request)
}
function serverSnapshot() {
  return undefined
}

export function NavigationIcon({
  iconKey,
  fallback = Grid2X2,
  ...props
}: LucideProps & {
  iconKey: string | null | undefined
  fallback?: LucideIcon | null
}) {
  const canonical = canonicalNavigationIconKey(iconKey)
  const dynamicIcon = useSyncExternalStore(
    subscribe,
    () => readIcon(iconKey),
    serverSnapshot,
  )
  useEffect(() => {
    if (canonical) loadIcon(iconKey)
  }, [canonical, iconKey])
  const Icon = iconChoice(iconKey ?? null)?.Icon ?? dynamicIcon ?? fallback
  return Icon ? createElement(Icon, { ...props, 'aria-hidden': true }) : null
}
