/** Shared deployment convention: only a canonical path, never an origin or API prefix. */
export function portalBase(prefix: string): string {
  if (prefix === '') return '/'
  if (
    !/^(?:\/[a-z0-9][a-z0-9_-]*)+(?![\s\S])/.test(prefix) ||
    ['api', 'sanctum', 'up'].includes(prefix.split('/')[1] ?? '')
  ) {
    throw new Error(
      'PORTAL_URL_PREFIX must be a canonical path outside /api, /sanctum and /up',
    )
  }
  return prefix + '/'
}
