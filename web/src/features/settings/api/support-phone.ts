/** Public organization contact only. Never accept a URI, extension, or unbounded dial string. */
export function normalizeSupportPhone(value: string): string | null {
  if (
    value.length > 40 ||
    !/^\+[1-9][0-9 ()-]*$/.test(value) ||
    /[\r\n]/.test(value)
  )
    return null
  const normalized = value.replace(/[ ()-]/g, '')
  return canonicalSupportPhone(normalized) ? normalized : null
}
export function canonicalSupportPhone(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\+[1-9][0-9]{6,14}$/.test(value) &&
    !/[\r\n]/.test(value)
  )
}
export function supportPhoneLink(value: unknown): string | undefined {
  return canonicalSupportPhone(value) ? 'tel:' + value : undefined
}
