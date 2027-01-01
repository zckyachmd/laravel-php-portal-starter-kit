import { announcementManagementRouteKind } from '../features/announcements/announcement-management-path.ts'
type Language = 'en' | 'id'
export const DEFAULT_APP_TITLE = 'Portal'
export function validBrandTitleHint(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim() || value.length > 100)
    return null
  for (const character of value) {
    const code = character.charCodeAt(0)
    if (code < 32 || code === 127) return null
  }
  return value.trim()
}

type Label = readonly [string, string]
const labels: Record<string, Label> = {
  '/': ['Sign in', 'Masuk'],
  '/login': ['Sign in', 'Masuk'],
  '/register': ['Create account', 'Buat akun'],
  '/forgot-password': ['Forgot password', 'Lupa kata sandi'],
  '/reset-password': ['Reset password', 'Atur ulang kata sandi'],
  '/verify-email': ['Verify email', 'Verifikasi email'],
  '/two-factor-challenge': ['Two-factor verification', 'Verifikasi dua faktor'],
  '/passkey-challenge': ['Passkey verification', 'Verifikasi passkey'],
  '/required-password': ['Change password', 'Ubah kata sandi'],
  '/mfa-enrollment': ['Set up MFA', 'Siapkan MFA'],
  '/mfa-recovery': ['Recovery codes', 'Kode pemulihan'],
  '/access-required': ['Request access', 'Ajukan akses'],
  '/access-request': ['Request access', 'Ajukan akses'],
  '/invitation': ['Invitation', 'Undangan'],
  '/dashboard': ['Dashboard', 'Dasbor'],
  '/chat': ['Chat', 'Chat'],
  '/settings/modules/chat': [
    'Settings / Modules / Chat',
    'Pengaturan / Modul / Chat',
  ],
  '/announcements/manage': ['Announcements', 'Pengumuman'],
  '/announcements': ['Announcements', 'Pengumuman'],
  '/logs': ['Logs', 'Log'],
  '/analytics': ['Analytics', 'Analitik'],
  '/email-delivery': ['Email Delivery', 'Pengiriman Email'],
  '/modules': ['Modules', 'Modul'],
  '/roles': ['Roles', 'Peran'],
  '/teams': ['Teams', 'Tim'],
  '/users': ['Users', 'Pengguna'],
  '/settings/operations': ['Operations', 'Operasi'],
  '/settings/modules/announcements': [
    'Settings / Modules / Announcements',
    'Pengaturan / Modul / Pengumuman',
  ],
  '/settings/application': ['Application settings', 'Pengaturan aplikasi'],
  '/settings/authentication': ['Authentication', 'Autentikasi'],
  '/settings/access-registration': ['Authentication', 'Autentikasi'],
  '/account/profile': ['My account', 'Akun saya'],
  '/account/profile/edit': ['Edit profile', 'Edit profil'],
  '/account/preferences': ['Preferences', 'Preferensi'],
  '/account/security': ['Security', 'Keamanan'],
  '/account/security/totp': ['Set up authenticator', 'Siapkan autentikator'],
  '/account/security/passkeys/add': ['Add passkey', 'Tambah passkey'],
  '/guide': ['Guide', 'Panduan'],
  '/help': ['Help', 'Bantuan'],
  '/health': ['API health', 'Status API'],
  '/workspace': ['Choose workspace', 'Pilih ruang kerja'],
}
const tabs: Record<string, Label> = {
  mfa: ['Security', 'Keamanan'],
  analytics: ['Analytics', 'Analitik'],
  logs: ['History', 'Riwayat'],
  exports: ['Exports', 'Ekspor'],
  registration: ['Registration', 'Pendaftaran'],
  recovery: ['Recovery', 'Pemulihan'],
}

export function pageTitle(
  path: string,
  search: Record<string, unknown>,
  language: Language,
  appName: string,
) {
  const normalized = path === '/' ? '/' : path.replace(/\/+$/, '')
  const index = language === 'id' ? 1 : 0
  let label = labels[normalized]
  if (/^\/teams\/[^/]+$/.test(normalized))
    label = ['Team details', 'Detail tim']
  if (/^\/workspace\/[^/]+\/chat$/.test(normalized)) label = ['Chat', 'Chat']
  const management = announcementManagementRouteKind(normalized)
  if (management)
    label = {
      index: ['Announcements', 'Pengumuman'],
      create: ['Create announcement', 'Buat pengumuman'],
      edit: ['Edit announcement', 'Edit pengumuman'],
    }[management] as [string, string]
  if (/^\/workspace\/[^/]+\/announcements$/.test(normalized))
    label = ['Announcements', 'Pengumuman']
  if (/^\/workspace\/[^/]+$/.test(normalized))
    label = ['Team workspace', 'Ruang kerja tim']
  if (normalized === '/preview' || normalized.startsWith('/preview/'))
    label = ['Preview', 'Pratinjau']
  const title = (label ?? ['Page not found', 'Halaman tidak ditemukan'])[index]
  const tab =
    (normalized === '/settings/authentication' ||
      normalized === '/settings/operations') &&
    typeof search.tab === 'string' &&
    Object.hasOwn(tabs, search.tab)
      ? tabs[search.tab]
      : undefined
  return (
    (tab ? title + ' / ' + tab[index] : title) +
    ' · ' +
    (appName.trim() || DEFAULT_APP_TITLE)
  )
}

/** Leave the current title intact during initial route/branding resolution. */
export function resolveDocumentTitle(
  location: { pathname: string; search: Record<string, unknown> } | undefined,
  language: Language,
  descriptor: { name?: string; failed: boolean },
): string | null {
  if (!location || (!descriptor.name && !descriptor.failed)) return null
  return pageTitle(
    location.pathname,
    location.search,
    language,
    descriptor.name ?? DEFAULT_APP_TITLE,
  )
}
