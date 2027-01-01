import type { MailSource, MailState } from './mail-delivery-client'

const sources: Record<MailSource, [string, string]> = {
  verify: ['Account verification', 'Verifikasi akun'],
  reset: ['Password recovery', 'Pemulihan kata sandi'],
  assisted_reset: ['Team-assisted recovery', 'Pemulihan melalui tim'],
  invitation: ['Invitation', 'Undangan'],
  pending: ['Email change verification', 'Verifikasi perubahan email'],
  changed: ['Account email changed', 'Email akun berubah'],
  announcement: ['Announcements', 'Pengumuman'],
}
const states: Record<MailState, [string, string]> = {
  queued: ['Queued', 'Dalam antrean'],
  processing: ['Processing', 'Diproses'],
  accepted: ['Accepted', 'Diterima relay'],
  failed: ['Failed', 'Gagal'],
  uncertain: ['Needs review', 'Perlu ditinjau'],
  skipped: ['Skipped', 'Dilewati'],
}
type Translate = (en: string, id: string) => string
export const mailSourceLabel = (source: MailSource, t: Translate) =>
  t(...sources[source])
export const mailStateLabel = (state: MailState, t: Translate) =>
  t(...states[state])
export function mailFailureLabel(code: string | null, t: Translate) {
  switch (code) {
    case 'pre_transport_failure':
      return t(
        'The email could not be sent before transport started.',
        'Email tidak dapat dikirim sebelum proses pengiriman dimulai.',
      )
    case 'acceptance_unknown':
      return t(
        'Relay acceptance could not be confirmed. The email will not be automatically repeated.',
        'Penerimaan oleh relay tidak dapat dipastikan. Email tidak dikirim ulang secara otomatis.',
      )
    case 'queue_expired':
      return t(
        'The email expired before processing.',
        'Email kedaluwarsa sebelum diproses.',
      )
    default:
      return null
  }
}
