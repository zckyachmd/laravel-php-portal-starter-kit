import { useEffect } from 'react'
import { useApplicationDescriptor } from '../api/application-settings-client'
import { brandAssetUrl } from './brand-assets'

export function BrandFavicon() {
  const descriptor = useApplicationDescriptor()
  const revision = descriptor.data?.brand.logo
  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    if (!link) return
    link.href = '/favicon.svg'
    link.type = 'image/svg+xml'
    if (!revision) return
    const src = brandAssetUrl('favicon', revision)
    const image = new Image()
    image.onload = () => {
      link.type = 'image/png'
      link.href = src
    }
    image.src = src
    return () => {
      image.onload = null
    }
  }, [revision])
  return null
}
