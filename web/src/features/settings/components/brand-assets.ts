export type BrandKind = 'logo' | 'artwork'
export type BrandRevisions = { logo: string | null; artwork: string | null }
export type BrandImages = Partial<Record<BrandKind, string | null>>
export const brandSpecs = {
  logo: { width: 256, height: 256, mime: 'image/png' },
  artwork: { width: 960, height: 1200, mime: 'image/jpeg' },
} as const

export function brandAssetUrl(kind: BrandKind | 'favicon', revision: string) {
  return (
    '/api/v1/application/brand/' +
    kind +
    '?revision=' +
    encodeURIComponent(revision)
  )
}

export function draftBrandUrl(
  kind: BrandKind,
  draft: string | null | undefined,
  revision: string | null | undefined,
) {
  if (typeof draft === 'string')
    return 'data:' + brandSpecs[kind].mime + ';base64,' + draft
  return draft === undefined && revision
    ? brandAssetUrl(kind, revision)
    : undefined
}
