import {
  canonicalNavigationIconKey,
  navigationIconNames,
} from './navigation-icon-catalog.ts'

export const teamIconKeys = navigationIconNames.map((name) => 'lucide:' + name)

export function normalizedTeamIcon(value: unknown): string | null {
  return typeof value === 'string' && canonicalNavigationIconKey(value)
    ? value
    : null
}

export function teamInitials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean)
  return (
    (words.length === 1
      ? Array.from(words[0]).slice(0, 2).join('')
      : words
          .slice(0, 2)
          .map((part) => Array.from(part)[0])
          .join('')
    ).toUpperCase() || '?'
  )
}
