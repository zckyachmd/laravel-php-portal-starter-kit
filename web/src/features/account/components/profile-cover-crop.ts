export const coverWidth = 1440
export const coverHeight = 240
export const coverMaxBase64 = 699052
export const coverSourceLimit = 5 * 1024 * 1024

export function coverCrop(
  width: number,
  height: number,
  zoom: number,
  horizontal: number,
  vertical: number,
) {
  const scale = Math.max(coverWidth / width, coverHeight / height) * zoom
  const sw = Math.min(width, coverWidth / scale)
  const sh = Math.min(height, coverHeight / scale)
  return {
    sx: ((width - sw) * horizontal) / 100,
    sy: ((height - sh) * vertical) / 100,
    sw,
    sh,
  }
}

export function supportedCoverHeader(header: Uint8Array) {
  const ascii = (offset: number, value: string) =>
    [...value].every(
      (char, index) => header[offset + index] === char.charCodeAt(0),
    )
  return (
    (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) ||
    (header[0] === 0x89 && ascii(1, 'PNG\r\n\x1a\n')) ||
    (ascii(0, 'RIFF') && ascii(8, 'WEBP'))
  )
}

export function validCoverSource(width: number, height: number) {
  return (
    Number.isSafeInteger(width) &&
    Number.isSafeInteger(height) &&
    width >= 144 &&
    height >= 24 &&
    width <= 6000 &&
    height <= 6000 &&
    width * height <= 24_000_000
  )
}
