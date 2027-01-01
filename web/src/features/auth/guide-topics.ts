import {
  LayoutDashboard,
  Layers,
  UserRound,
  Settings2,
  ShieldCheck,
  Bell,
  Users,
  UserRoundCog,
  Shield,
  Boxes,
  ScrollText,
  ChartNoAxesCombined,
  SlidersHorizontal,
  KeyRound,
  Keyboard,
  MailPlus,
  Mail,
  Megaphone,
  MessageSquare,
  type LucideIcon,
} from 'lucide-react'
import {
  globalShortcutLabel,
  shellShortcuts,
} from '../../components/shared/keyboard-shortcuts.ts'
import type { HelpTopic } from './api/session-state'
import { visibleGuideTopics, type GuideAudience } from './guide-access.ts'

type Translation = (en: string, id: string) => string
type Text = readonly [string, string]
type Entry = readonly [Text, Text]
export type GuideGroup = 'start' | 'account' | 'management' | 'system'
export type GuideSectionKind = 'concepts' | 'choices' | 'steps' | 'impact'
type SectionDefinition = {
  id: string
  title: Text
  kind: GuideSectionKind
  entries: Entry[]
}
export type GuideSection = {
  id: string
  title: string
  kind: GuideSectionKind
  entries: Array<{ title: string; description: string }>
}
export type GuideTopic = {
  key: HelpTopic
  group: GuideGroup
  title: string
  description: string
  location: string
  icon: LucideIcon
  sections: GuideSection[]
  related: HelpTopic[]
  /** Flattened for guide search, not the article's visual structure. */
  steps: Array<{ title: string; description: string }>
}

export const guideGroups = [
  {
    key: 'start',
    title: ['Getting started', 'Memulai'],
    description: [
      'Understand your entry point and available ways to work.',
      'Pahami akses awal dan cara bekerja yang tersedia.',
    ],
  },
  {
    key: 'account',
    title: ['Your account', 'Akun Anda'],
    description: [
      'Manage your identity, preferences and security.',
      'Kelola identitas, preferensi, dan keamanan Anda.',
    ],
  },
  {
    key: 'management',
    title: ['Workspace & management', 'Ruang kerja & pengelolaan'],
    description: [
      'Understand who can access what and why.',
      'Pahami siapa yang berhak mengakses apa dan alasannya.',
    ],
  },
  {
    key: 'system',
    title: ['System & settings', 'Sistem & pengaturan'],
    description: [
      'Interpret operational information and understand policy impact.',
      'Interpretasikan informasi operasional dan pahami dampak kebijakan.',
    ],
  },
] as const satisfies readonly {
  key: GuideGroup
  title: Text
  description: Text
}[]

const section = (
  id: string,
  title: Text,
  kind: GuideSectionKind,
  entries: Entry[],
): SectionDefinition => ({ id, title, kind, entries })

/** Scope-specific copy is built from existing capability and installation boundaries. */
export function guideTopics(
  t: Translation,
  audience: GuideAudience,
): GuideTopic[] {
  const keys = new Set(visibleGuideTopics(audience))
  const teamOnly = audience.state === 'team_workspace'
  const teams = teamOnly || audience.teamsEnabled
  const has = (key: string) => !teamOnly && audience.capabilities.includes(key)
  const addons = audience.addons && {
    ...audience.addons,
    announcementsManage: !teamOnly && audience.addons.announcementsManage,
    announcementsSettings: !teamOnly && audience.addons.announcementsSettings,
    chatSettings: !teamOnly && audience.addons.chatSettings,
  }
  const appRoles = has('roles.view')
  const teamRoles = teams && has('teams.view') && has('teams.roles.manage')
  function topic(
    key: HelpTopic,
    group: GuideGroup,
    icon: LucideIcon,
    title: Text,
    description: Text,
    location: Text,
    definitions: SectionDefinition[],
    related: HelpTopic[],
  ): GuideTopic {
    const sections = definitions.map((definition) => ({
      id: definition.id,
      title: t(...definition.title),
      kind: definition.kind,
      entries: definition.entries.map(([title, description]) => ({
        title: t(...title),
        description: t(...description),
      })),
    }))
    return {
      key,
      group,
      icon,
      title: t(...title),
      description: t(...description),
      location: t(...location),
      sections,
      related: related.filter((other) => keys.has(other)),
      steps: sections.flatMap((item) => item.entries),
    }
  }

  const items = [
    topic(
      'keyboard-shortcuts',
      'start',
      Keyboard,
      ['Keyboard shortcuts', 'Pintasan keyboard'],
      [
        'Control the app without leaving the keyboard.',
        'Kontrol aplikasi tanpa meninggalkan keyboard.',
      ],
      [
        'Search commands / Keyboard shortcuts',
        'Cari perintah / Pintasan keyboard',
      ],
      [
        section(
          'keyboard-open',
          ['Open app controls', 'Buka kontrol aplikasi'],
          'steps',
          [
            [
              ['Open command search', 'Buka pencarian perintah'],
              [
                'Press Cmd+K on Mac or Ctrl+K on Windows/Linux when focus is in the app and not in an input. The browser may reserve this key; use the visible Search commands in navigation instead.',
                'Tekan Cmd+K pada Mac atau Ctrl+K pada Windows/Linux saat fokus berada di aplikasi dan bukan input. Browser mungkin menggunakan tombol ini; gunakan Cari perintah pada navigasi.',
              ],
            ],
            [
              ['Direct combinations', 'Kombinasi langsung'],
              [
                'Hold Ctrl and Shift together, then press the shown key. Mac uses letters; Windows/Linux uses number keys. Global commands never run while typing or when another dialog/menu owns focus. Command search shows available actions and lets you disable shortcuts on this device. Table search works only with focus inside the table toolbar.',
                'Tahan Ctrl dan Shift bersamaan, lalu tekan tombol yang ditampilkan. Mac menggunakan huruf; Windows/Linux menggunakan angka. Perintah global tidak berjalan saat mengetik atau ketika dialog/menu lain menguasai fokus. Pencarian perintah menampilkan tindakan yang tersedia dan memungkinkan Anda menonaktifkan pintasan pada perangkat ini. Pencarian tabel hanya bekerja ketika fokus berada pada bilah alat tabel.',
              ],
            ],
          ],
        ),
        section(
          'keyboard-actions',
          ['Available command keys', 'Tombol perintah yang tersedia'],
          'concepts',
          shellShortcuts.map((item) => [
            [
              globalShortcutLabel(item, '⌘') +
                ' (Mac) / ' +
                globalShortcutLabel(item, 'Ctrl') +
                ' (Windows/Linux) — ' +
                item.label[0],
              globalShortcutLabel(item, '⌘') +
                ' (Mac) / ' +
                globalShortcutLabel(item, 'Ctrl') +
                ' (Windows/Linux) — ' +
                item.label[1],
            ],
            item.id === 'search-table'
              ? [
                  'Focus the table toolbar first, then use this combination to focus its existing search field.',
                  'Fokuskan bilah alat tabel terlebih dahulu, lalu gunakan kombinasi ini untuk memfokuskan kolom pencariannya.',
                ]
              : item.detail,
          ]),
        ),
        section(
          'keyboard-escape',
          ['Escape and focus mode', 'Escape dan mode fokus'],
          'impact',
          [
            [
              ['Escape closes one layer', 'Escape menutup satu lapisan'],
              [
                'Close the active menu, popup, or dialog before leaving fullscreen or focus mode. The browser itself may exit fullscreen first.',
                'Tutup menu, popup, atau dialog aktif sebelum keluar dari layar penuh atau mode fokus. Browser dapat keluar dari layar penuh terlebih dahulu.',
              ],
            ],
            [
              [
                'Focus mode is not a locked kiosk',
                'Mode fokus bukan kiosk terkunci',
              ],
              [
                'Focus mode hides navigation chrome without changing permissions. Use Exit focus mode to restore navigation. Fullscreen is available only on supporting browsers.',
                'Mode fokus menyembunyikan navigasi tanpa mengubah izin. Gunakan Keluar mode fokus untuk memulihkan navigasi. Layar penuh hanya tersedia pada browser yang mendukung.',
              ],
            ],
          ],
        ),
      ],
      ['navigation', 'preferences'],
    ),
    topic(
      'navigation',
      'start',
      LayoutDashboard,
      ['Navigate Portal', 'Navigasi Portal'],
      [
        'Find the right place for your task, understand what the menu means, and return to the same view later.',
        'Temukan tempat yang tepat untuk pekerjaan Anda, pahami arti menu, dan kembali ke tampilan yang sama.',
      ],
      teamOnly
        ? [
            'Workspace sidebar · Dashboard · Search',
            'Bilah sisi ruang kerja · Dasbor · Pencarian',
          ]
        : [
            'Admin Console · Dashboard · Sidebar · Search',
            'Konsol Admin · Dasbor · Bilah sisi · Pencarian',
          ],
      [
        section(
          'starting-point',
          ['Know your starting point', 'Kenali titik awal Anda'],
          'concepts',
          [
            [
              ['Dashboard', 'Dasbor'],
              [
                'A starting point for the information and actions available to your current account. It is not a list of all data in the system.',
                'Titik awal informasi dan tindakan yang tersedia bagi akun Anda. Ini bukan daftar seluruh data sistem.',
              ],
            ],
            [
              ['Sidebar and search', 'Bilah sisi dan pencarian'],
              [
                'The sidebar is a map of permitted modules. Command search finds available pages; it cannot unlock a page you are not allowed to access.',
                'Bilah sisi adalah peta modul berizin. Pencarian menemukan halaman yang tersedia, bukan membuka akses yang tidak Anda miliki.',
              ],
            ],
            ...(teams
              ? [
                  [
                    ['Workspace selector', 'Pemilih ruang kerja'],
                    [
                      'Switch between eligible contexts using the selector when shown. The active team determines which workspace records you work with.',
                      'Pindah antar konteks yang memenuhi syarat melalui pemilih saat ditampilkan. Tim aktif menentukan data ruang kerja yang Anda gunakan.',
                    ],
                  ] as Entry,
                ]
              : []),
          ],
        ),
        section(
          'working-with-data',
          ['Make a view useful', 'Buat tampilan data sesuai kebutuhan'],
          'steps',
          [
            [
              ['Find a record', 'Temukan catatan'],
              [
                'Search and use the available filters; results update automatically. Sort supported column headers or choose Columns where offered.',
                'Cari dan gunakan filter yang tersedia; hasil diperbarui otomatis. Urutkan kolom yang mendukung atau pilih Kolom jika tersedia.',
              ],
            ],
            [
              ['Choose the right action', 'Pilih tindakan yang tepat'],
              [
                'An interactive row opens its detail. The action menu and, where supported, right-click expose shortcuts appropriate to the record.',
                'Baris interaktif membuka detail. Menu tindakan dan klik kanan jika didukung menampilkan pintasan sesuai catatan.',
              ],
            ],
            [
              ['Keep a shareable view', 'Simpan tampilan yang dapat dibagikan'],
              [
                'Supported page filters and active tabs are stored in the URL. Changing a filter returns that list to its first page. Back and Forward restore deliberate view changes; typing does not add an entry for every character. A copied link restores only the permitted view, not access, private dialog contents or unsaved changes. Avoid putting sensitive information in searches you share.',
                'Filter halaman dan tab aktif yang didukung tersimpan di URL. Mengubah filter mengembalikan daftar tersebut ke halaman pertama. Kembali dan Maju memulihkan perubahan tampilan yang disengaja; setiap karakter yang diketik tidak menambah riwayat. Tautan yang disalin hanya memulihkan tampilan yang diizinkan, bukan hak akses, isi dialog privat, atau perubahan belum tersimpan. Hindari informasi sensitif dalam pencarian yang dibagikan.',
              ],
            ],
          ],
        ),
        section(
          'connection',
          [
            'When access or connection changes',
            'Saat akses atau koneksi berubah',
          ],
          'impact',
          [
            [
              [
                'A changed menu is useful information',
                'Perubahan menu memberi informasi penting',
              ],
              [
                'Portal rechecks authorization; a revoked role can close access without requiring you to sign out first. Reconnect and retry only when the outcome is known. Do not repeat a sensitive action merely because its response was delayed.',
                'Portal memeriksa ulang otorisasi; peran yang dicabut dapat menutup akses tanpa harus keluar terlebih dahulu. Sambungkan ulang dan coba lagi hanya jika hasilnya diketahui. Jangan ulangi tindakan sensitif hanya karena respons tertunda.',
              ],
            ],
          ],
        ),
      ],
      ['workspace', 'access', 'roles', 'modules', 'install'],
    ),
    topic(
      'install',
      'start',
      Layers,
      ['Use Portal as an app', 'Gunakan Portal sebagai aplikasi'],
      [
        'Install the same web application on a supported device for a dedicated window and quick access.',
        'Pasang aplikasi web yang sama pada perangkat yang didukung untuk jendela khusus dan akses cepat.',
      ],
      [
        'Guide · Use Portal as an app · Browser install controls',
        'Panduan · Gunakan Portal sebagai aplikasi · Kontrol pemasangan browser',
      ],
      [
        section(
          'app-purpose',
          ['What installation changes', 'Apa yang berubah setelah pemasangan'],
          'concepts',
          [
            [
              ['A shortcut, not another account', 'Pintasan, bukan akun baru'],
              [
                'The installed app opens the same Portal and uses the same sign-in and current permissions. It does not create another account, copy your records, or grant new access.',
                'Aplikasi terpasang membuka Portal yang sama dengan akun masuk dan izin saat ini. Tidak membuat akun lain, menyalin data, atau menambah akses.',
              ],
            ],
            [
              ['A dedicated window', 'Jendela khusus'],
              [
                'Use the home screen or application launcher rather than finding a browser tab. Availability depends on the browser, device and secure deployment; a browser remains a valid option.',
                'Gunakan layar utama atau peluncur aplikasi, tanpa mencari tab browser. Ketersediaan bergantung pada browser, perangkat, dan deployment aman; browser tetap dapat digunakan.',
              ],
            ],
          ],
        ),
        section(
          'app-limits',
          [
            'What installation does not change',
            'Apa yang tidak berubah setelah pemasangan',
          ],
          'impact',
          [
            [
              ['Online-first and private', 'Online-first dan privat'],
              [
                'Private pages stay online-only and offline edits are not queued. App installation is separate from enabling Push notifications. Removing an app shortcut is not the same as signing out of the account.',
                'Halaman privat tetap membutuhkan koneksi dan perubahan offline tidak diantrekan. Pemasangan aplikasi terpisah dari aktivasi notifikasi Push. Menghapus pintasan bukan berarti keluar dari akun.',
              ],
            ],
          ],
        ),
        section(
          'app-update',
          ['Update safely', 'Perbarui dengan aman'],
          'steps',
          [
            [
              ['Keep one Portal window', 'Sisakan satu jendela Portal'],
              [
                'When Portal update appears, save or discard drafts in every tab or installed-app window, allow active requests to finish, then close all other Portal tabs/windows. Choose Update in the remaining one; it reloads only after the browser update guard approves.',
                'Saat pembaruan Portal muncul, simpan atau buang draft di setiap tab atau jendela aplikasi, tunggu permintaan aktif selesai, lalu tutup semua tab/jendela Portal lain. Pilih Perbarui pada satu jendela tersisa; muat ulang dilakukan setelah pemeriksaan pembaruan browser mengizinkan.',
              ],
            ],
            [
              ['Later is safe', 'Nanti adalah pilihan aman'],
              [
                'Choose Later when work is not finished. An update does not create a new account or bypass required sign-in; do not force reload another tab with unsaved changes.',
                'Pilih Nanti ketika pekerjaan belum selesai. Pembaruan tidak membuat akun baru atau melewati pemeriksaan masuk; jangan paksa muat ulang tab lain dengan perubahan belum tersimpan.',
              ],
            ],
          ],
        ),
      ],
      ['navigation', 'notifications', 'security'],
    ),
    topic(
      'access',
      'start',
      MailPlus,
      ['Access and invitations', 'Akses dan undangan'],
      [
        'Understand the difference between a registered account, verified identity, and permission to enter the application.',
        'Pahami perbedaan akun terdaftar, identitas terverifikasi, dan izin untuk masuk ke aplikasi.',
      ],
      [
        'Sign-in and invitation flows · Access requested or unavailable screen',
        'Alur masuk dan undangan · Layar permintaan akses atau akses belum tersedia',
      ],
      [
        section(
          'entry-paths',
          ['Choose the appropriate entry path', 'Pilih jalur masuk yang tepat'],
          'choices',
          [
            [
              ['Registration', 'Pendaftaran'],
              [
                'Creates an identity if public registration is enabled. Email verification and required security checks come first. A configured default access offer may be available; registration alone is not an access grant.',
                'Membuat identitas jika pendaftaran publik aktif. Verifikasi email dan pemeriksaan keamanan wajib didahulukan. Penawaran akses default dapat tersedia jika dikonfigurasi; pendaftaran saja bukan izin akses.',
              ],
            ],
            [
              ['Personal invitation', 'Undangan pribadi'],
              [
                'A targeted offer for an eligible recipient, delivered by the offered method such as email link or manual code. Confirm the recipient, scope, role and expiry before accepting.',
                'Penawaran khusus bagi penerima yang memenuhi syarat, melalui metode yang ditawarkan seperti tautan email atau kode manual. Pastikan penerima, cakupan, peran, dan masa berlaku sebelum menerima.',
              ],
            ],
            ...(teams
              ? [
                  [
                    ['Join a workspace', 'Bergabung ke ruang kerja'],
                    [
                      'A reusable team join code can grant the specified team access when its verified-email conditions, expiry and join limit are met. A separate access request is appropriate if the workspace offers it and you have no valid invitation.',
                      'Kode bergabung tim yang dapat digunakan ulang dapat memberikan akses tim tertentu jika syarat email terverifikasi, masa berlaku dan batas penggunaan terpenuhi. Permintaan akses terpisah cocok jika ruang kerja menawarkannya dan Anda tidak memiliki undangan valid.',
                    ],
                  ] as Entry,
                ]
              : [
                  [
                    ['Access request', 'Permintaan akses'],
                    [
                      'If you have a verified account but cannot enter, use the offered access-request flow. An authorized administrator reviews the request; submission is not approval.',
                      'Jika akun terverifikasi tetapi belum dapat masuk, gunakan alur permintaan akses yang ditawarkan. Administrator berwenang meninjau permintaan; pengajuan bukan persetujuan.',
                    ],
                  ] as Entry,
                ]),
          ],
        ),
        section(
          'entry-outcome',
          [
            'Why you may still be waiting',
            'Mengapa Anda mungkin masih menunggu',
          ],
          'impact',
          [
            [
              [
                'Verify the outcome, not just the email',
                'Periksa hasil, bukan hanya email',
              ],
              [
                'An expired, revoked, used or ineligible offer does not grant access. If a valid offer is accepted but security setup is required, complete it first. Contact the authorized administrator if access remains unavailable.',
                'Penawaran kedaluwarsa, dicabut, telah terpakai, atau tidak memenuhi syarat tidak memberi akses. Jika penawaran valid diterima tetapi pengaturan keamanan diwajibkan, selesaikan dahulu. Hubungi administrator berwenang jika akses masih belum tersedia.',
              ],
            ],
          ],
        ),
      ],
      ['security', 'workspace', 'access-settings', 'users'],
    ),
    topic(
      'profile',
      'account',
      UserRound,
      ['Manage your profile', 'Kelola profil'],
      [
        'Maintain how your account is recognized, while keeping identity verification and access separate.',
        'Kelola bagaimana akun Anda dikenali tanpa mencampurkan verifikasi identitas dan hak akses.',
      ],
      [
        'Account menu → My account → Profile → Edit profile',
        'Menu akun → Akun saya → Profil → Edit profil',
      ],
      [
        section(
          'profile-meaning',
          ['What each change affects', 'Dampak setiap perubahan'],
          'concepts',
          [
            [
              ['Name, avatar and cover', 'Nama, avatar, dan sampul'],
              [
                'Name and avatar identify your account in relevant directories and member views. Cover personalizes the profile. None of these changes adds or removes permissions.',
                'Nama dan avatar mengenali akun di direktori dan tampilan anggota terkait. Sampul mempersonalisasi profil. Perubahan ini tidak menambah atau mengurangi izin.',
              ],
            ],
            [
              ['Username', 'Nama pengguna'],
              [
                'A permitted username can identify your account and, where username sign-in is enabled, may be used to sign in. Application policy controls editability and format.',
                'Nama pengguna yang diizinkan dapat mengenali akun dan, jika masuk dengan nama pengguna aktif, dapat digunakan untuk masuk. Kebijakan aplikasi mengatur hak edit dan format.',
              ],
            ],
            [
              ['Email address', 'Alamat email'],
              [
                'Email is a verified identity and delivery destination. When changing it, the existing verified address remains in effect until the new address is confirmed.',
                'Email adalah identitas terverifikasi dan tujuan pengiriman. Saat mengubahnya, alamat terverifikasi lama tetap berlaku sampai alamat baru dikonfirmasi.',
              ],
            ],
          ],
        ),
        section(
          'profile-practice',
          ['A safe profile update', 'Memperbarui profil dengan aman'],
          'steps',
          [
            [
              ['Review before editing', 'Tinjau sebelum edit'],
              [
                'Open Profile in My account, then Edit profile. Preview avatar or cover where available; use an identifying image without unnecessary sensitive information.',
                'Buka Profil di Akun saya, lalu Edit profil. Pratinjau avatar atau sampul jika tersedia; gunakan gambar yang mudah dikenali tanpa informasi sensitif yang tidak perlu.',
              ],
            ],
            [
              ['Verify and save', 'Verifikasi dan simpan'],
              [
                'Save the appropriate changes. Complete a pending email confirmation using your own accessible inbox; review your account before relying on the new address.',
                'Simpan perubahan yang sesuai. Selesaikan konfirmasi email tertunda melalui kotak masuk yang dapat Anda akses; tinjau akun sebelum menggunakan alamat baru.',
              ],
            ],
          ],
        ),
      ],
      ['preferences', 'security', 'notifications'],
    ),
    topic(
      'preferences',
      'account',
      Settings2,
      ['Personal preferences', 'Preferensi pribadi'],
      [
        'Control how information is displayed and how supported optional alerts reach you.',
        'Atur bagaimana informasi disajikan dan bagaimana notifikasi opsional yang didukung diterima.',
      ],
      [
        'Account menu → My account → Preferences',
        'Menu akun → Akun saya → Preferensi',
      ],
      [
        section(
          'presentation',
          [
            'Choose the presentation you need',
            'Pilih tampilan yang Anda butuhkan',
          ],
          'concepts',
          [
            [
              ['Appearance', 'Tampilan'],
              [
                'Light, Dark and System change the interface, not application data. System follows the device appearance.',
                'Light, Dark, dan System mengubah antarmuka, bukan data aplikasi. System mengikuti tampilan perangkat.',
              ],
            ],
            [
              ['Language', 'Bahasa'],
              [
                'Changes interface language where supported. It does not translate names, descriptions or content entered by other users.',
                'Mengubah bahasa antarmuka yang didukung. Tidak menerjemahkan nama, deskripsi, atau konten yang dimasukkan pengguna lain.',
              ],
            ],
            [
              ['Timezone', 'Zona waktu'],
              [
                'Changes displayed date/time and applicable date-filter or export interpretation, not the underlying event instant. A shared deadline may look different on devices using different effective time zones.',
                'Mengubah tampilan tanggal/waktu serta interpretasi filter tanggal atau ekspor yang relevan, bukan waktu asli kejadian. Tenggat yang sama dapat terlihat berbeda pada zona waktu efektif yang berbeda.',
              ],
            ],
          ],
        ),
        section(
          'save-distinction',
          ['Two kinds of changes', 'Dua jenis perubahan'],
          'choices',
          [
            [
              [
                'Appearance, language and time zone',
                'Tampilan, bahasa, dan zona waktu',
              ],
              [
                'Review the unsaved indicator, then Save preferences or Discard. A locked setting is managed by the application; it cannot be overridden here.',
                'Tinjau indikator perubahan belum tersimpan, lalu Simpan preferensi atau Batalkan. Pengaturan terkunci dikelola aplikasi dan tidak dapat diubah dari sini.',
              ],
            ],
            [
              ['Notification controls', 'Kontrol notifikasi'],
              [
                'Device Push and available category switches apply independently when accepted. They are not saved through the appearance preference dock. See Notifications and presence for the difference between device consent and account category choices.',
                'Push perangkat dan pilihan kategori yang tersedia berlaku secara terpisah saat diterima. Keduanya tidak disimpan melalui panel penyimpanan tampilan. Lihat Notifikasi dan status kehadiran untuk perbedaan izin perangkat dan pilihan kategori akun.',
              ],
            ],
          ],
        ),
      ],
      ['notifications', 'profile', 'application-settings'],
    ),
    topic(
      'security',
      'account',
      ShieldCheck,
      ['Secure your account', 'Amankan akun Anda'],
      [
        'Understand sign-in methods, multifactor protection, recovery and the consequences of changing credentials.',
        'Pahami metode masuk, perlindungan multifaktor, pemulihan, serta dampak perubahan kredensial.',
      ],
      [
        'Account menu → My account → Security',
        'Menu akun → Akun saya → Keamanan',
      ],
      [
        section(
          'sign-in-methods',
          [
            'Which security control does what?',
            'Fungsi setiap kontrol keamanan',
          ],
          'concepts',
          [
            [
              ['Password', 'Kata sandi'],
              [
                'Protects local sign-in and may be required for sensitive confirmations. Changing it changes the credential; follow any prompted session or policy requirements.',
                'Melindungi masuk lokal dan dapat diwajibkan untuk konfirmasi sensitif. Mengubahnya mengganti kredensial; ikuti persyaratan sesi atau kebijakan yang ditampilkan.',
              ],
            ],
            [
              ['Passkey', 'Passkey'],
              [
                'A device-supported credential that can provide an alternative sign-in method or a required factor if policy and account state specify that. Enrol only a trusted device; availability depends on the application and browser.',
                'Kredensial yang didukung perangkat untuk metode masuk alternatif atau faktor wajib sesuai kebijakan dan status akun. Daftarkan hanya perangkat tepercaya; ketersediaannya bergantung pada aplikasi dan browser.',
              ],
            ],
            [
              ['Authenticator and MFA', 'Autentikator dan MFA'],
              [
                'Authenticator generates a time-based verification code. Multi-factor authentication protects access using required additional identity checks. A required factor must remain available.',
                'Autentikator menghasilkan kode verifikasi berbasis waktu. Autentikasi multifaktor melindungi akses dengan pemeriksaan identitas tambahan yang diwajibkan. Faktor wajib harus tetap tersedia.',
              ],
            ],
            [
              ['Recovery codes', 'Kode pemulihan'],
              [
                'Single-use backup codes for an eligible authenticator recovery flow. They are not reusable passwords. Store the codes securely; available code actions require identity verification.',
                'Kode cadangan sekali pakai untuk alur pemulihan autentikator yang memenuhi syarat. Bukan kata sandi yang dapat digunakan ulang. Simpan dengan aman; tindakan kode yang tersedia memerlukan verifikasi identitas.',
              ],
            ],
          ],
        ),
        section(
          'security-scenarios',
          ['If your situation changes', 'Jika situasi Anda berubah'],
          'choices',
          [
            [
              ['New trusted device', 'Perangkat tepercaya baru'],
              [
                'Review the current methods before enrolling a passkey or authenticator. Do not remove the last eligible method. Securely save recovery codes before completing authenticator setup.',
                'Tinjau metode saat ini sebelum mendaftarkan passkey atau autentikator. Jangan hapus metode terakhir yang memenuhi syarat. Simpan kode pemulihan dengan aman sebelum menyelesaikan pengaturan autentikator.',
              ],
            ],
            [
              [
                'Lost a device or suspect access',
                'Perangkat hilang atau akses mencurigakan',
              ],
              [
                'Review active sessions. Sign out other devices if offered and confirm your identity; your current device remains signed in. Secure your available credentials and reach authorized support if a required factor is unavailable.',
                'Tinjau sesi aktif. Keluar dari perangkat lain jika tersedia dan konfirmasikan identitas; perangkat saat ini tetap masuk. Amankan kredensial yang tersedia dan hubungi bantuan berwenang jika faktor wajib tidak dapat digunakan.',
              ],
            ],
          ],
        ),
        section(
          'security-warning',
          ['Keep verification private', 'Jaga verifikasi tetap privat'],
          'impact',
          [
            [
              [
                'A security notice is not a request for secrets',
                'Notifikasi keamanan bukan permintaan rahasia',
              ],
              [
                'Review the event in Security; do not send passwords, passkey verification details, QR secrets or recovery codes to an administrator or support contact.',
                'Tinjau peristiwa di Keamanan; jangan kirim kata sandi, detail verifikasi passkey, rahasia QR, atau kode pemulihan kepada administrator atau bantuan.',
              ],
            ],
          ],
        ),
      ],
      ['notifications', 'profile', 'users', 'authentication-settings'],
    ),
    topic(
      'notifications',
      'account',
      Bell,
      ['Notifications and presence', 'Notifikasi dan status kehadiran'],
      [
        'Understand which alerts are always available, which delivery is optional, and what presence can actually tell you.',
        'Pahami notifikasi yang selalu tersedia, pengiriman opsional, dan arti status kehadiran.',
      ],
      [
        'Top bar → Notifications · My account → Preferences → Notifications',
        'Bilah atas → Notifikasi · Akun saya → Preferensi → Notifikasi',
      ],
      [
        section(
          'notification-channels',
          [
            'One account, different delivery channels',
            'Satu akun, beberapa cara pengiriman',
          ],
          'concepts',
          [
            [
              ['In-app inbox', 'Kotak masuk aplikasi'],
              [
                'Use the top-bar bell to inspect unread notices. Click a row to open its currently authorized destination or download an eligible file; opening an available action marks the notice as read. The subject, action and expiry are shown when available. In-app account-security notices remain available even when Push is off.',
                'Gunakan lonceng pada bilah atas untuk melihat notifikasi belum dibaca. Klik baris untuk membuka tujuan yang masih diizinkan atau mengunduh berkas yang memenuhi syarat; tindakan yang berhasil dibuka menandai notifikasi telah dibaca. Informasi subjek, tindakan, dan masa berlaku ditampilkan jika tersedia. Notifikasi keamanan akun di aplikasi tetap tersedia meskipun Push nonaktif.',
              ],
            ],
            [
              ['Push notifications', 'Notifikasi Push'],
              [
                'Optional browser/device alerts while eligible and signed in. Enable from the bell when offered or in My account → Preferences. Disable there; the setting concerns this device, not every device you own. The browser displays the alert category, not private titles, names, filenames or message content. Click it to review the corresponding category inside the signed-in application.',
                'Peringatan opsional browser/perangkat saat memenuhi syarat dan masuk. Aktifkan dari lonceng jika tersedia atau melalui Akun saya → Preferensi. Nonaktifkan di sana; pengaturan berlaku untuk perangkat ini, bukan seluruh perangkat Anda. Browser menampilkan kategori notifikasi, bukan judul privat, nama, nama berkas, atau isi pesan. Klik untuk meninjau kategori tersebut di aplikasi setelah masuk.',
              ],
            ],
            [
              ['Required email', 'Email wajib'],
              [
                'Security, verification and recovery transactional emails are independent of optional Push choices. Turning off browser alerts does not turn off these required emails.',
                'Email transaksional keamanan, verifikasi, dan pemulihan terpisah dari pilihan Push opsional. Menonaktifkan notifikasi browser tidak mematikan email wajib tersebut.',
              ],
            ],
          ],
        ),
        section(
          'delivery-categories',
          ['Choose the alerts that matter', 'Pilih notifikasi yang relevan'],
          'choices',
          [
            [
              ['Account & Security', 'Akun & keamanan'],
              [
                'The in-app category is required. Eligible security Push follows the device opt-in, without a separate account-security switch. Review unexpected security activity in Security.',
                'Kategori dalam aplikasi bersifat wajib. Push keamanan yang memenuhi syarat mengikuti izin perangkat, tanpa switch kategori keamanan terpisah. Tinjau aktivitas keamanan yang tidak dikenal di Keamanan.',
              ],
            ],
            [
              ['Export & job updates', 'Pembaruan ekspor & proses'],
              [
                'When available for permitted Activity/Audit and Announcement readers exports, the category provides an in-app notice when your export is ready. In-app delivery is required. Eligible export browser Push follows the device opt-in; required export-ready notifications cannot be turned off. A ready notice identifies the source feature and file format when currently authorized; it does not bypass download access or expiry.',
                'Jika tersedia untuk ekspor Aktivitas/Audit dan pembaca Pengumuman berizin, kategori memberi notifikasi dalam aplikasi ketika ekspor Anda siap. Pengiriman dalam aplikasi bersifat wajib. Push ekspor yang memenuhi syarat mengikuti izin perangkat; notifikasi ekspor siap yang wajib tidak dapat dimatikan. Notifikasi siap mengidentifikasi feature sumber dan format berkas ketika masih diizinkan; notifikasi tidak melewati izin unduh atau masa berlaku.',
              ],
            ],
            ...(addons?.announcementsRead
              ? ([
                  [
                    ['Announcements', 'Pengumuman'],
                    [
                      'Published items are visible in the authorized feed. A publisher can request a recipient notification for that publication. While the Portal is focused, an eligible new publication can show a short in-app alert with its authorized title. In the background, the system instead attempts Web Push for eligible enrolled browsers. Browser delivery defaults on without a saved choice, respects saved OFF values and requires application policy. Display depends on the browser and operating system.',
                      'Pengumuman terbit terlihat pada feed berizin. Penerbit dapat meminta notifikasi penerima untuk publikasi tersebut. Saat Portal fokus, publikasi baru yang memenuhi syarat dapat menampilkan peringatan singkat dalam aplikasi beserta judul yang diizinkan. Di latar belakang, sistem mencoba mengirim Web Push ke browser aktif yang memenuhi syarat. Pengiriman browser aktif secara default jika belum ada pilihan tersimpan, menghormati pilihan OFF dan memerlukan kebijakan aplikasi. Tampilan notifikasi bergantung pada browser dan sistem operasi.',
                    ],
                  ],
                ] as Entry[])
              : []),
            ...(addons?.chatRead
              ? ([
                  [
                    ['Chat', 'Chat'],
                    [
                      'Chat unread appears in the launcher and conversation list, not the general notification bell. While focused, a new message in another room can show an in-app alert; a visible room shows the message itself. Background Web Push requires an eligible enrolled browser, application policy and consent; it defaults on without a saved choice, and saved OFF remains OFF. The alert never includes message text.',
                      'Pesan Chat belum dibaca muncul pada peluncur dan daftar percakapan, bukan lonceng notifikasi umum. Saat fokus, pesan baru di ruang lain dapat menampilkan peringatan dalam aplikasi; ruang yang terlihat menampilkan pesannya sendiri. Web Push di latar belakang memerlukan browser aktif yang memenuhi syarat, kebijakan aplikasi, dan persetujuan; aktif secara default tanpa pilihan tersimpan, dan pilihan OFF tetap OFF. Isi pesan tidak disertakan.',
                    ],
                  ],
                ] as Entry[])
              : []),
            ...(addons?.announcementsRead || addons?.chatRead
              ? ([
                  [
                    ['Avoid duplicate alerts', 'Hindari peringatan ganda'],
                    [
                      'For these optional alerts, the same notice uses one winning route in a browser session. Other separately enrolled devices may still receive their own eligible alerts. If focus or connectivity changes, check the unread list rather than expecting an old alert to reappear.',
                      'Untuk peringatan opsional ini, notifikasi yang sama memakai satu jalur terpilih dalam satu sesi browser. Perangkat lain yang diaktifkan secara terpisah masih dapat menerima peringatan sesuai izin. Jika fokus atau koneksi berubah, periksa daftar belum dibaca, bukan menunggu peringatan lama muncul kembali.',
                    ],
                  ],
                ] as Entry[])
              : []),
            [
              ['Try this device', 'Uji perangkat ini'],
              [
                'Preferences separates required in-app alerts from optional browser categories. When this device is enabled, use Send test notification. Provider acceptance is not proof of display; check your device notifications. If alerts are blocked, allow them in browser settings if you choose. Unsupported controls stay hidden.',
                'Preferensi memisahkan notifikasi wajib dalam aplikasi dari kategori browser opsional. Saat perangkat aktif, gunakan Kirim notifikasi uji coba. Penerimaan layanan bukan bukti notifikasi telah tampil; periksa notifikasi perangkat. Jika diblokir, izinkan melalui pengaturan browser jika Anda memilih. Kontrol yang tidak didukung disembunyikan.',
              ],
            ],
          ],
        ),
        section(
          'presence',
          [
            'Presence is a signal, not a promise',
            'Kehadiran adalah sinyal, bukan jaminan',
          ],
          'impact',
          [
            [
              ['Online, idle, offline', 'Online, idle, offline'],
              [
                'Where shown, presence reflects recent connection or application activity. Idle can indicate the app is not focused; offline or unknown may reflect lost connectivity. It is not an attendance record, identity proof, or evidence that work has been completed.',
                'Jika ditampilkan, status kehadiran mencerminkan koneksi atau aktivitas aplikasi terbaru. Idle dapat berarti aplikasi tidak sedang difokuskan; offline atau tidak diketahui dapat menunjukkan koneksi terputus. Ini bukan absensi, bukti identitas, atau bukti pekerjaan selesai.',
              ],
            ],
          ],
        ),
      ],
      ['preferences', 'security', 'logs', 'install'],
    ),
    topic(
      'workspace',
      'management',
      Users,
      ['Work in a team workspace', 'Bekerja di ruang kerja tim'],
      [
        'A team workspace is a distinct access context: membership opens a team, roles delimit the actions, and your current team delimits the data.',
        'Ruang kerja tim adalah konteks akses tersendiri: keanggotaan membuka tim, peran membatasi tindakan, dan tim aktif membatasi data.',
      ],
      [
        'Workspace selector → Available team → Workspace navigation',
        'Pemilih ruang kerja → Tim tersedia → Navigasi ruang kerja',
      ],
      [
        section(
          'workspace-boundaries',
          [
            'Membership, role, administrator: three different things',
            'Anggota, peran, administrator: tiga hal berbeda',
          ],
          'concepts',
          [
            [
              ['Membership', 'Keanggotaan'],
              [
                'An active membership connects an account to a team. It does not automatically grant every action or access to another team.',
                'Keanggotaan aktif menghubungkan akun ke tim. Tidak otomatis memberi seluruh tindakan atau akses ke tim lain.',
              ],
            ],
            [
              ['Team role', 'Peran tim'],
              [
                'An assigned team role defines the permitted actions within that team. Definitions are maintained by authorized application administrators, not by ordinary membership.',
                'Peran tim yang diberikan menentukan tindakan berizin dalam tim itu. Definisi dikelola administrator aplikasi berwenang, bukan anggota biasa.',
              ],
            ],
            [
              ['Team administrator', 'Administrator tim'],
              [
                'A protected administration designation, separate from an ordinary team role. Eligible administrators manage members and invitations within their team; application administration is not automatically granted.',
                'Penanda administrasi terlindungi, terpisah dari peran tim biasa. Administrator yang memenuhi syarat mengelola anggota dan undangan dalam timnya; administrasi aplikasi tidak otomatis diberikan.',
              ],
            ],
          ],
        ),
        section(
          'workspace-example',
          [
            'Example: your account belongs to two teams',
            'Contoh: akun Anda tergabung pada dua tim',
          ],
          'choices',
          [
            [
              ['Switch the current context', 'Ganti konteks aktif'],
              [
                'Use the workspace selector to work in the intended team. A permission in one team’s role does not transfer to the other. If you are eligible for Admin Console, that is a separate context rather than another team.',
                'Gunakan pemilih ruang kerja untuk bekerja di tim yang dituju. Izin peran suatu tim tidak berpindah ke tim lain. Jika Anda berhak masuk Konsol Admin, itu adalah konteks terpisah, bukan tim lain.',
              ],
            ],
            [
              ['Inspect the current team', 'Periksa tim aktif'],
              [
                'Use only the available team pages and tools. Member, invitation, Activity, Audit or Analytics information is scoped to your current team and the respective permission.',
                'Gunakan hanya halaman dan alat tim yang tersedia. Informasi anggota, undangan, Aktivitas, Audit, atau Analitik dibatasi tim aktif dan izin terkait.',
              ],
            ],
          ],
        ),
        section(
          'workspace-impact',
          [
            'When membership or roles change',
            'Saat keanggotaan atau peran berubah',
          ],
          'impact',
          [
            [
              [
                'Re-enter the permitted context',
                'Masuk kembali ke konteks berizin',
              ],
              [
                'Revocation or team archive can remove or close access while a session is active. A previously open tab or bookmarked URL does not retain the permission. Use the still-available workspace or contact an authorized administrator.',
                'Pencabutan atau pengarsipan tim dapat menghilangkan akses saat sesi aktif. Tab yang sebelumnya terbuka atau URL tersimpan tidak mempertahankan izin tersebut. Gunakan ruang kerja yang masih tersedia atau hubungi administrator berwenang.',
              ],
            ],
          ],
        ),
      ],
      ['access', 'roles', 'teams', 'notifications'],
    ),
    topic(
      'users',
      'management',
      UserRoundCog,
      ['Manage user accounts', 'Kelola akun pengguna'],
      [
        'The account directory is for identity and application access administration, not a substitute for assigning a person to a team.',
        'Direktori akun digunakan untuk administrasi identitas dan akses aplikasi, bukan pengganti penetapan seseorang ke tim.',
      ],
      has('users.invitations.manage')
        ? [
            'Admin Console → Users → Directory / Invitations',
            'Konsol Admin → Pengguna → Direktori / Undangan',
          ]
        : [
            'Admin Console → Users → Directory',
            'Konsol Admin → Pengguna → Direktori',
          ],
      [
        section(
          'user-choices',
          [
            'Choose the action by your intention',
            'Pilih tindakan menurut tujuan',
          ],
          'choices',
          [
            [
              ['Inspect a registered account', 'Periksa akun terdaftar'],
              [
                'In Directory, find the account and open its row. Review identity, status, assigned access and eligible security information before using any shortcut.',
                'Di Direktori, temukan akun dan buka barisnya. Tinjau identitas, status, akses yang ditetapkan, dan informasi keamanan yang diizinkan sebelum menggunakan pintasan.',
              ],
            ],
            [
              ['Change access', 'Ubah akses'],
              [
                'Use Assign access from the record action menu when offered. It changes eligible role assignments rather than the role definitions themselves. Review the exact account and final assignments before verifying the change; protected or out-of-authority accounts cannot be modified by ordinary actions.',
                'Gunakan Tetapkan akses dari menu tindakan catatan jika tersedia. Ini mengubah penetapan peran yang memenuhi syarat, bukan definisi perannya. Tinjau akun serta penetapan akhir sebelum memverifikasi perubahan; akun terlindungi atau di luar kewenangan tidak dapat diubah dengan tindakan biasa.',
              ],
            ],
            [
              ['Invite someone', 'Undang seseorang'],
              teams
                ? [
                    'Open Invitations and choose the appropriate application or permitted team context. A personal invitation is a conditional offer, not an immediate grant; check recipient, delivery method, expiry and status.',
                    'Buka Undangan dan pilih konteks aplikasi atau tim yang diizinkan. Undangan pribadi adalah penawaran bersyarat, bukan izin langsung; periksa penerima, metode pengiriman, masa berlaku, dan status.',
                  ]
                : [
                    'Open Invitations. A personal invitation is a conditional offer, not an immediate grant; check recipient, delivery method, expiry and status.',
                    'Buka Undangan. Undangan pribadi adalah penawaran bersyarat, bukan izin langsung; periksa penerima, metode pengiriman, masa berlaku, dan status.',
                  ],
            ],
          ],
        ),
        section(
          'account-impact',
          [
            'Account actions and their consequences',
            'Tindakan akun dan konsekuensinya',
          ],
          'impact',
          [
            [
              [
                'Revoke sessions versus deactivate',
                'Cabut sesi dibanding nonaktifkan akun',
              ],
              [
                'Revoking sessions signs the target out of current sessions; it is not account deactivation. Deactivation prevents sign-in and revokes current sessions. Review the change and provide the required reason and verification.',
                'Mencabut sesi mengeluarkan target dari sesi aktif; bukan menonaktifkan akun. Penonaktifan mencegah masuk dan mencabut sesi aktif. Tinjau perubahan dan berikan alasan serta verifikasi yang diwajibkan.',
              ],
            ],
            [
              [
                'Security recovery is a targeted exception',
                'Pemulihan keamanan adalah tindakan pengecualian',
              ],
              [
                'If the exact recovery permission and eligibility allow it, Reset authenticator removes the enrolled authenticator and its recovery codes while keeping the retained passkey required; Remove passkeys removes all registered passkeys while keeping the enrolled authenticator required. Both end target sessions and notify the target. Provide a reason and confirm your own password; never ask for the target’s secrets.',
                'Jika izin pemulihan yang tepat dan kelayakan memungkinkan, Reset autentikator menghapus autentikator terdaftar serta kode pemulihannya sambil mempertahankan passkey yang wajib; Hapus passkey menghapus semua passkey terdaftar sambil mempertahankan autentikator wajib. Keduanya mengakhiri sesi target dan memberi notifikasi. Berikan alasan serta konfirmasi kata sandi Anda sendiri; jangan meminta rahasia target.',
              ],
            ],
          ],
        ),
        section(
          'user-review',
          ['Review before committing', 'Tinjau sebelum menyimpan'],
          'steps',
          [
            [
              [
                'Check the record and intended scope',
                'Periksa catatan dan cakupan tujuan',
              ],
              [
                'Use the displayed record information, eligible action and impact review. If the record changes during approval, reload the latest information instead of repeating the old action.',
                'Gunakan informasi catatan, tindakan yang memenuhi syarat, dan tinjauan dampak. Jika catatan berubah selama persetujuan, muat ulang informasi terbaru daripada mengulang tindakan lama.',
              ],
            ],
            [
              [
                'Keep exported information private',
                'Jaga informasi ekspor tetap privat',
              ],
              [
                'When Columns or Export are offered, choose only the necessary information; exported user records remain sensitive outside Portal.',
                'Jika Kolom atau Ekspor tersedia, pilih hanya informasi yang diperlukan; catatan pengguna hasil ekspor tetap sensitif di luar Portal.',
              ],
            ],
          ],
        ),
      ],
      ['roles', 'teams', 'security', 'access', 'logs'],
    ),
    topic(
      'teams',
      'management',
      Users,
      ['Manage teams and membership', 'Kelola tim dan keanggotaan'],
      [
        'Maintain workspace boundaries, select eligible people, and understand how membership, invitations and archive affect ongoing work.',
        'Kelola batas ruang kerja, pilih orang yang memenuhi syarat, dan pahami dampak keanggotaan, undangan, serta arsip terhadap pekerjaan.',
      ],
      teamRoles
        ? [
            'Admin Console → Teams → Team details; related definitions in Roles → Team roles',
            'Konsol Admin → Tim → Detail tim; definisi terkait di Peran → Peran tim',
          ]
        : [
            'Admin Console → Teams → Team details',
            'Konsol Admin → Tim → Detail tim',
          ],
      [
        section(
          'team-map',
          [
            'Team details is the operational workspace',
            'Detail tim adalah ruang pengelolaan operasional',
          ],
          'concepts',
          [
            [
              ['Members', 'Anggota'],
              [
                'Review membership and assigned team roles. Assign member serves an eligible registered account; designate a team administrator only with the required authority. The last effective administrator is protected.',
                'Tinjau keanggotaan dan peran tim yang ditetapkan. Tetapkan anggota untuk akun terdaftar yang memenuhi syarat; tunjuk administrator tim hanya dengan kewenangan yang diperlukan. Administrator efektif terakhir dilindungi.',
              ],
            ],
            [
              [
                'Invitations and access requests',
                'Undangan dan permintaan akses',
              ],
              [
                'Invitations offers an access path; Access requests reviews a person’s request for this workspace. Neither is the same as direct member assignment. Review scope, eligibility, expiry and any required reason.',
                'Undangan menawarkan jalur akses; Permintaan akses meninjau pengajuan seseorang untuk ruang kerja ini. Keduanya berbeda dari penetapan anggota langsung. Tinjau cakupan, kelayakan, masa berlaku, dan alasan yang diperlukan.',
              ],
            ],
            [
              ['Activity and Audit', 'Aktivitas dan Audit'],
              [
                'Each tab has its own required permissions, including appropriate detail and export permissions. The history describes this team, not other teams or all application activity.',
                'Setiap tab memiliki izin tersendiri, termasuk izin detail dan ekspor yang sesuai. Riwayat menggambarkan tim ini, bukan tim lain atau seluruh aktivitas aplikasi.',
              ],
            ],
          ],
        ),
        section(
          'join-choice',
          ['Choose how someone joins', 'Pilih cara seseorang bergabung'],
          'choices',
          [
            [
              ['Known registered account', 'Akun terdaftar yang sudah dikenal'],
              [
                'Assign directly if authorized, or use a personal invitation if an acceptance step is desired. Review the available role assignment before acting.',
                'Tetapkan secara langsung jika berwenang, atau gunakan undangan pribadi jika langkah penerimaan diinginkan. Tinjau penetapan peran yang tersedia sebelum bertindak.',
              ],
            ],
            [
              [
                'A group of eligible recipients',
                'Sekelompok penerima yang memenuhi syarat',
              ],
              [
                'A join code can enforce expiry, join limit and verified-email conditions. Match all (AND) requires all selected conditions; Match any (OR) permits at least one. Test against intended conditions where offered. Do not distribute overly broad codes.',
                'Kode bergabung dapat memberlakukan masa berlaku, batas penggunaan dan syarat email terverifikasi. Cocok semua (AND) mewajibkan seluruh kondisi terpilih; Cocok salah satu (OR) memperbolehkan setidaknya satu. Uji kondisi yang dituju jika tersedia. Jangan sebarkan kode yang terlalu luas.',
              ],
            ],
          ],
        ),
        section(
          'team-lifecycle',
          ['Lifecycle and impact', 'Siklus tim dan dampaknya'],
          'impact',
          [
            [
              [
                'Archive is not just a visual label',
                'Arsip bukan sekadar label tampilan',
              ],
              [
                'Archive ends availability of the active workspace and affects members’ access; review its impact before confirmation. Restore is a separate, permission-controlled action, not automatic recovery of all prior access or expired invitations.',
                'Arsip mengakhiri ketersediaan ruang kerja aktif dan berdampak pada akses anggota; tinjau dampaknya sebelum konfirmasi. Pulihkan adalah tindakan terpisah dengan izin, bukan pemulihan otomatis seluruh akses sebelumnya atau undangan kedaluwarsa.',
              ],
            ],
            [
              [
                'Where to change what a role means',
                'Tempat mengubah arti sebuah peran',
              ],
              [
                'Manage team membership here and team role definitions in the centralized Roles module if authorized. Saving a role definition may affect many existing members; an assignment affects the selected member.',
                'Kelola keanggotaan di sini dan definisi peran tim di modul Peran terpusat jika berwenang. Menyimpan definisi peran dapat memengaruhi banyak anggota; penetapan memengaruhi anggota terpilih.',
              ],
            ],
          ],
        ),
      ],
      ['workspace', 'roles', 'users', 'access', 'logs'],
    ),
    topic(
      'roles',
      'management',
      Shield,
      teams
        ? ['Define roles and permissions', 'Tentukan peran dan izin']
        : ['Define application roles', 'Tentukan peran aplikasi'],
      [
        'A role describes a reusable set of permitted actions. Its scope and assignments determine who is affected when it changes.',
        'Peran adalah kumpulan tindakan berizin yang dapat digunakan kembali. Cakupan dan penetapannya menentukan siapa yang terdampak ketika diubah.',
      ],
      appRoles && teamRoles
        ? [
            'Admin Console → Roles → Application / Team roles',
            'Konsol Admin → Peran → Aplikasi / Peran tim',
          ]
        : appRoles
          ? [
              'Admin Console → Roles → Application',
              'Konsol Admin → Peran → Aplikasi',
            ]
          : [
              'Admin Console → Roles → Team roles',
              'Konsol Admin → Peran → Peran tim',
            ],
      [
        section(
          'role-model',
          [
            'Separate the definition from the grant',
            'Pisahkan definisi dari pemberian akses',
          ],
          'concepts',
          [
            ...(appRoles
              ? [
                  [
                    ['Application role', 'Peran aplikasi'],
                    [
                      'An application-wide role refers to registered application permissions. It is distinct from the user’s role assignment and does not make every module available.',
                      'Peran aplikasi mengacu pada izin aplikasi yang terdaftar. Berbeda dari penetapan peran kepada pengguna dan tidak membuat seluruh modul tersedia.',
                    ],
                  ] as Entry,
                ]
              : []),
            ...(teamRoles
              ? [
                  [
                    ['Team role', 'Peran tim'],
                    [
                      'A role definition belongs to exactly one selected team. Team roles are edited centrally, then assigned within that team. A similarly named role in another team is a different definition.',
                      'Definisi peran terkait tepat satu tim terpilih. Peran tim diedit secara terpusat, lalu ditetapkan di tim itu. Peran bernama sama pada tim lain adalah definisi berbeda.',
                    ],
                  ] as Entry,
                ]
              : []),
            [
              ['Permission catalogue', 'Katalog izin'],
              [
                'Permissions define registered actions. Review prerequisites and only delegate permissions you are authorized to grant. Multiple eligible role assignments can combine permissions; hiding a navigation item does not revoke a permission.',
                'Izin menentukan tindakan yang terdaftar. Tinjau prasyarat dan delegasikan hanya izin yang berwenang Anda berikan. Beberapa penetapan peran yang memenuhi syarat dapat menggabungkan izin; menyembunyikan navigasi tidak mencabut izin.',
              ],
            ],
          ],
        ),
        section(
          'role-review',
          ['A role review before saving', 'Tinjauan peran sebelum menyimpan'],
          'steps',
          [
            [
              [
                'Select scope and inspect assignments',
                'Pilih cakupan dan tinjau penetapan',
              ],
              [
                'Open the relevant role tab and details. Use View assignments where offered to determine who is already assigned. If editing, the existing role scope is fixed; check it before changing permissions.',
                'Buka tab peran yang relevan dan detailnya. Gunakan Lihat penetapan jika tersedia untuk mengetahui siapa yang sudah ditetapkan. Saat edit, cakupan peran yang ada terkunci; periksa sebelum mengubah izin.',
              ],
            ],
            [
              [
                'Review actual permission changes',
                'Tinjau perubahan izin sebenarnya',
              ],
              [
                'If authorized to create or edit, select required permissions and review the added and removed actions before committing. Saving the definition does not assign it to a new account.',
                'Jika berwenang membuat atau mengedit, pilih izin yang diperlukan dan tinjau tindakan yang ditambah/dihapus sebelum menyimpan. Menyimpan definisi tidak menetapkannya ke akun baru.',
              ],
            ],
          ],
        ),
        section(
          'role-impact',
          ['Understand the blast radius', 'Pahami jangkauan dampaknya'],
          'impact',
          [
            [
              ['Edit versus duplicate', 'Edit dibanding duplikasi'],
              [
                'Editing an assigned definition changes effective permissions for affected accounts and can refresh or restrict their active access. Duplicate creates a draft copy of definition/permissions, not assignments; review and save it separately.',
                'Mengedit definisi yang telah ditetapkan mengubah izin efektif akun terdampak dan dapat menyegarkan atau membatasi akses aktif. Duplikasi membuat draf salinan definisi/izin, bukan penetapan; tinjau dan simpan terpisah.',
              ],
            ],
            [
              ['Archive versus restore', 'Arsip dibanding pulihkan'],
              [
                'An archived role becomes unavailable for assignment and affected access may be revoked. Restoring the definition does not automatically restore previous assignments. Protected system roles cannot be handled like ordinary roles.',
                'Peran diarsipkan tidak dapat ditetapkan dan akses terdampak dapat dicabut. Memulihkan definisi tidak otomatis mengembalikan penetapan sebelumnya. Peran sistem terlindungi tidak dapat diperlakukan seperti peran biasa.',
              ],
            ],
          ],
        ),
      ],
      ['modules', 'users', 'teams', 'workspace', 'logs'],
    ),
    topic(
      'modules',
      'management',
      Boxes,
      ['Understand modules and navigation', 'Pahami modul dan navigasi'],
      [
        'The module catalogue tells you which registered product features exist; navigation organizes their entry points, not their authorization.',
        'Katalog modul memberi tahu fitur produk terdaftar yang tersedia; navigasi mengatur titik masuknya, bukan otorisasinya.',
      ],
      [
        'Admin Console → Modules → Module details / Navigation organizer',
        'Konsol Admin → Modul → Detail modul / Pengatur navigasi',
      ],
      [
        section(
          'module-distinctions',
          ['Three layers of availability', 'Tiga lapisan ketersediaan'],
          'concepts',
          [
            [
              ['Registered scope', 'Cakupan terdaftar'],
              [
                'Scope and associated permissions are defined by the application. The module detail describes them; this page does not change that scope or the permission catalogue.',
                'Cakupan dan izin terkait ditentukan oleh aplikasi. Detail modul menjelaskannya; halaman ini tidak mengubah cakupan atau katalog izin.',
              ],
            ],
            [
              ['Availability', 'Ketersediaan'],
              [
                'Available or unavailable tells you whether the feature exists in the current product configuration. An unavailable feature is not activated by changing its navigation link.',
                'Tersedia atau tidak tersedia menunjukkan apakah fitur ada pada konfigurasi produk saat ini. Fitur tidak tersedia tidak diaktifkan dengan mengubah tautan navigasinya.',
              ],
            ],
            [
              ['Navigation', 'Navigasi'],
              [
                'The visible menu arrangement is a separate presentation layer. Authorized operators can organize eligible groups and links, while protected entries retain their rules. A shown link is not a grant.',
                'Susunan menu yang terlihat merupakan lapisan tampilan terpisah. Operator berwenang dapat menata grup dan tautan yang memenuhi syarat, sedangkan item terlindungi mengikuti aturannya. Tautan terlihat bukan pemberian izin.',
              ],
            ],
          ],
        ),
        section(
          'module-addons',
          ['Optional add-on lifecycle', 'Siklus hidup add-on opsional'],
          'steps',
          [
            [
              [
                'Activation and access are different',
                'Aktivasi dan akses berbeda',
              ],
              [
                'In Modules, inspect an available add-on, such as Chat or Announcements. Only an operator with its exact activation permission can review a change in module state and verify identity. Enabling an add-on neither assigns roles nor makes all data visible.',
                'Di Modul, periksa add-on yang tersedia, seperti Chat atau Pengumuman. Hanya operator dengan izin aktivasi khusus yang dapat meninjau perubahan status modul dan memverifikasi identitas. Mengaktifkan add-on tidak memberikan peran atau membuka seluruh data.',
              ],
            ],
            [
              ['Configure an enabled add-on', 'Konfigurasi add-on aktif'],
              [
                'Use its Settings shortcut when shown, or Settings → Modules → Chat or Announcements. A disabled or unavailable module has no editable settings. Module configuration has separate view/manage permissions; activation remains in Modules.',
                'Gunakan pintasan Pengaturan jika ditampilkan, atau Pengaturan → Modul → Chat atau Pengumuman. Modul nonaktif atau tidak tersedia tidak memiliki pengaturan yang dapat diedit. Konfigurasi modul memiliki izin lihat/kelola terpisah; aktivasi tetap di Modul.',
              ],
            ],
            [
              ['After disabling', 'Setelah menonaktifkan'],
              [
                'Navigation, dashboard features and communication access are withdrawn according to authorization. Disabling a module is not a request to delete its stored records or silently change role grants.',
                'Navigasi, fitur dasbor, dan akses komunikasi ditarik sesuai otorisasi. Menonaktifkan modul bukan permintaan untuk menghapus catatan tersimpan atau diam-diam mengubah pemberian peran.',
              ],
            ],
          ],
        ),
        section(
          'module-scenario',
          [
            'Example: a menu entry is missing',
            'Contoh: suatu menu tidak muncul',
          ],
          'choices',
          [
            [
              ['Check the module detail', 'Periksa detail modul'],
              [
                'Inspect registered scope and availability first. If the feature is unavailable, do not try to create a replacement route; the application controls feature availability.',
                'Periksa cakupan terdaftar dan ketersediaan dahulu. Jika fitur tidak tersedia, jangan membuat rute pengganti; aplikasi mengendalikan ketersediaan fitur.',
              ],
            ],
            [
              [
                'Check authorization and navigation',
                'Periksa otorisasi dan navigasi',
              ],
              [
                'If a feature is available, compare relevant role permissions and the saved navigation arrangement. Change only the authorized navigation organization when the issue is presentation, or review access through Roles when the issue is permission.',
                'Jika fitur tersedia, bandingkan izin peran terkait dan susunan navigasi tersimpan. Ubah pengaturan navigasi yang diizinkan jika masalahnya tampilan, atau tinjau akses melalui Peran jika masalahnya izin.',
              ],
            ],
          ],
        ),
      ],
      ['roles', 'navigation', 'users', 'announcements', 'chat'],
    ),
    topic(
      'announcements',
      'management',
      Megaphone,
      ['Announcements', 'Pengumuman'],
      [
        'Read relevant updates, understand their audience, and publish only within your authorized scope.',
        'Baca pembaruan yang relevan, pahami penerimanya, dan terbitkan hanya dalam cakupan yang diizinkan.',
      ],
      addons?.announcementsRead || addons?.announcementsManage
        ? [
            'Dashboard → Announcements → View all / permitted management',
            'Dasbor → Pengumuman → Lihat semua / pengelolaan berizin',
          ]
        : [
            'Settings → Modules → Announcements',
            'Pengaturan → Modul → Pengumuman',
          ],
      [
        ...(addons?.announcementsRead
          ? [
              section(
                'announcement-reader',
                ['Read the feed', 'Baca feed'],
                'steps',
                [
                  [
                    ['Dashboard and feed', 'Dasbor dan feed'],
                    [
                      'Open an announcement from your Dashboard or choose View all to browse the authorized feed. Search its title, and in a team workspace choose the offered audience filter. Dashboard shows at most three current published items; it is not the archive.',
                      'Buka pengumuman dari Dasbor atau pilih Lihat semua untuk menelusuri feed berizin. Cari judulnya, dan di ruang kerja tim pilih filter penerima yang tersedia. Dasbor menampilkan maksimal tiga pengumuman terbit yang masih berlaku; bukan arsip.',
                    ],
                  ],
                  [
                    teams
                      ? ['Global vs team', 'Global vs tim']
                      : ['Global audience', 'Penerima global'],
                    teams
                      ? [
                          'Global updates are visible only to eligible global readers. Team updates require access to the relevant workspace and the announcement permission. If a global and team announcement are both pinned, the global pin appears first; pins can end at a chosen date.',
                          'Pembaruan global hanya terlihat oleh pembaca global yang memenuhi syarat. Pembaruan tim memerlukan akses ruang kerja terkait serta izin pengumuman. Jika pengumuman global dan tim sama-sama disematkan, sematan global muncul dahulu; sematan dapat berakhir pada tanggal tertentu.',
                        ]
                      : [
                          'Announcements in this installation are global and visible only to eligible readers. Pins may be permanent or end at a chosen date.',
                          'Pengumuman di instalasi ini bersifat global dan hanya terlihat oleh pembaca yang memenuhi syarat. Sematan dapat permanen atau berakhir pada tanggal tertentu.',
                        ],
                  ],
                  [
                    ['Unread and expiry', 'Belum dibaca dan kedaluwarsa'],
                    [
                      'An unread indicator follows your own notification record where available. The read count records each eligible reader’s first visible detail open once, not notification delivery or proof of comprehension. Expired or archived items disappear; a notification cannot revive access.',
                      'Indikator belum dibaca mengikuti catatan notifikasi Anda jika tersedia. Jumlah baca mencatat pembukaan detail pertama yang terlihat oleh setiap pembaca berizin satu kali, bukan pengiriman notifikasi atau bukti pemahaman. Item kedaluwarsa atau diarsipkan hilang; notifikasi tidak memulihkan akses.',
                    ],
                  ],
                ],
              ),
            ]
          : []),
        ...(addons?.announcementsManage || addons?.announcementsTeamAdmin
          ? [
              section(
                'announcement-publisher',
                [
                  'Publish within the permitted audience',
                  'Terbitkan dalam cakupan berizin',
                ],
                'steps',
                [
                  [
                    [
                      'Open management if offered',
                      'Buka pengelolaan jika tersedia',
                    ],
                    teamOnly
                      ? [
                          'The sidebar Announcements entry is for management when offered. Team administration is confined to its own team and requires separate announcement grants. Team admin status alone does not grant publishing rights.',
                          'Entri Pengumuman di sidebar adalah untuk pengelolaan jika tersedia. Pengelolaan tim terbatas pada tim sendiri dan memerlukan izin pengumuman terpisah. Status admin tim saja tidak memberikan hak publikasi.',
                        ]
                      : teams
                        ? [
                            'The sidebar Announcements entry is for management, not the reader feed. An authorized application admin may publish globally or to selected eligible teams; team administration is confined to its own team and requires separate announcement grants. Team admin status alone does not grant publishing rights.',
                            'Entri Pengumuman di sidebar adalah untuk pengelolaan, bukan feed pembaca. Admin aplikasi yang berwenang dapat menerbitkan global atau ke tim tertentu yang memenuhi syarat; pengelolaan tim terbatas pada tim sendiri dan memerlukan izin pengumuman terpisah. Status admin tim saja tidak memberikan hak publikasi.',
                          ]
                        : [
                            'The sidebar Announcements entry is for management, not the reader feed. An authorized application admin may publish globally with separate management and publishing grants.',
                            'Entri Pengumuman di sidebar adalah untuk pengelolaan, bukan feed pembaca. Admin aplikasi berwenang dapat menerbitkan global dengan izin pengelolaan dan publikasi terpisah.',
                          ],
                  ],
                  [
                    ['Create and review', 'Buat dan tinjau'],
                    [
                      'Use Create, write the title and safe formatted text, choose the eligible audience and expiry, optionally pin permanently or until a date, then use Save to keep a draft, publish now, or schedule if offered. Review the audience and notification choice, and verify your identity before committing.',
                      'Gunakan Buat, tulis judul dan teks berformat aman, pilih penerima berizin dan masa berlaku, sematkan permanen atau hingga tanggal tertentu jika perlu, lalu gunakan Simpan untuk menyimpan draft, terbitkan sekarang, atau jadwalkan jika tersedia. Tinjau penerima dan pilihan notifikasi, serta verifikasi identitas sebelum menyimpan keputusan.',
                    ],
                  ],
                  [
                    [
                      'Notify recipients is optional',
                      'Beri tahu penerima bersifat opsional',
                    ],
                    [
                      'Notify recipients starts On for each new draft; turn it Off for a silent publication. Existing saved choices are preserved; browser delivery additionally needs application policy and recipient category/device consent. Optional email starts Off and requires configured SMTP, module policy permission, the publisher’s separate email choice, and the recipient’s Account Preferences opt-in. Email is a generic alert; open the app to read the announcement. Publication and alert delivery are separate outcomes.',
                      'Beri tahu penerima dimulai aktif pada setiap draft baru; nonaktifkan untuk publikasi tanpa peringatan. Pilihan yang sudah tersimpan tetap berlaku; pengiriman browser juga memerlukan kebijakan aplikasi dan persetujuan kategori/perangkat penerima. Email opsional berawal nonaktif dan memerlukan SMTP, kebijakan modul, pilihan email terpisah penerbit, serta persetujuan penerima di Preferensi Akun. Email hanya pemberitahuan umum; buka aplikasi untuk membaca pengumuman. Publikasi dan pengiriman peringatan adalah hasil terpisah.',
                    ],
                  ],
                  [
                    ['Schedule and cancel', 'Jadwalkan dan batalkan'],
                    [
                      'Choose a valid future date, local time and timezone; review the UTC equivalent and verify identity. Scheduled announcements remain private until successful publication and expiry starts then. Cancel the schedule before changing content. If a schedule fails, review its current authority and timing before re-scheduling.',
                      'Pilih tanggal mendatang, waktu lokal, dan zona waktu yang valid; tinjau waktu UTC serta verifikasi identitas. Pengumuman terjadwal tetap privat hingga berhasil terbit dan masa berlaku dimulai saat itu. Batalkan jadwal sebelum mengubah isi. Jika jadwal gagal, tinjau otorisasi dan waktunya sebelum menjadwalkan ulang.',
                    ],
                  ],
                  [
                    ['Readers and export', 'Pembaca dan ekspor'],
                    [
                      'Open the announcement in management. Readers, when permitted, shows the name and time of each first recorded open, separate from Delivery. If Export is available, choose CSV or XLSX; the private result identifies the announcement and appears in Notifications until expiry.',
                      'Buka pengumuman di pengelolaan. Pembaca, jika diizinkan, menampilkan nama dan waktu pembukaan pertama yang tercatat, terpisah dari Pengiriman. Jika Ekspor tersedia, pilih CSV atau XLSX; hasil privat mengidentifikasi pengumuman dan muncul di Notifikasi hingga kedaluwarsa.',
                    ],
                  ],
                  [
                    ['Edit or archive', 'Edit atau arsipkan'],
                    [
                      'Use the management list to open a permitted record, edit where offered, or archive it when no longer relevant. A published item locks audience, expiry duration and notification choice; permitted edits do not create a second publication generation or resend notifications. Delivery status does not establish that recipients read the content.',
                      'Gunakan daftar pengelolaan untuk membuka catatan berizin, edit jika tersedia, atau arsipkan saat tidak lagi relevan. Item terbit mengunci penerima, durasi kedaluwarsa dan pilihan notifikasi; edit yang diizinkan tidak membuat generasi publikasi kedua atau mengirim ulang notifikasi. Status pengiriman bukan bukti penerima membaca isi.',
                    ],
                  ],
                ],
              ),
            ]
          : []),
        ...(addons?.announcementsSettings
          ? [
              section(
                'announcement-policy',
                ['Configure the module', 'Konfigurasi modul'],
                'impact',
                [
                  [
                    [
                      'Expiry and archive policy',
                      'Kedaluwarsa dan kebijakan arsip',
                    ],
                    [
                      'In Settings → Modules → Announcements, default expiry starts at 30 days for fresh installations; changing it applies to new drafts, not existing expiry dates. Archive retention starts at 180 days and is stored policy; automated archive purge is not wired yet. Existing installations retain their saved values.',
                      'Di Pengaturan → Modul → Pengumuman, kedaluwarsa bawaan instalasi baru adalah 30 hari; perubahan berlaku untuk draft baru, bukan tanggal lama. Retensi arsip dimulai 180 hari dan merupakan kebijakan tersimpan; pembersihan arsip otomatis belum tersedia. Instalasi lama mempertahankan nilai tersimpan.',
                    ],
                  ],
                  [
                    ['Delivery and activation', 'Pengiriman dan aktivasi'],
                    [
                      'For fresh installations, browser delivery policy defaults On when the transport is available. Existing saved Off values stay Off; enabling the module policy never enrolls a recipient device. Email defaults Off and can be enabled only with configured SMTP; no earlier publication is emailed retroactively. One pin per scope and the three-item dashboard cap are fixed rules. Activation is managed in Modules; saving policy requires separate authority and reviewed identity verification.',
                      'Pada instalasi baru, kebijakan pengiriman browser aktif secara default jika layanan pengiriman tersedia. Pilihan nonaktif yang tersimpan tetap nonaktif; mengaktifkan kebijakan modul tidak mendaftarkan perangkat penerima. Email berawal nonaktif dan hanya dapat diaktifkan dengan SMTP yang dikonfigurasi; pengumuman lama tidak dikirim ulang. Satu sematan per cakupan dan batas tiga item dasbor adalah aturan tetap. Aktivasi dikelola di Modul; menyimpan kebijakan memerlukan otorisasi terpisah dan verifikasi identitas setelah tinjauan.',
                    ],
                  ],
                ],
              ),
            ]
          : []),
      ],
      ['navigation', 'modules', 'notifications', 'workspace'],
    ),
    topic(
      'chat',
      'management',
      MessageSquare,
      ['Chat', 'Chat'],
      teams
        ? [
            'Talk privately or in an available team conversation, keep your workspace clear, and control where alerts arrive.',
            'Bercakap secara privat atau dalam percakapan tim yang tersedia, pahami ruang kerja, dan kendalikan tempat peringatan diterima.',
          ]
        : [
            'Start private direct conversations with eligible accounts, keep your scope clear and control where alerts arrive.',
            'Mulai percakapan langsung privat dengan akun yang memenuhi syarat, pahami cakupan, dan kendalikan tempat peringatan diterima.',
          ],
      addons?.chatRead
        ? [
            'Chat / Quick chat → Conversations',
            'Chat / Chat cepat → Percakapan',
          ]
        : ['Settings → Modules → Chat', 'Pengaturan → Modul → Chat'],
      [
        ...(addons?.chatRead
          ? [
              section(
                'chat-scope',
                teams
                  ? ['Conversations and scope', 'Percakapan dan cakupan']
                  : [
                      'Direct conversations and scope',
                      'Percakapan langsung dan cakupan',
                    ],
                'concepts',
                [
                  [
                    [
                      'Select the right workspace',
                      'Pilih ruang kerja yang tepat',
                    ],
                    teams
                      ? [
                          'Use Chat in an eligible team workspace. Direct messages are private between eligible participants. When the team policy and permissions allow, General is a shared team channel; browse or create other channels where offered. Create a private group or accept an invitation only within the same team. Conversations and their history do not move between workspaces.',
                          'Gunakan Chat di ruang kerja tim yang memenuhi syarat. Pesan langsung bersifat privat bagi peserta berizin. Jika kebijakan dan izin tim memungkinkan, General adalah kanal bersama tim; jelajahi atau buat kanal lain jika tersedia. Buat grup privat atau terima undangan hanya di tim yang sama. Percakapan beserta riwayatnya tidak berpindah antar ruang kerja.',
                        ]
                      : [
                          'Use Chat in the application scope. Start a direct message by choosing an eligible recipient. Group and channel conversations are not available in this version.',
                          'Gunakan Chat dalam cakupan aplikasi. Mulai pesan langsung dengan memilih penerima berizin. Percakapan grup dan channel belum tersedia pada versi ini.',
                        ],
                  ],
                  [
                    ['Quick chat', 'Chat cepat'],
                    [
                      'Use the floating Chat launcher where available to open recent conversations without leaving the page. Large desktop screens can show up to three rooms, narrower desktops two and mobile one. On desktop, the floating launcher opens the conversation list directly; on mobile, Back returns to that list. Minimize preserves the tracked room and draft. Press Escape while focused in an expanded floating room to minimize it; an open dialog or picker closes first. Open full Chat for more room. In Chat page preferences, turn Floating Chat off on this browser to use the topbar Chat shortcut instead. Dismiss a minimized room from the floating tray without discarding its unsent draft while the same admission remains valid; reopen the conversation from recent conversations to continue.',
                      'Gunakan peluncur Chat mengambang jika tersedia untuk membuka percakapan terbaru tanpa meninggalkan halaman. Desktop lebar dapat menampilkan hingga tiga ruang, desktop sempit dua dan mobile satu. Pada desktop, peluncur mengambang membuka daftar percakapan secara langsung; pada mobile, Kembali membuka daftar tersebut. Minimalkan untuk mempertahankan ruang tercatat dan draft. Tekan Esc saat fokus di ruang Chat mengambang untuk meminimalkannya; dialog atau pemilih yang terbuka ditutup lebih dahulu. Buka Chat lengkap untuk ruang lebih luas. Pada preferensi halaman Chat, nonaktifkan Chat mengambang di browser ini untuk memakai pintasan Chat di topbar. Tutup ruang yang diminimalkan dari tray mengambang tanpa membuang draft selama otorisasi yang sama masih berlaku; buka kembali percakapan terbaru untuk melanjutkan.',
                    ],
                  ],
                ],
              ),
              section(
                'chat-message',
                ['Write and manage a message', 'Tulis dan kelola pesan'],
                'steps',
                [
                  [
                    ['Safe text and emoji', 'Teks aman dan emoji'],
                    [
                      'Use the composer, formatting controls and emoji picker. The compact composer has a message-options menu; full Chat offers more controls when space allows. When Markdown is enabled, you can use bold, italic, strike-through, code and quote. Links are clickable only if policy allows. Files, embedded media, raw HTML and automatic link previews are not supported.',
                      'Gunakan kolom pesan, kontrol format, dan pemilih emoji. Kolom pesan ringkas memiliki menu opsi pesan; Chat lengkap menawarkan lebih banyak kontrol jika ruang memungkinkan. Saat Markdown aktif, Anda dapat memakai tebal, miring, coret, kode dan kutipan. Tautan dapat diklik hanya jika kebijakan mengizinkan. Berkas, media tertanam, HTML mentah, dan pratinjau tautan otomatis tidak didukung.',
                    ],
                  ],
                  [
                    ['Send, edit or delete', 'Kirim, edit atau hapus'],
                    [
                      'Both full Chat and Quick chat use Enter to send and Shift+Enter for a new line; composing text and pending sends do not trigger duplicate submission. The message limit and sending rate follow the current policy. If delivery is uncertain, retry the same pending operation rather than opening another room and resending. Edit your own message within the allowed window where offered; edited messages are flagged. Deletion is policy-controlled and leaves a deleted-message indicator instead of restoring original content.',
                      'Chat lengkap dan Chat cepat menggunakan Enter untuk mengirim serta Shift+Enter untuk baris baru; komposisi teks dan pengiriman tertunda tidak memicu pengiriman ganda. Batas pesan dan frekuensi pengiriman mengikuti kebijakan saat ini. Jika pengiriman belum pasti, coba ulang operasi tertunda yang sama, bukan membuka ruang lain dan mengirim ulang. Edit pesan sendiri dalam batas waktu jika ditawarkan; pesan yang diedit memiliki penanda. Penghapusan mengikuti kebijakan dan meninggalkan penanda pesan terhapus, bukan memulihkan isi asli.',
                    ],
                  ],
                ],
              ),
              section(
                'chat-privacy',
                [
                  'Privacy, history and alerts',
                  'Privasi, riwayat dan peringatan',
                ],
                'impact',
                [
                  [
                    ['Access and retention', 'Akses dan retensi'],
                    [
                      'Messages are encrypted at rest, not end-to-end encrypted. Do not send credentials or unnecessary personal data. Current permissions and retention determine which history is available. Leaving a scope or policy changes may end your admission window; rejoining does not restore older history.',
                      'Pesan dienkripsi saat tersimpan, bukan enkripsi end-to-end. Jangan kirim kredensial atau data pribadi yang tidak perlu. Izin serta retensi saat ini menentukan riwayat tersedia. Keluar dari cakupan atau perubahan kebijakan dapat mengakhiri akses; bergabung kembali tidak memulihkan riwayat lama.',
                    ],
                  ],
                  [
                    [
                      'Unread, presence and browser alerts',
                      'Belum dibaca, kehadiran dan peringatan browser',
                    ],
                    [
                      'Unread markers identify conversations that need your attention, not proof the other person read a message. Presence reflects recent eligible connection where available, not guaranteed activity. Chat unread appears in the Chat launcher and conversation list, not the general notification bell. While focused, a new eligible unread message in another room can show a short alert with Open chat; an already visible room shows the message itself. In the background, the system instead attempts Web Push for eligible enrolled browsers. Only one alert route wins for the same notice and browser session; switching focus or losing connection may interrupt an alert, but unread messages remain available without replaying old alerts. Delivery follows module policy, defaults on without a saved browser choice, and respects saved OFF. Alert text never includes message content.',
                      'Penanda belum dibaca menunjukkan percakapan yang perlu diperhatikan, bukan bukti orang lain membaca pesan. Kehadiran mencerminkan koneksi yang memenuhi syarat jika tersedia, bukan jaminan aktivitas. Pesan Chat yang belum dibaca muncul pada peluncur Chat dan daftar percakapan, bukan lonceng notifikasi umum. Saat aplikasi fokus, pesan baru yang memenuhi syarat pada ruang lain dapat menampilkan peringatan singkat dengan Buka chat; ruang yang sudah terlihat menampilkan pesan itu sendiri. Di latar belakang, sistem mencoba mengirim Web Push ke browser aktif yang memenuhi syarat. Hanya satu jalur peringatan yang dipilih untuk notifikasi dan sesi browser yang sama; perubahan fokus atau gangguan koneksi dapat mengganggu peringatan, tetapi pesan belum dibaca tetap tersedia tanpa mengulang peringatan lama. Pengiriman mengikuti kebijakan modul, aktif secara default tanpa pilihan browser tersimpan, dan menghormati OFF. Isi pesan tidak disertakan.',
                    ],
                  ],
                ],
              ),
            ]
          : []),
        ...(addons?.chatSettings
          ? [
              section(
                'chat-policy',
                ['Configure Chat policy', 'Konfigurasi kebijakan Chat'],
                'impact',
                [
                  [
                    ['Limits and formatting', 'Batas dan format'],
                    [
                      'In Settings → Modules → Chat, authorized managers may configure character/rate limits, edit window, author deletion, Markdown, safe clickable links and retention for new messages. Fresh defaults are 4,000 characters, 30 per account and 20 per conversation each minute, 15-minute edit window and 90-day retention, author delete and Markdown On, clickable links Off; existing values are preserved.',
                      'Di Pengaturan → Modul → Chat, pengelola berwenang dapat mengatur batas karakter/frekuensi, waktu edit, penghapusan pengirim, Markdown, tautan aman, dan retensi pesan baru. Bawaan instalasi baru adalah 4.000 karakter, 30 per akun dan 20 per percakapan setiap menit, waktu edit 15 menit dan retensi 90 hari, penghapusan oleh pengirim dan Markdown aktif, tautan dapat diklik nonaktif; nilai lama dipertahankan.',
                    ],
                  ],
                  ...(audience.teamsEnabled
                    ? ([
                        [
                          [
                            'Team channels and private groups',
                            'Channel tim dan grup privat',
                          ],
                          [
                            'When team space settings are available, authorized managers can enable team channels and private groups, limit participants and custom channels, set private groups per creator and invitation expiry, and choose whether new space messages generate alerts. The system-managed General channel is available to eligible members; custom channels require permission, and private groups require explicit invitation acceptance. No cross-team joins. Turning off space-message alerts leaves direct messages unchanged.',
                            'Jika pengaturan ruang tim tersedia, pengelola berwenang dapat mengaktifkan channel tim dan grup privat, membatasi peserta serta channel tambahan, mengatur jumlah grup privat per pembuat dan masa berlaku undangan, serta memilih apakah pesan baru menghasilkan notifikasi. General dikelola sistem untuk anggota berizin; channel tambahan memerlukan izin dan grup privat memerlukan penerimaan undangan secara eksplisit. Tidak ada keanggotaan lintas tim. Menonaktifkan notifikasi ruang tidak mengubah pesan langsung.',
                          ],
                        ],
                      ] as Entry[])
                    : []),
                  [
                    [
                      'Review impact before saving',
                      'Tinjau dampak sebelum menyimpan',
                    ],
                    [
                      'Fresh enabled Chat may allow browser delivery at application level. Browser categories default on without a saved choice, but explicit device enrollment is still required and saved OFF values are preserved. Saving any policy change seals previous admission windows; users may need to rejoin and older history is not restored. Review changes and verify identity. Activation and role grants are separate operations.',
                      'Chat aktif pada instalasi baru dapat mengizinkan pengiriman browser di tingkat aplikasi. Kategori browser aktif secara default tanpa pilihan tersimpan, tetapi perangkat harus diaktifkan secara eksplisit dan pilihan OFF tersimpan tetap dipertahankan. Menyimpan perubahan kebijakan mengakhiri jendela akses sebelumnya; pengguna mungkin perlu bergabung kembali dan riwayat lama tidak dipulihkan. Tinjau perubahan dan verifikasi identitas. Aktivasi serta pemberian peran adalah operasi terpisah.',
                    ],
                  ],
                ],
              ),
            ]
          : []),
      ],
      ['navigation', 'notifications', 'security', 'modules', 'workspace'],
    ),
    topic(
      'logs',
      'system',
      ScrollText,
      ['Activity and Audit Trail', 'Aktivitas dan Jejak Audit'],
      [
        'Use history to understand an operational outcome or investigate a recorded change, not to assume every event is the same kind of evidence.',
        'Gunakan riwayat untuk memahami hasil operasi atau menelusuri perubahan yang tercatat, bukan menganggap semua peristiwa merupakan bukti yang sama.',
      ],
      has('activity.view') && has('audit.view')
        ? [
            'Admin Console → Logs → Activity / Audit Trail',
            'Konsol Admin → Log → Aktivitas / Jejak Audit',
          ]
        : has('activity.view')
          ? [
              'Admin Console → Logs → Activity',
              'Konsol Admin → Log → Aktivitas',
            ]
          : [
              'Admin Console → Logs → Audit Trail',
              'Konsol Admin → Log → Jejak Audit',
            ],
      [
        section(
          'history-choice',
          [
            'Which history answers your question?',
            'Riwayat mana yang menjawab pertanyaan Anda?',
          ],
          'choices',
          [
            ...(has('activity.view')
              ? [
                  [
                    [
                      'Activity: what happened to the operation?',
                      'Aktivitas: apa yang terjadi pada operasi?',
                    ],
                    [
                      'Activity records operational events and outcomes. Use it to trace whether a task was queued, completed, failed or otherwise recorded in its permitted scope.',
                      'Aktivitas mencatat peristiwa operasional dan hasilnya. Gunakan untuk menelusuri apakah tugas diantrekan, selesai, gagal, atau tercatat lainnya dalam cakupan berizin.',
                    ],
                  ] as Entry,
                ]
              : []),
            ...(has('audit.view')
              ? [
                  [
                    [
                      'Audit Trail: what changed and by whom?',
                      'Jejak Audit: apa yang berubah dan oleh siapa?',
                    ],
                    [
                      'Audit history records reviewed administrative and security changes, including eligible detail information. Use it to understand the accountable actor, target and change; not every application action is an audit event.',
                      'Riwayat audit mencatat perubahan administratif dan keamanan yang ditinjau, termasuk informasi detail yang diizinkan. Gunakan untuk memahami pelaku, target, dan perubahan; tidak semua tindakan aplikasi merupakan peristiwa audit.',
                    ],
                  ] as Entry,
                ]
              : []),
            [
              ['Scope and permission', 'Cakupan dan izin'],
              [
                'Use the history tab that appears for your account. Detail and export can require separate authority. Results exclude data outside the permitted scope; absence from your view is not proof that an event never occurred.',
                'Gunakan tab riwayat yang muncul untuk akun Anda. Detail dan ekspor dapat memerlukan kewenangan terpisah. Hasil mengecualikan data di luar cakupan berizin; tidak muncul bukan bukti peristiwa tidak pernah terjadi.',
              ],
            ],
          ],
        ),
        section(
          'history-investigation',
          [
            'Trace a change without losing context',
            'Telusuri perubahan tanpa kehilangan konteks',
          ],
          'steps',
          [
            [
              ['Narrow the history', 'Persempit riwayat'],
              [
                'Choose date range, scope, search and applicable filters. Selecting an available summary filter narrows the table. Supported tab/filter state is shareable through its URL, but visibility is still permission-controlled.',
                'Pilih rentang tanggal, cakupan, pencarian, dan filter yang sesuai. Memilih filter ringkasan yang tersedia mempersempit tabel. Status tab/filter yang didukung dapat dibagikan melalui URL, tetapi visibilitas tetap diatur izin.',
              ],
            ],
            [
              ['Open a relevant row', 'Buka baris yang relevan'],
              [
                'Review the event time, actor, target, module, scope and outcome where shown. Look for the related event across permitted history rather than assuming one success event establishes every resulting condition.',
                'Tinjau waktu, pelaku, target, modul, cakupan, dan hasil peristiwa jika ditampilkan. Cari peristiwa terkait pada riwayat berizin daripada menganggap satu peristiwa berhasil membuktikan seluruh kondisi hasil.',
              ],
            ],
          ],
        ),
        section(
          'history-export',
          ['Export: a separate operation', 'Ekspor: operasi yang terpisah'],
          'impact',
          [
            [
              ['Request, prepare, then download', 'Minta, siapkan, lalu unduh'],
              [
                'Where export is offered and authorized, choose permitted columns and the intended filters before selecting an available CSV or XLSX format. Activity/Audit export is prepared asynchronously; a toast confirms the request, another indicates readiness, and the inbox provides a download until the displayed expiry. Download is checked against your current authority and expiry, not granted by receiving a notification. User-directory export downloads directly when prepared rather than creating an export-ready inbox job. Keep the file in an authorized environment.',
                'Jika ekspor tersedia dan berizin, pilih kolom dan filter yang diperlukan sebelum meminta CSV. Ekspor Aktivitas/Audit disiapkan secara asinkron; tunggu status atau notifikasi siap. Unduhan diperiksa terhadap kewenangan dan masa berlaku saat ini, bukan diberikan oleh notifikasi. Simpan berkas di lingkungan berwenang.',
              ],
            ],
          ],
        ),
      ],
      ['analytics', 'operations-settings', 'notifications', 'roles'],
    ),
    topic(
      'email-delivery',
      'system',
      Mail,
      ['Email Delivery', 'Pengiriman Email'],
      [
        'Review operational email attempts and relay acceptance without tracking recipient behavior.',
        'Tinjau percobaan pengiriman dan penerimaan relay tanpa melacak perilaku penerima.',
      ],
      [
        'Admin Console → Communication → Email Delivery',
        'Konsol Admin → Komunikasi → Pengiriman Email',
      ],
      [
        section(
          'email-delivery-scope',
          ['Understand the delivery record', 'Pahami catatan pengiriman'],
          'concepts',
          [
            [
              ['When it appears', 'Kapan tersedia'],
              [
                'This monitor is shown only when SMTP is configured and your account has the relevant App Admin permission. A temporary transport outage does not remove authorized history. Older emails without tracking are not reconstructed.',
                'Monitor tampil hanya jika SMTP dikonfigurasi dan akun memiliki izin Admin Aplikasi yang sesuai. Gangguan sementara tidak menghapus riwayat yang berizin. Email lama tanpa pelacakan tidak direkonstruksi.',
              ],
            ],
            [
              [
                'Acceptance is not inbox delivery',
                'Penerimaan bukan bukti masuk kotak masuk',
              ],
              [
                'Accepted means the configured relay accepted the message. Needs review means acceptance cannot be established and the system will not blindly repeat it. It does not report opens or clicks.',
                'Diterima berarti relay telah menerima pesan. Perlu ditinjau berarti penerimaan tidak dapat dipastikan dan sistem tidak mengulang secara otomatis. Monitor tidak melacak pembukaan atau klik.',
              ],
            ],
          ],
        ),
        section(
          'email-delivery-review',
          ['Investigate safely', 'Telusuri dengan aman'],
          'steps',
          [
            [
              ['Find the intended email', 'Temukan email terkait'],
              [
                'Filter by source, status, date, or search a subject or full reference. The summary counts all matching retained emails, not only the current page; SMTP acceptance does not mean inbox delivery. Addresses are masked and BCC recipients are excluded from the regular list and counts.',
                'Filter menurut sumber, status, tanggal, atau cari subjek maupun referensi lengkap. Ringkasan menghitung seluruh email tersimpan yang cocok, bukan hanya halaman saat ini; SMTP menerima tidak berarti email masuk kotak masuk. Alamat disamarkan dan penerima BCC tidak termasuk daftar serta jumlah biasa.',
              ],
            ],
            [
              ['Open a detail if authorized', 'Buka detail jika berizin'],
              [
                'Use Details for masked recipients. History lists recorded events newest first, from the original request and queue to processing and the recorded outcome; scroll the history to see older events. If a time was not recorded, it is marked unavailable. Preview shows an authorized redacted version, with private links hidden and access audited. Recipient reveal and private BCC access require separate permission and your current password; the purpose is recorded automatically. Previews and address snapshots expire after 30 days, metadata after 90 days.',
                'Gunakan Detail untuk penerima yang disamarkan. Riwayat menampilkan peristiwa terbaru dahulu, dari permintaan awal dan antrean hingga pemrosesan serta hasil tercatat; gulir riwayat untuk melihat peristiwa sebelumnya. Jika waktu tidak tercatat, ditandai tidak tersedia. Pratinjau menunjukkan versi tersamarkan untuk pengguna berizin, dengan tautan pribadi disembunyikan dan akses dicatat. Melihat alamat dan BCC memerlukan izin terpisah serta kata sandi saat ini; tujuan akses dicatat otomatis. Pratinjau dan alamat kedaluwarsa setelah 30 hari, metadata setelah 90 hari.',
              ],
            ],
          ],
        ),
        section(
          'email-delivery-reissue',
          [
            'Reissue only when eligible',
            'Kirim ulang hanya jika memenuhi syarat',
          ],
          'impact',
          [
            [
              [
                'Retry or resend a current invitation',
                'Ulangi atau kirim ulang undangan aktif',
              ],
              [
                'Retry is offered for a still-valid invitation that failed before transport started; Resend is offered for an eligible invitation already accepted by SMTP. If acceptance is uncertain, do not repeat it blindly. Separate source and action permissions apply: provide a reason and verify your identity. The action creates a fresh invitation link with the original expiry and invalidates the old link. The new delivery record opens as queued, not delivered, while your list filters remain unchanged. Other transactional sources use their own account recovery or verification flows; the monitor never replays old secret links or republishes announcements.',
                'Ulangi tersedia untuk undangan masih berlaku yang gagal sebelum pengiriman dimulai; Kirim ulang tersedia untuk undangan yang memenuhi syarat dan sudah diterima SMTP. Jika penerimaan belum pasti, jangan ulangi sembarangan. Izin sumber dan tindakan terpisah berlaku: berikan alasan dan verifikasi identitas. Tindakan membuat tautan undangan baru dengan masa berlaku semula sekaligus membatalkan tautan lama. Catatan baru terbuka dalam antrean, bukan sudah terkirim, sementara filter daftar tetap dipertahankan. Sumber transaksi lainnya menggunakan alur pemulihan atau verifikasi akun sendiri; monitor tidak pernah mengulang tautan rahasia lama atau menerbitkan ulang pengumuman.',
              ],
            ],
          ],
        ),
      ],
      ['logs', 'operations-settings', 'notifications'],
    ),
    topic(
      'analytics',
      'system',
      ChartNoAxesCombined,
      ['Interpret Analytics', 'Interpretasikan Analitik'],
      [
        'Read aggregate measurements to identify patterns and investigate performance without treating metrics as individual account surveillance or audit evidence.',
        'Baca pengukuran agregat untuk mengenali pola dan menyelidiki kinerja tanpa menjadikan metrik sebagai pengawasan akun individu atau bukti audit.',
      ],
      [
        'Admin Console → Analytics → Overview / Module detail',
        'Konsol Admin → Analitik → Ringkasan / Detail modul',
      ],
      [
        section(
          'analytics-metrics',
          [
            'Read a metric in its proper context',
            'Baca metrik dalam konteks yang tepat',
          ],
          'concepts',
          [
            [
              [
                'Actions and eligible requests',
                'Tindakan dan permintaan yang memenuhi syarat',
              ],
              [
                'Actions represent successful measured operations; eligible requests include measured outcomes. Compare like scope, module and time period rather than treating activity as a count of unique users.',
                'Tindakan mewakili operasi terukur yang berhasil; permintaan yang memenuhi syarat mencakup hasil terukur. Bandingkan cakupan, modul dan periode serupa, bukan menganggap aktivitas sebagai jumlah pengguna unik.',
              ],
            ],
            [
              [
                'P95 latency and error rate',
                'Latensi P95 dan tingkat kesalahan',
              ],
              [
                'P95 describes the slower end of the recorded response-time distribution, not the average. Error rate reflects eligible measured requests. Look at volume and time range before drawing conclusions.',
                'P95 menggambarkan bagian lambat distribusi waktu respons terukur, bukan rata-rata. Tingkat kesalahan mencerminkan permintaan terukur yang memenuhi syarat. Tinjau volume dan rentang waktu sebelum menyimpulkan.',
              ],
            ],
            [
              ['Active accounts and health', 'Akun aktif dan kondisi layanan'],
              [
                'Account counts are limited by privacy rules and eligible scope/time ranges. Missing values are not zero. Health signals do not prove every operation succeeded or reveal individual account activity.',
                'Jumlah akun dibatasi aturan privasi dan cakupan/rentang waktu yang memenuhi syarat. Nilai tidak tersedia bukan nol. Sinyal kesehatan layanan tidak membuktikan semua operasi berhasil atau mengungkap aktivitas akun individu.',
              ],
            ],
          ],
        ),
        section(
          'collection-status',
          ['What the collection status means', 'Arti status pengumpulan'],
          'choices',
          [
            [
              ['Collecting', 'Mengumpulkan'],
              [
                'Collection is enabled and samples exist for this selection. Analytics refreshes every minute while visible and on relevant reconnect or focus, not on every event. Use the status tooltip to understand the time of the latest available measurement.',
                'Pengumpulan aktif dan sampel tersedia untuk pilihan ini. Analitik diperbarui setiap menit saat halaman terlihat dan saat koneksi atau fokus kembali, bukan pada setiap peristiwa. Gunakan tooltip status untuk memahami waktu pengukuran terbaru yang tersedia.',
              ],
            ],
            [
              ['No samples', 'Belum ada sampel'],
              [
                'Collection is enabled, but no eligible samples exist in the selected scope and period. Change the scope/range or wait for actual activity; do not treat an empty measurement as zero.',
                'Pengumpulan aktif, tetapi tidak ada sampel yang memenuhi syarat untuk cakupan dan periode terpilih. Ubah cakupan/rentang atau tunggu aktivitas sebenarnya; jangan menganggap pengukuran kosong sebagai nol.',
              ],
            ],
            [
              [
                'Not collecting or unavailable',
                'Tidak mengumpulkan atau tidak tersedia',
              ],
              [
                'Not collecting indicates the policy is off; unavailable means the measurement source cannot return a trustworthy result. Neither is evidence that system performance is good or bad.',
                'Tidak mengumpulkan berarti kebijakan nonaktif; tidak tersedia berarti sumber pengukuran tidak dapat mengembalikan hasil yang dapat dipercaya. Keduanya bukan bukti kinerja sistem baik atau buruk.',
              ],
            ],
          ],
        ),
        section(
          'analytics-example',
          [
            'Example: response time increases',
            'Contoh: waktu respons meningkat',
          ],
          'steps',
          [
            [
              [
                'Compare a consistent period',
                'Bandingkan periode yang konsisten',
              ],
              [
                'Select your permitted scope and date range. Compare the module summary and request breakdown; use a module detail then Back to return to the overview.',
                'Pilih cakupan berizin dan rentang tanggal. Bandingkan ringkasan modul serta rincian permintaan; buka detail modul lalu Kembali ke ringkasan.',
              ],
            ],
            [
              ['Investigate with evidence', 'Selidiki dengan bukti'],
              [
                'If a metric is concerning, inspect the related permitted Activity or Audit history to investigate operational outcomes or administrative changes. A trend alone is not proof of its cause.',
                'Jika metrik mengkhawatirkan, periksa riwayat Aktivitas atau Audit berizin yang terkait untuk menyelidiki hasil operasi atau perubahan administratif. Tren saja bukan bukti penyebabnya.',
              ],
            ],
          ],
        ),
      ],
      ['logs', 'operations-settings', 'navigation'],
    ),
    topic(
      'application-settings',
      'system',
      SlidersHorizontal,
      ['Application settings', 'Pengaturan aplikasi'],
      [
        'Set the organization’s identity, support information and interface defaults with awareness of their reach across accounts.',
        'Atur identitas organisasi, informasi bantuan, dan default antarmuka dengan memahami jangkauannya pada akun.',
      ],
      [
        'Admin Console → Settings → Application',
        'Konsol Admin → Pengaturan → Aplikasi',
      ],
      [
        section(
          'application-values',
          ['What the configuration is for', 'Untuk apa konfigurasi ini'],
          'concepts',
          [
            [
              [
                'Application identity and branding',
                'Identitas aplikasi dan merek',
              ],
              [
                'Name, tagline, and eligible branding assets represent the application across relevant interfaces. Review the provided previews; these are presentation changes, not changes to access policy.',
                'Nama, tagline, dan aset merek yang memenuhi syarat mewakili aplikasi di antarmuka terkait. Tinjau pratinjau yang tersedia; ini perubahan tampilan, bukan perubahan kebijakan akses.',
              ],
            ],
            [
              ['Application colors', 'Warna aplikasi'],
              [
                'Choose a ready-to-use color theme in Settings → Application → Colors. Use the Workspace or Sign-in preview and switch between light and dark; open Customize colors only if you need to change main colors, backgrounds, text or borders. A suggested color helps when text becomes difficult to read. Changes apply to everyone, including sign-in appearance, after you review and verify the save. Connected sessions refresh automatically, with a fallback when the connection is unavailable. Personal light and dark selections are preserved.',
                'Pilih tema warna siap pakai di Pengaturan → Aplikasi → Warna. Gunakan pratinjau Ruang kerja atau Masuk dan pilih terang atau gelap; buka Sesuaikan warna hanya jika perlu mengubah warna utama, latar, teks, atau garis tepi. Warna yang disarankan membantu jika teks sulit dibaca. Perubahan berlaku untuk semua orang, termasuk tampilan masuk, setelah Anda meninjau dan memverifikasi penyimpanan. Sesi terhubung diperbarui otomatis, dengan cadangan saat koneksi tidak tersedia. Pilihan terang dan gelap pribadi dipertahankan.',
              ],
            ],
            [
              ['Support contact', 'Kontak bantuan'],
              [
                'In Support contact, set an organization-owned email, international phone number, or both for public access. They appear in Help before sign-in and in Guide after sign-in. Leave both blank for general support guidance only.',
                'Pada Kontak bantuan, atur email, nomor telepon internasional, atau keduanya milik organisasi untuk akses publik. Kontak tampil di Bantuan sebelum masuk dan di Panduan setelah masuk. Kosongkan keduanya untuk panduan bantuan umum saja.',
              ],
            ],
            [
              ['Application defaults', 'Default aplikasi'],
              [
                'Default language, timezone and appearance establish the application presentation for accounts using defaults. Language and timezone locks make those effective settings managed by the application; personal settings cannot override a lock.',
                'Bahasa, zona waktu, dan tampilan default menetapkan presentasi bagi akun yang menggunakan default. Kunci bahasa atau zona waktu menjadikan pengaturan efektif dikelola aplikasi; setelan pribadi tidak dapat melewati kunci.',
              ],
            ],
          ],
        ),
        section(
          'settings-impact',
          [
            'A policy decision affects other accounts',
            'Keputusan kebijakan berdampak pada akun lain',
          ],
          'impact',
          [
            [
              [
                'Default is not the same as locked',
                'Default berbeda dari terkunci',
              ],
              [
                'Set a default when users should still choose their own preference. Use a lock only if consistent effective language/timezone is required; unlocking allows personal preference again. Neither changes the original event instant or grants permissions.',
                'Atur default jika pengguna masih boleh memilih preferensi. Gunakan kunci hanya jika bahasa/zona waktu efektif harus konsisten; membuka kunci mengizinkan lagi preferensi pribadi. Keduanya tidak mengubah waktu asli peristiwa atau memberi izin.',
              ],
            ],
            [
              ['Review and verify', 'Tinjau dan verifikasi'],
              [
                'Read-only operators can inspect available information. Authorized editors use the save/discard controls and required fresh verification, then review recorded changes where Audit is available.',
                'Operator dengan izin lihat dapat memeriksa informasi yang tersedia. Editor berwenang menggunakan kontrol simpan/batalkan dan verifikasi baru yang diwajibkan, lalu meninjau perubahan tercatat jika Audit tersedia.',
              ],
            ],
          ],
        ),
      ],
      ['preferences', 'navigation', 'logs'],
    ),
    topic(
      'authentication-settings',
      'system',
      KeyRound,
      ['Authentication policy', 'Kebijakan autentikasi'],
      [
        'Understand the organization’s sign-in and security requirements before changing a setting that affects identity verification.',
        'Pahami persyaratan masuk dan keamanan organisasi sebelum mengubah pengaturan yang memengaruhi verifikasi identitas.',
      ],
      [
        'Admin Console → Settings → Authentication → Security',
        'Konsol Admin → Pengaturan → Autentikasi → Keamanan',
      ],
      [
        section(
          'policy-purpose',
          [
            'What each security policy controls',
            'Apa yang dikendalikan setiap kebijakan keamanan',
          ],
          'concepts',
          [
            [
              ['MFA for everyone', 'MFA untuk semua pengguna'],
              [
                'Requires eligible multi-factor enrollment before protected access. Turning the global requirement off does not remove targeted rules or previously enrolled required factors.',
                'Mewajibkan pendaftaran multifaktor yang memenuhi syarat sebelum akses terlindungi. Menonaktifkan kewajiban global tidak menghapus aturan target atau faktor wajib yang sebelumnya terdaftar.',
              ],
            ],
            [
              ['Targeted MFA', 'MFA bertarget'],
              teams
                ? [
                    'Rules target application roles, an eligible team or an exact team role. Matching any applicable target requires MFA; they are not invitations or roles themselves. Review affected access before saving.',
                    'Aturan menargetkan peran aplikasi, tim yang memenuhi syarat, atau peran tim tertentu. Cocok dengan salah satu target yang berlaku mewajibkan MFA; aturan bukan undangan atau peran. Tinjau akses terdampak sebelum menyimpan.',
                  ]
                : [
                    'Rules can target application roles. Matching an applicable target requires MFA. A rule is not a role grant; review affected accounts before saving.',
                    'Aturan dapat menargetkan peran aplikasi. Cocok dengan target yang berlaku mewajibkan MFA. Aturan bukan pemberian peran; tinjau akun terdampak sebelum menyimpan.',
                  ],
            ],
            [
              ['Passkey', 'Passkey'],
              [
                'Controls product availability of passkeys subject to deployment/browser support. A supported sign-in choice is separate from the requirement to complete MFA.',
                'Mengatur ketersediaan passkey pada produk, bergantung dukungan deployment/browser. Pilihan masuk yang didukung terpisah dari kewajiban menyelesaikan MFA.',
              ],
            ],
            [
              [
                'Username and password rules',
                'Aturan nama pengguna dan kata sandi',
              ],
              [
                'Username sign-in and username edit controls are distinct from format/length rules. The default password minimum is 8 characters. Administrators may set a stricter minimum, required character types and expiry; these apply to new passwords, while explicit password-change and expiry checks still apply.',
                'Kontrol masuk dan edit nama pengguna berbeda dari aturan format/panjang. Panjang minimum kata sandi bawaan adalah 8 karakter. Administrator dapat menetapkan batas lebih ketat, jenis karakter wajib, dan kedaluwarsa; aturan ini berlaku pada kata sandi baru, sedangkan pemeriksaan perubahan wajib dan kedaluwarsa tetap berlaku.',
              ],
            ],
          ],
        ),
        section(
          'policy-review',
          [
            'Before changing security requirements',
            'Sebelum mengubah persyaratan keamanan',
          ],
          'impact',
          [
            [
              [
                'Review the intended protection and affected accounts',
                'Tinjau perlindungan tujuan dan akun terdampak',
              ],
              [
                'A stricter policy may require additional setup or verification before access can continue. Do not loosen policy merely to bypass an individual’s verification; use the explicit eligible recovery process instead. Authorized editors review changed values and verify their identity before saving.',
                'Kebijakan lebih ketat dapat mewajibkan pengaturan atau verifikasi tambahan sebelum akses dilanjutkan. Jangan longgarkan kebijakan hanya untuk melewati verifikasi seseorang; gunakan alur pemulihan yang memenuhi syarat. Editor berwenang meninjau perubahan dan memverifikasi identitas sebelum menyimpan.',
              ],
            ],
          ],
        ),
      ],
      ['security', 'access-settings', 'users', 'logs'],
    ),
    topic(
      'access-settings',
      'system',
      MailPlus,
      ['Registration and access settings', 'Pengaturan pendaftaran dan akses'],
      [
        'Decide how new accounts enter, what default access is eligible, and how password recovery remains controlled.',
        'Tentukan cara akun baru masuk, akses default yang memenuhi syarat, serta pengendalian pemulihan kata sandi.',
      ],
      [
        'Admin Console → Settings → Authentication → Registration & access / Password recovery',
        'Konsol Admin → Pengaturan → Autentikasi → Pendaftaran & akses / Pemulihan kata sandi',
      ],
      [
        section(
          'entry-controls',
          ['Entry controls are independent', 'Kontrol masuk bersifat terpisah'],
          'choices',
          [
            [
              ['Public registration page', 'Halaman pendaftaran publik'],
              [
                'Allows eligible self-service account registration. Registrants still require email verification and mandatory security checks; registration is not unrestricted admission.',
                'Mengizinkan pendaftaran akun mandiri yang memenuhi syarat. Pendaftar tetap memerlukan verifikasi email dan pemeriksaan keamanan wajib; pendaftaran bukan akses tanpa batas.',
              ],
            ],
            [
              ['User invitations', 'Undangan pengguna'],
              teams
                ? [
                    'Allows supported account/team invitations and team join codes. Turning this policy off permanently invalidates pending invitations and join codes; turning it on again does not revive them. Existing memberships and roles remain unchanged.',
                    'Mengizinkan undangan akun/tim serta kode bergabung yang didukung. Menonaktifkan kebijakan ini membatalkan undangan dan kode bergabung tertunda secara permanen; mengaktifkannya lagi tidak memulihkan. Keanggotaan dan peran yang ada tetap sama.',
                  ]
                : [
                    'Allows supported account invitations. Turning the policy off permanently invalidates pending invitations; turning it on again does not revive them. Existing assigned roles remain unchanged.',
                    'Mengizinkan undangan akun yang didukung. Menonaktifkan kebijakan membatalkan undangan tertunda secara permanen; mengaktifkannya lagi tidak memulihkan. Peran yang sudah ditetapkan tetap sama.',
                  ],
            ],
          ],
        ),
        section(
          'default-access',
          [
            'Default registration access: who gets what?',
            'Akses pendaftaran default: siapa mendapat apa?',
          ],
          'concepts',
          [
            [
              ['Purpose and limit', 'Tujuan dan batasan'],
              teams
                ? [
                    'By default no automatic grant is provided. An authorized operator can configure a future public-registration offer for one active team and eligible ordinary team roles. Administrator, management, export, recovery and sensitive permissions are not eligible.',
                    'Secara default tidak ada pemberian otomatis. Operator berwenang dapat mengonfigurasi penawaran pendaftaran publik berikutnya untuk satu tim aktif dan peran tim biasa yang memenuhi syarat. Izin administrator, pengelolaan, ekspor, pemulihan, dan sensitif tidak memenuhi syarat.',
                  ]
                : [
                    'By default no automatic grant is provided. An authorized operator can configure eligible ordinary application roles for future public registration. Administrator, management, export, recovery and sensitive permissions are not eligible.',
                    'Secara default tidak ada pemberian otomatis. Operator berwenang dapat mengonfigurasi peran aplikasi biasa yang memenuhi syarat untuk pendaftaran publik berikutnya. Izin administrator, pengelolaan, ekspor, pemulihan, dan sensitif tidak memenuhi syarat.',
                  ],
            ],
            [
              [
                'Changing a default does not grant existing accounts',
                'Mengubah default tidak memberi akses akun lama',
              ],
              [
                'The offer applies only to future public registrations that pass identity and security checks. A changed policy retires pending default offers without changing existing access. If a selected definition or authority changes and the selection becomes ineligible, new offers are suspended until reviewed.',
                'Penawaran hanya berlaku untuk pendaftaran publik berikutnya yang lulus pemeriksaan identitas dan keamanan. Perubahan kebijakan membatalkan penawaran default tertunda tanpa mengubah akses yang sudah ada. Jika definisi atau kewenangan berubah dan pilihan tidak lagi memenuhi syarat, penawaran baru ditangguhkan sampai ditinjau.',
              ],
            ],
          ],
        ),
        section(
          'recovery-policy',
          [
            'Recovery controls and their impact',
            'Kontrol pemulihan dan dampaknya',
          ],
          'impact',
          [
            [
              [
                'Forgot password page vs Reset password email',
                'Halaman lupa kata sandi vs Email reset kata sandi',
              ],
              [
                'Forgot password enables self-service initiation only while reset email is enabled. Reset password email controls issuing recovery mail and redeeming tokens. Changing the latter invalidates previously issued links and stale queued requests, so users may need a new request.',
                'Lupa kata sandi mengizinkan pengajuan mandiri hanya saat email reset aktif. Email reset kata sandi mengatur pengiriman email pemulihan dan penggunaan token. Mengubahnya membatalkan tautan lama serta antrean kedaluwarsa, sehingga pengguna mungkin perlu mengajukan ulang.',
              ],
            ],
            [
              ['Review before saving', 'Tinjau sebelum menyimpan'],
              [
                'Read the warnings and affected registration/recovery paths. Authorized editors must confirm the intended change with current identity verification when required; do not change global policy only to recover one account.',
                'Baca peringatan dan jalur pendaftaran/pemulihan yang terdampak. Editor berwenang harus mengonfirmasi perubahan dengan verifikasi identitas saat ini jika diwajibkan; jangan mengubah kebijakan global hanya untuk memulihkan satu akun.',
              ],
            ],
          ],
        ),
      ],
      ['access', 'authentication-settings', 'roles', 'users', 'logs'],
    ),
    topic(
      'operations-settings',
      'system',
      SlidersHorizontal,
      ['Operations settings', 'Pengaturan operasi'],
      [
        'Distinguish collection, retention, history visibility and export expiry; changing the wrong control can remove evidence or confuse users.',
        'Bedakan pengumpulan, retensi, visibilitas riwayat, dan kedaluwarsa ekspor; mengubah kontrol yang salah bisa menghilangkan data atau membingungkan pengguna.',
      ],
      [
        'Admin Console → Settings → Operations → Analytics / Exports / History',
        'Konsol Admin → Pengaturan → Operasi → Analitik / Ekspor / Riwayat',
      ],
      [
        section(
          'operations-choice',
          [
            'Which setting answers which need?',
            'Pengaturan mana sesuai kebutuhan?',
          ],
          'choices',
          [
            [
              [
                'Analytics · Collect analytics',
                'Analitik · Kumpulkan analitik',
              ],
              [
                'Controls collection of new aggregate metrics. Pause collection to stop new measurements; pausing is not a retention backup and does not imply that existing data will be kept forever.',
                'Mengatur pengumpulan metrik agregat baru. Jeda pengumpulan untuk menghentikan pengukuran baru; jeda bukan cadangan retensi dan tidak berarti data yang ada disimpan selamanya.',
              ],
            ],
            [
              ['Analytics · Retention', 'Analitik · Retensi'],
              [
                'Controls how long eligible aggregates remain. Shortening retention can remove eligible aggregates, and cleanup continues even when collection is paused. Do not use it simply to change the displayed date range.',
                'Mengatur berapa lama agregat yang memenuhi syarat disimpan. Memperpendek retensi dapat menghapus agregat yang memenuhi syarat, dan pembersihan tetap berjalan meski pengumpulan dijeda. Jangan gunakan hanya untuk mengubah rentang tanggal tampilan.',
              ],
            ],
            [
              [
                'History · Activity and Audit visibility',
                'Riwayat · Visibilitas Aktivitas dan Audit',
              ],
              [
                'Limits visible history windows without deleting underlying records or audit evidence. This differs from aggregate-data retention; it determines which permitted historical period is visible.',
                'Membatasi jendela riwayat yang terlihat tanpa menghapus catatan dasar atau bukti audit. Berbeda dari retensi data agregat; menentukan periode riwayat berizin yang terlihat.',
              ],
            ],
            [
              [
                'Exports · Availability and expiry',
                'Ekspor · Ketersediaan dan kedaluwarsa',
              ],
              [
                'The export toggle controls supported operations exports subject to deployment capability and permission. Expiry applies to newly created exports. Download continues to require valid current authorization.',
                'Toggle ekspor mengatur ekspor operasi yang didukung sesuai kemampuan deployment dan izin. Kedaluwarsa berlaku untuk ekspor yang baru dibuat. Pengunduhan tetap memerlukan otorisasi saat ini yang valid.',
              ],
            ],
          ],
        ),
        section(
          'operations-scenario',
          [
            'Example: older activity is not visible',
            'Contoh: aktivitas lama tidak terlihat',
          ],
          'impact',
          [
            [
              [
                'Investigate visibility before retention',
                'Selidiki visibilitas sebelum retensi',
              ],
              [
                'First inspect Activity’s current filter/date range and the applicable History visibility policy. An unavailable interval does not establish data deletion. Change only the appropriate setting when authorized, review the impact and confirm identity if required.',
                'Periksa dahulu filter/rentang tanggal Aktivitas dan kebijakan visibilitas Riwayat yang berlaku. Periode yang tidak dapat dilihat bukan bukti data terhapus. Ubah hanya pengaturan yang tepat jika berwenang, tinjau dampak, dan konfirmasi identitas jika diwajibkan.',
              ],
            ],
          ],
        ),
      ],
      ['analytics', 'logs', 'notifications'],
    ),
  ]
  return items.filter((item) => keys.has(item.key))
}
