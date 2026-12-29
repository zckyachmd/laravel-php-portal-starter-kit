import {
  ApiResponseError,
  assertPortalPrefix,
  getJson,
} from '../../../services/api/client.ts'
import { sessionMutation } from '../../../services/api/session-mutation.ts'
export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new ApiResponseError('Invalid access record')
  return value as Record<string, unknown>
}
export function string(value: unknown): string {
  if (typeof value !== 'string')
    throw new ApiResponseError('Invalid access value')
  return value
}
export function nullableString(value: unknown): string | null {
  return value === null ? null : string(value)
}
export function bool(value: unknown): boolean {
  if (typeof value !== 'boolean')
    throw new ApiResponseError('Invalid access flag')
  return value
}
export function int(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    throw new ApiResponseError('Invalid access count')
  return value
}
export function list<T>(value: unknown, decode: (value: unknown) => T): T[] {
  if (!Array.isArray(value)) throw new ApiResponseError('Invalid access list')
  return value.map(decode)
}
export type AccessPage<T> = {
  items: T[]
  total: number
  page: number
  per_page: number
}
export function page<T>(
  value: unknown,
  decode: (value: unknown) => T,
): AccessPage<T> {
  const r = record(value)
  const items = list(r.items, decode)
  const total = int(r.total),
    page = int(r.page),
    per_page = int(r.per_page)
  if (
    page < 1 ||
    per_page < 1 ||
    items.length > per_page ||
    items.length > total
  )
    throw new ApiResponseError('Invalid access pagination')
  return { items, total, page, per_page }
}
export function accessPath(
  path: `/api/v1/${string}`,
  query: Record<string, string | number | undefined>,
): `/api/v1/${string}` {
  const values = new URLSearchParams()
  for (const [key, value] of Object.entries(query))
    if (value !== undefined && value !== '') values.set(key, String(value))
  return values.size ? `${path}?${values}` : path
}
export function accessSegment(value: string): string {
  if (
    !value ||
    value.length > 128 ||
    Array.from(value).some((c) => c.charCodeAt(0) <= 32 || '/\\?#'.includes(c))
  )
    throw new ApiResponseError('Invalid access identifier')
  return encodeURIComponent(value)
}
export function accessGet<T>(
  path: `/api/v1/${string}`,
  decode: (value: unknown) => T,
  signal?: AbortSignal,
) {
  return getJson(path, decode, signal, 'no-store')
}
export async function accessMutate<T>(
  path: `/api/v1/${string}`,
  method: 'POST' | 'PATCH' | 'DELETE',
  body: Record<string, unknown>,
  decode: (value: unknown) => T,
  statuses: readonly number[] = [200, 201],
) {
  const response = await sessionMutation(path, method, body, statuses)
  assertPortalPrefix(response)
  if (
    response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !==
    'application/json'
  )
    throw new ApiResponseError('Expected an access JSON response')
  return decode(await response.json())
}
