export {
  instantToWallMinute as joinExpiryWall,
  wallTimeToInstant as joinExpiryInstant,
} from '../../components/shared/zoned-date-time.ts'
export function validJoinExpiry(value: string | null, now = Date.now()) {
  const ms = value ? Date.parse(value) : NaN
  return Number.isFinite(ms) && ms > now && ms <= now + 168 * 3600000
}
