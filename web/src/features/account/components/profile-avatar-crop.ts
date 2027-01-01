export const avatarSize = 256
export const avatarMaxBase64 = 699052
export function validAvatarSource(width: number, height: number) {
  return (
    Number.isSafeInteger(width) &&
    Number.isSafeInteger(height) &&
    width >= 64 &&
    height >= 64 &&
    width <= 6000 &&
    height <= 6000 &&
    width * height <= 24_000_000
  )
}
export function avatarCrop(
  width: number,
  height: number,
  zoom: number,
  x: number,
  y: number,
) {
  const side = Math.min(width, height) / Math.max(1, Math.min(3, zoom))
  const horizontal = Math.max(0, Math.min(100, x)),
    vertical = Math.max(0, Math.min(100, y))
  return {
    sx: ((width - side) * horizontal) / 100,
    sy: ((height - side) * vertical) / 100,
    sw: side,
    sh: side,
  }
}
