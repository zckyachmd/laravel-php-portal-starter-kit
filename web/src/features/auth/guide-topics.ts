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
  MailPlus,
  type LucideIcon,
} from 'lucide-react'
import type { HelpTopic } from './api/session-state'
import { visibleGuideTopics, type GuideAudience } from './guide-access.ts'

type Translation = (en: string, id: string) => string
type Text = readonly [string, string]
type Step = readonly [Text, Text]
export type GuideGroup = 'start' | 'account' | 'management' | 'system'
export type GuideTopic = {
  key: HelpTopic
  group: GuideGroup
  title: string
  description: string
  icon: LucideIcon
  steps: Array<{ title: string; description: string }>
}

export const guideGroups = [
  {
    key: 'start',
    title: ['Getting started', 'Memulai'],
    description: ['Find your way around Portal.', 'Kenali navigasi Portal.'],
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
      'Understand membership, role definitions and available modules.',
      'Pahami keanggotaan, definisi peran, dan modul yang tersedia.',
    ],
  },
  {
    key: 'system',
    title: ['System & settings', 'Sistem & pengaturan'],
    description: [
      'Inspect operational information and configuration.',
      'Lihat informasi operasional dan konfigurasi.',
    ],
  },
] as const satisfies readonly {
  key: GuideGroup
  title: Text
  description: Text
}[]

/** Copy is built from the current product surface, not an unscoped list of planned features. */
export function guideTopics(
  t: Translation,
  audience: GuideAudience,
): GuideTopic[] {
  const keys = new Set(visibleGuideTopics(audience))
  const teamOnly = audience.state === 'team_workspace'
  const teams = teamOnly || audience.teamsEnabled
  const has = (key: string) => !teamOnly && audience.capabilities.includes(key)
  const topic = (
    key: HelpTopic,
    group: GuideGroup,
    icon: LucideIcon,
    title: Text,
    description: Text,
    steps: Step[],
  ): GuideTopic => ({
    key,
    group,
    icon,
    title: t(...title),
    description: t(...description),
    steps: steps.map(([title, description]) => ({
      title: t(...title),
      description: t(...description),
    })),
  })
  const items = [
    topic(
      'navigation',
      'start',
      LayoutDashboard,
      ['Navigate Portal', 'Navigasi Portal'],
      [
        'Find your dashboard, menu, search and available actions.',
        'Temukan dasbor, menu, pencarian, dan tindakan yang tersedia.',
      ],
      [
        [
          ['Find your starting point', 'Temukan halaman awal'],
          teamOnly
            ? [
                'Open your workspace to see its available pages. Menu items follow your membership and permissions.',
                'Buka ruang kerja untuk melihat halaman yang tersedia. Menu mengikuti keanggotaan dan izin Anda.',
              ]
            : [
                'Dashboard is the starting point in Admin Console. Use the sidebar to open modules your account is authorized to access.',
                'Dasbor adalah halaman awal Konsol Admin. Gunakan bilah sisi untuk membuka modul yang diizinkan untuk akun Anda.',
              ],
        ],
        [
          ['Search navigation', 'Cari navigasi'],
          [
            'Use the command search from the navigation or its displayed shortcut. Select a result to open a permitted page; the search does not grant additional access.',
            'Gunakan pencarian perintah pada navigasi atau pintasan yang ditampilkan. Pilih hasil untuk membuka halaman berizin; pencarian tidak memberi akses tambahan.',
          ],
        ],
        [
          ['Work with tables and tabs', 'Gunakan tabel dan tab'],
          [
            'Search and filters update results automatically. Where offered, choose columns, sort headers or use the row action menu. Share the page URL to restore its shareable tab and filter selections.',
            'Pencarian dan filter memperbarui hasil secara otomatis. Jika tersedia, pilih kolom, urutkan judul kolom, atau gunakan menu tindakan baris. Bagikan URL halaman untuk memulihkan pilihan tab dan filter yang dapat dibagikan.',
          ],
        ],
        [
          ['Stay connected', 'Tetap terhubung'],
          [
            'Portal is online-first. If connection or access changes, follow the status message and retry after reconnecting. Do not repeat a sensitive action until its outcome is clear.',
            'Portal bersifat online-first. Jika koneksi atau akses berubah, ikuti pesan status dan coba lagi setelah terhubung. Jangan mengulangi tindakan sensitif sebelum hasilnya jelas.',
          ],
        ],
      ],
    ),
    topic(
      'install',
      'start',
      Layers,
      ['Use Portal as an app', 'Gunakan Portal sebagai aplikasi'],
      [
        'Install through your browser and launch from your device.',
        'Pasang melalui browser dan buka dari perangkat Anda.',
      ],
      [],
    ),
    topic(
      'access',
      'start',
      MailPlus,
      ['Access and invitations', 'Akses dan undangan'],
      [
        'Understand verified email, invitations and access eligibility.',
        'Pahami email terverifikasi, undangan, dan kelayakan akses.',
      ],
      [
        [
          ['Sign in and verify your email', 'Masuk dan verifikasi email'],
          [
            'Follow the required identity steps. A verified email confirms identity information; it does not automatically grant permissions.',
            'Ikuti langkah verifikasi identitas yang diwajibkan. Email terverifikasi mengonfirmasi informasi identitas, bukan otomatis memberikan izin.',
          ],
        ],
        [
          ['Review the invitation', 'Tinjau undangan'],
          [
            'Open an invitation link or enter the manual code where offered. Check its recipient, access being offered and expiry before accepting. Sign in with the eligible account.',
            'Buka tautan undangan atau masukkan kode manual jika tersedia. Periksa penerima, akses yang ditawarkan, dan masa berlaku sebelum menerima. Masuk dengan akun yang memenuhi syarat.',
          ],
        ],
        ...(teams
          ? [
              [
                ['Join a workspace', 'Bergabung ke ruang kerja'],
                [
                  'When offered a team join code, review the named team and proposed role. Your verified email must meet the configured conditions and the code must still be valid. Request access if an authorized workspace offers that option.',
                  'Saat menerima kode bergabung tim, tinjau nama tim dan peran yang ditawarkan. Email terverifikasi Anda harus memenuhi kondisi yang diatur dan kode masih berlaku. Ajukan akses jika ruang kerja berizin menyediakan pilihan tersebut.',
                ],
              ] as Step,
            ]
          : []),
        [
          ['Check the result', 'Periksa hasil'],
          [
            'My account shows your access options. If access remains unavailable, ask an authorized administrator; an expired, revoked or ineligible invitation does not grant access.',
            'Akun saya menampilkan pilihan akses Anda. Jika akses belum tersedia, hubungi administrator berwenang; undangan kedaluwarsa, dicabut, atau tidak memenuhi syarat tidak memberikan akses.',
          ],
        ],
      ],
    ),
    topic(
      'profile',
      'account',
      UserRound,
      ['Manage your profile', 'Kelola profil'],
      [
        'Edit your name, profile image and permitted sign-in information.',
        'Edit nama, gambar profil, dan informasi masuk yang diizinkan.',
      ],
      [
        [
          ['Open My account', 'Buka Akun saya'],
          [
            'Select the account menu, then Profile and Edit profile. Review the current account before making changes.',
            'Pilih menu akun, lalu Profil dan Edit profil. Tinjau akun saat ini sebelum mengubah data.',
          ],
        ],
        [
          ['Update your presentation', 'Perbarui tampilan profil'],
          [
            'Use the image controls to preview avatar or cover changes before saving. Edit your name and username where the application policy allows it.',
            'Gunakan kontrol gambar untuk melihat pratinjau perubahan avatar atau sampul sebelum menyimpan. Edit nama dan nama pengguna jika diizinkan kebijakan aplikasi.',
          ],
        ],
        [
          ['Verify email changes', 'Verifikasi perubahan email'],
          [
            'If you change an email address, follow the verification flow. The existing verified address is retained until the new address is confirmed.',
            'Jika mengubah alamat email, ikuti alur verifikasi. Alamat terverifikasi lama dipertahankan sampai alamat baru dikonfirmasi.',
          ],
        ],
      ],
    ),
    topic(
      'preferences',
      'account',
      Settings2,
      ['Personal preferences', 'Preferensi pribadi'],
      [
        'Choose language, time zone and appearance.',
        'Pilih bahasa, zona waktu, dan tampilan.',
      ],
      [
        [
          ['Open Preferences', 'Buka Preferensi'],
          [
            'In My account, open Preferences. Select language, time zone and light, dark or system appearance where allowed.',
            'Pada Akun saya, buka Preferensi. Pilih bahasa, zona waktu, serta tampilan terang, gelap, atau sistem jika diizinkan.',
          ],
        ],
        [
          ['Respect application defaults', 'Ikuti default aplikasi'],
          [
            'A locked preference is set by your organization. Displayed dates and times follow the effective time zone rather than changing the underlying record.',
            'Preferensi terkunci ditetapkan organisasi Anda. Tanggal dan waktu yang ditampilkan mengikuti zona waktu efektif tanpa mengubah data aslinya.',
          ],
        ],
        [
          ['Save your choices', 'Simpan pilihan Anda'],
          [
            'Review the unsaved changes indicator and save. Confirm that the interface reflects your choices.',
            'Tinjau indikator perubahan belum tersimpan dan simpan. Pastikan antarmuka mencerminkan pilihan Anda.',
          ],
        ],
      ],
    ),
    topic(
      'security',
      'account',
      ShieldCheck,
      ['Secure your account', 'Amankan akun Anda'],
      [
        'Manage passwords, authenticator, passkeys, recovery and sessions.',
        'Kelola kata sandi, autentikator, passkey, pemulihan, dan sesi.',
      ],
      [
        [
          ['Review sign-in methods', 'Tinjau metode masuk'],
          [
            'Open Security in My account. Change your password or enroll a passkey when offered. A passkey may be an alternative sign-in method or a required factor, depending on policy and account state.',
            'Buka Keamanan di Akun saya. Ubah kata sandi atau daftarkan passkey jika tersedia. Passkey dapat menjadi metode masuk alternatif atau faktor wajib, sesuai kebijakan dan status akun.',
          ],
        ],
        [
          ['Set up an authenticator', 'Siapkan autentikator'],
          [
            'Follow the authenticator enrollment steps and verify the code. Securely store the recovery codes before completing setup. Never share the QR secret or codes.',
            'Ikuti langkah pendaftaran autentikator dan verifikasi kode. Simpan kode pemulihan dengan aman sebelum menyelesaikan pengaturan. Jangan bagikan rahasia QR atau kode.',
          ],
        ],
        [
          ['Manage recovery carefully', 'Kelola pemulihan dengan hati-hati'],
          [
            'Recovery codes are single-use. Available recovery-code actions require identity verification. Keep an eligible authentication method and do not remove your last available method.',
            'Kode pemulihan hanya dapat digunakan sekali. Tindakan kode pemulihan yang tersedia memerlukan verifikasi identitas. Pertahankan metode autentikasi yang memenuhi syarat dan jangan hapus metode terakhir yang tersedia.',
          ],
        ],
        [
          ['Check your signed-in devices', 'Periksa perangkat yang masuk'],
          [
            'Review active sessions. Sign out other devices if offered and confirm your identity. If you suspect unauthorized access, secure your account and contact authorized support.',
            'Tinjau sesi aktif. Keluar dari perangkat lain jika tersedia dan konfirmasikan identitas. Jika mencurigai akses tidak sah, amankan akun dan hubungi bantuan berwenang.',
          ],
        ],
      ],
    ),
    topic(
      'notifications',
      'account',
      Bell,
      ['Notifications and presence', 'Notifikasi dan status kehadiran'],
      [
        'Review account notices and understand presence indicators.',
        'Tinjau pemberitahuan akun dan pahami indikator kehadiran.',
      ],
      [
        [
          ['Open notifications', 'Buka notifikasi'],
          [
            'Use the bell in the top bar. Review unread notices, mark them read and open relevant information where available.',
            'Gunakan ikon lonceng pada bilah atas. Tinjau pemberitahuan belum dibaca, tandai sudah dibaca, dan buka informasi terkait jika tersedia.',
          ],
        ],
        [
          ['Understand the indicator', 'Pahami indikator'],
          [
            'Where presence is shown, online, idle and offline indicate recent application connectivity or activity. A disconnected or unavailable status may be unknown; presence is not proof of identity or work completion.',
            'Jika kehadiran ditampilkan, online, idle, dan offline menunjukkan konektivitas atau aktivitas aplikasi terbaru. Status yang tidak tersedia dapat menjadi tidak diketahui; kehadiran bukan bukti identitas atau penyelesaian pekerjaan.',
          ],
        ],
        [
          ['Handle sensitive notices', 'Tangani pemberitahuan sensitif'],
          [
            'Account security notices can indicate a change requiring your attention. Review changes in Security. Never reply with passwords or recovery codes.',
            'Pemberitahuan keamanan akun dapat menandakan perubahan yang perlu diperhatikan. Tinjau perubahan di Keamanan. Jangan balas dengan kata sandi atau kode pemulihan.',
          ],
        ],
      ],
    ),
    topic(
      'workspace',
      'management',
      Users,
      ['Work in a team workspace', 'Bekerja di ruang kerja tim'],
      [
        'Switch context and understand member and admin access.',
        'Ganti konteks dan pahami akses anggota dan admin.',
      ],
      [
        [
          ['Choose the workspace', 'Pilih ruang kerja'],
          [
            'Use the workspace selector when more than one authorized context is available. My account also lists available access. A team workspace is not the same as Admin Console.',
            'Gunakan pemilih ruang kerja jika lebih dari satu konteks berizin tersedia. Akun saya juga menampilkan akses yang tersedia. Ruang kerja tim berbeda dari Konsol Admin.',
          ],
        ],
        [
          ['Understand your membership', 'Pahami keanggotaan Anda'],
          [
            'Your current team membership and assigned roles determine which features and actions you can use. Team roles are defined by authorized application administrators.',
            'Keanggotaan tim dan peran yang ditetapkan menentukan fitur dan tindakan yang dapat Anda gunakan. Peran tim ditetapkan oleh administrator aplikasi berwenang.',
          ],
        ],
        [
          [
            'Admin actions are conditional',
            'Tindakan admin bersifat kondisional',
          ],
          [
            'If you are an eligible team admin, use the member and invitation tools that appear. Assign only available team roles and review access decisions. The protected team-admin designation is distinct from ordinary member roles.',
            'Jika Anda adalah admin tim yang memenuhi syarat, gunakan alat anggota dan undangan yang tampil. Tetapkan hanya peran tim yang tersedia dan tinjau keputusan akses. Penanda admin tim terlindungi berbeda dari peran anggota biasa.',
          ],
        ],
        [
          ['Review team history', 'Tinjau riwayat tim'],
          [
            'If available to your role, open Activity, Audit or Analytics within the workspace. The scope is the current team, not organization-wide history.',
            'Jika tersedia untuk peran Anda, buka Aktivitas, Audit, atau Analitik dalam ruang kerja. Cakupannya adalah tim saat ini, bukan riwayat seluruh organisasi.',
          ],
        ],
      ],
    ),
    topic(
      'users',
      'management',
      UserRoundCog,
      ['Manage user accounts', 'Kelola akun pengguna'],
      [
        'Find registered accounts, inspect access and manage eligible users.',
        'Temukan akun terdaftar, tinjau akses, dan kelola pengguna yang memenuhi syarat.',
      ],
      [
        [
          ['Open Users in Admin Console', 'Buka Pengguna di Konsol Admin'],
          [
            'Search the Directory or filter by status and role. Open an account row for details, or use its action menu for available shortcuts.',
            'Cari Direktori atau filter berdasarkan status dan peran. Buka baris akun untuk detail, atau gunakan menu tindakan untuk pintasan yang tersedia.',
          ],
        ],
        [
          ['Review and assign access', 'Tinjau dan tetapkan akses'],
          [
            'If permitted, select Assign access and review eligible roles before saving. Only authorized role assignments are available. Protected and out-of-authority accounts cannot be modified through ordinary actions.',
            'Jika diizinkan, pilih Tetapkan akses dan tinjau peran yang memenuhi syarat sebelum menyimpan. Hanya penetapan peran berizin yang tersedia. Akun terlindungi dan di luar kewenangan tidak dapat diubah melalui tindakan biasa.',
          ],
        ],
        [
          ['Issue or inspect invitations', 'Terbitkan atau tinjau undangan'],
          teams
            ? [
                'Open Invitations. Select the appropriate application or team context, recipient and delivery method when offered. Review expiry and status; avoid sending a duplicate invitation.',
                'Buka Undangan. Pilih konteks aplikasi atau tim, penerima, dan metode pengiriman yang sesuai jika tersedia. Tinjau masa berlaku dan status; hindari mengirim undangan duplikat.',
              ]
            : [
                'Open Invitations. Select the recipient and delivery method where offered. Review expiry and status; avoid sending a duplicate invitation.',
                'Buka Undangan. Pilih penerima dan metode pengiriman jika tersedia. Tinjau masa berlaku dan status; hindari mengirim undangan duplikat.',
              ],
        ],
        [
          ['Manage account lifecycle', 'Kelola siklus akun'],
          [
            'Authorized administrators can activate or deactivate eligible accounts and revoke sessions. Review the impact and provide the required reason and identity confirmation. Use Columns or Export only when offered.',
            'Administrator berwenang dapat mengaktifkan atau menonaktifkan akun yang memenuhi syarat dan mencabut sesi. Tinjau dampak dan berikan alasan serta konfirmasi identitas yang diperlukan. Gunakan Kolom atau Ekspor hanya jika tersedia.',
          ],
        ],
      ],
    ),
    topic(
      'teams',
      'management',
      Users,
      ['Manage teams and membership', 'Kelola tim dan keanggotaan'],
      [
        'Create and maintain workspaces, access and invitations.',
        'Buat dan kelola ruang kerja, akses, serta undangan.',
      ],
      [
        [
          ['Review the directory', 'Tinjau direktori tim'],
          [
            'Open Teams in Admin Console. Filter by status, open a row for details, and use New team or Edit team only with the required permission. Archive and restore are separate reviewed actions.',
            'Buka Tim di Konsol Admin. Filter berdasarkan status, buka baris untuk detail, dan gunakan Tim baru atau Edit tim hanya dengan izin yang diperlukan. Arsipkan dan pulihkan merupakan tindakan terpisah yang perlu ditinjau.',
          ],
        ],
        [
          ['Manage members and team admins', 'Kelola anggota dan admin tim'],
          [
            'In Members, inspect eligible registered accounts. Assign available team roles or designate an eligible team admin only if authorized. The last effective admin must be protected. Team role definitions are managed in Roles; use the team action shortcut when offered.',
            'Pada Anggota, tinjau akun terdaftar yang memenuhi syarat. Tetapkan peran tim yang tersedia atau tunjuk admin tim yang memenuhi syarat hanya jika berwenang. Admin efektif terakhir harus dilindungi. Definisi peran tim dikelola di Peran; gunakan pintasan tindakan tim jika tersedia.',
          ],
        ],
        [
          ['Invitations and access requests', 'Undangan dan permintaan akses'],
          [
            'Use Invitations for personal offers or permitted reusable join codes. Review recipient, expiry, role, join limit and email eligibility; test candidate addresses where offered. Access requests are separate decisions and may require a reason.',
            'Gunakan Undangan untuk penawaran pribadi atau kode bergabung yang diizinkan. Tinjau penerima, masa berlaku, peran, batas bergabung, serta syarat email; uji alamat kandidat jika tersedia. Permintaan akses merupakan keputusan terpisah dan dapat memerlukan alasan.',
          ],
        ],
        [
          ['Review team history', 'Tinjau riwayat tim'],
          [
            'Activity and Audit tabs are available only with the respective permissions. Open rows for permitted details and export through the offered history controls.',
            'Tab Aktivitas dan Audit hanya tersedia dengan izin terkait. Buka baris untuk detail yang diizinkan dan ekspor melalui kontrol riwayat yang tersedia.',
          ],
        ],
      ],
    ),
    topic(
      'roles',
      'management',
      Shield,
      teams
        ? ['Define roles and permissions', 'Tentukan peran dan izin']
        : ['Define application roles', 'Tentukan peran aplikasi'],
      [
        'Review permissions, assignments and role lifecycle.',
        'Tinjau izin, penetapan peran, dan siklus peran.',
      ],
      [
        [
          ['Choose the authorized role scope', 'Pilih cakupan peran berizin'],
          has('roles.view')
            ? teams && has('teams.view') && has('teams.roles.manage')
              ? [
                  'Open Roles. Application roles and Team roles are separate tabs; team definitions are centralized here and tied to one team.',
                  'Buka Peran. Peran aplikasi dan Peran tim berada pada tab terpisah; definisi peran tim dipusatkan di sini dan terkait satu tim.',
                ]
              : [
                  'Open Roles in Admin Console to review application role definitions.',
                  'Buka Peran di Konsol Admin untuk meninjau definisi peran aplikasi.',
                ]
            : [
                'Open Roles and use Team roles. Filter by the relevant team, and make sure the target team is correct before reviewing a definition.',
                'Buka Peran dan gunakan Peran tim. Filter berdasarkan tim terkait dan pastikan tim target benar sebelum meninjau definisi.',
              ],
        ],
        [
          ['Review or define permissions', 'Tinjau atau tentukan izin'],
          [
            'Open role details to inspect the registered permissions and assignments. If authorized to create or edit, select the intended permissions and review the changes before committing. Only permissions you can delegate are offered.',
            'Buka detail peran untuk meninjau izin dan penetapan yang terdaftar. Jika diizinkan membuat atau mengedit, pilih izin yang diperlukan dan tinjau perubahan sebelum menyimpan. Hanya izin yang dapat Anda delegasikan yang ditawarkan.',
          ],
        ],
        [
          [
            'Keep definition and assignment separate',
            'Pisahkan definisi dan penetapan',
          ],
          [
            'Saving a role defines permissions; it does not assign the role to anyone. Inspect View assignments to understand the impact. Archive, restore or duplicate only when available, and protect system roles.',
            'Menyimpan peran menentukan izin; tindakan ini tidak menetapkan peran ke siapa pun. Tinjau Lihat penetapan untuk memahami dampaknya. Arsipkan, pulihkan, atau duplikasi hanya jika tersedia, dan lindungi peran sistem.',
          ],
        ],
      ],
    ),
    topic(
      'modules',
      'management',
      Boxes,
      ['Understand modules and navigation', 'Pahami modul dan navigasi'],
      [
        'Review registered features, availability and navigation.',
        'Tinjau fitur terdaftar, ketersediaan, dan navigasi.',
      ],
      [
        [
          ['Inspect the module catalog', 'Tinjau katalog modul'],
          [
            'Open Modules in Admin Console and review registered modules. Their availability and associated permissions determine which features are offered.',
            'Buka Modul di Konsol Admin dan tinjau modul terdaftar. Ketersediaan dan izin terkait menentukan fitur yang ditawarkan.',
          ],
        ],
        [
          ['Organize navigation if permitted', 'Susun navigasi jika diizinkan'],
          [
            'Use the navigation organizer where offered to arrange groups and module links. Review the changes and save; a visible navigation link never grants additional authorization.',
            'Gunakan pengatur navigasi jika tersedia untuk menyusun grup dan tautan modul. Tinjau perubahan dan simpan; tautan navigasi yang terlihat tidak memberikan otorisasi tambahan.',
          ],
        ],
        [
          ['Respect feature scope', 'Ikuti cakupan fitur'],
          [
            'Keep module availability and role permissions aligned. A user must have the relevant access to perform an operation, regardless of the navigation order.',
            'Selaraskan ketersediaan modul dengan izin peran. Pengguna harus memiliki akses terkait untuk melakukan operasi, terlepas dari urutan navigasi.',
          ],
        ],
      ],
    ),
    topic(
      'logs',
      'system',
      ScrollText,
      ['Activity and Audit Trail', 'Aktivitas dan Jejak Audit'],
      [
        'Inspect permitted events, filter history and export records.',
        'Tinjau peristiwa berizin, filter riwayat, dan ekspor catatan.',
      ],
      [
        [
          ['Choose the history view', 'Pilih tampilan riwayat'],
          [
            'Open Logs in Admin Console and select Activity or Audit Trail, whichever is available to your account. Activity describes operational events; Audit Trail records reviewed security and administrative changes.',
            'Buka Log di Konsol Admin dan pilih Aktivitas atau Jejak Audit yang tersedia untuk akun Anda. Aktivitas menggambarkan peristiwa operasional; Jejak Audit mencatat perubahan keamanan dan administratif yang ditinjau.',
          ],
        ],
        [
          ['Narrow the selection', 'Persempit pilihan'],
          [
            'Use the summary cards and offered search, category, status, scope and date filters. Filters apply to the current permitted history and are reflected in the page URL.',
            'Gunakan kartu ringkasan dan filter pencarian, kategori, status, cakupan serta tanggal yang tersedia. Filter diterapkan pada riwayat berizin saat ini dan tercermin pada URL halaman.',
          ],
        ],
        [
          ['Review details and export', 'Tinjau detail dan ekspor'],
          [
            'Select an event row to see details if permitted. CSV export uses the selected history and permitted fields. Review the resulting file and keep it in the authorized environment; export availability and expiry are controlled by policy.',
            'Pilih baris peristiwa untuk melihat detail jika diizinkan. Ekspor CSV menggunakan riwayat dan kolom yang dipilih serta diizinkan. Tinjau berkas hasil dan simpan di lingkungan berwenang; ketersediaan dan masa berlaku ekspor diatur oleh kebijakan.',
          ],
        ],
      ],
    ),
    topic(
      'analytics',
      'system',
      ChartNoAxesCombined,
      ['Interpret Analytics', 'Interpretasikan Analitik'],
      [
        'Use aggregate measurements to understand module activity and health.',
        'Gunakan pengukuran agregat untuk memahami aktivitas serta kondisi modul.',
      ],
      [
        [
          ['Choose the scope and period', 'Pilih cakupan dan periode'],
          [
            'Open Analytics. Select the date range and permitted scope where available. Use the module comparison to open a module view and Back to return to the overview.',
            'Buka Analitik. Pilih rentang tanggal dan cakupan yang diizinkan jika tersedia. Gunakan perbandingan modul untuk membuka tampilan modul dan Kembali untuk menuju ringkasan.',
          ],
        ],
        [
          ['Read available measurements', 'Baca pengukuran yang tersedia'],
          [
            'Compare request activity, success and latency using the displayed aggregate metrics. Missing samples are not zero activity; health signals are not guaranteed evidence that every operation succeeded.',
            'Bandingkan aktivitas permintaan, keberhasilan dan latensi menggunakan metrik agregat yang ditampilkan. Sampel yang tidak tersedia bukan aktivitas nol; sinyal kondisi layanan bukan jaminan bahwa setiap operasi berhasil.',
          ],
        ],
        [
          [
            'Understand collection and refresh',
            'Pahami pengumpulan dan pembaruan',
          ],
          [
            'Collecting means collection is enabled and the selection has samples. No samples, disabled or unavailable have different meanings; use the status tooltip. Analytics refreshes every minute while visible and on relevant reconnect or focus, not on every event.',
            'Collecting berarti pengumpulan aktif dan pilihan memiliki sampel. Belum ada sampel, nonaktif, atau tidak tersedia memiliki arti berbeda; gunakan tooltip status. Analitik diperbarui setiap menit saat terlihat dan saat koneksi atau fokus kembali, bukan pada setiap peristiwa.',
          ],
        ],
      ],
    ),
    topic(
      'application-settings',
      'system',
      SlidersHorizontal,
      ['Application settings', 'Pengaturan aplikasi'],
      [
        'Review branding, support and application defaults.',
        'Tinjau merek, bantuan, dan default aplikasi.',
      ],
      [
        [
          ['Open Settings → Application', 'Buka Pengaturan → Aplikasi'],
          [
            'Review application identity, support information, branding and default interface preferences. Only controls offered to the current account are available.',
            'Tinjau identitas aplikasi, informasi bantuan, merek, dan preferensi antarmuka default. Hanya kontrol yang ditawarkan untuk akun saat ini yang tersedia.',
          ],
        ],
        [
          ['Edit with care', 'Edit dengan hati-hati'],
          [
            'If permitted, update the intended values and review previews. Locking a preference affects personal preference choices. Review the impact before saving.',
            'Jika diizinkan, perbarui nilai yang diperlukan dan tinjau pratinjau. Mengunci preferensi memengaruhi pilihan preferensi pribadi. Tinjau dampak sebelum menyimpan.',
          ],
        ],
        [
          ['Review changes and history', 'Tinjau perubahan dan riwayat'],
          [
            'Use the page action controls to save or discard edits. Confirm your identity if requested, and use audit information to review the resulting changes.',
            'Gunakan kontrol tindakan halaman untuk menyimpan atau membuang edit. Konfirmasikan identitas jika diminta, dan gunakan informasi audit untuk meninjau perubahan hasil.',
          ],
        ],
      ],
    ),
    topic(
      'authentication-settings',
      'system',
      KeyRound,
      ['Authentication policy', 'Kebijakan autentikasi'],
      [
        'Review sign-in methods, password policy and MFA requirements.',
        'Tinjau metode masuk, kebijakan kata sandi, dan persyaratan MFA.',
      ],
      [
        [
          ['Open Settings → Authentication', 'Buka Pengaturan → Autentikasi'],
          [
            'Review the MFA & security section and currently available sign-in options. Passkeys depend on both server policy and supported deployment/browser capability.',
            'Tinjau bagian MFA & keamanan dan pilihan masuk yang tersedia saat ini. Passkey bergantung pada kebijakan server serta kemampuan deployment/browser yang didukung.',
          ],
        ],
        [
          ['Review password and MFA rules', 'Tinjau aturan kata sandi dan MFA'],
          [
            'If permitted, configure the offered password and authentication rules. Review who is affected by the MFA requirement. Do not change the policy solely to bypass an account’s identity verification.',
            'Jika diizinkan, atur aturan kata sandi dan autentikasi yang ditawarkan. Tinjau siapa yang terdampak persyaratan MFA. Jangan mengubah kebijakan hanya untuk melewati verifikasi identitas akun.',
          ],
        ],
        [
          ['Save deliberately', 'Simpan secara terencana'],
          [
            'Review changed policy values, acknowledge their impact and complete fresh identity verification when required. Use audit history to confirm the change.',
            'Tinjau nilai kebijakan yang berubah, pahami dampaknya, dan selesaikan verifikasi identitas baru jika diwajibkan. Gunakan riwayat audit untuk mengonfirmasi perubahan.',
          ],
        ],
      ],
    ),
    topic(
      'access-settings',
      'system',
      MailPlus,
      ['Registration and access settings', 'Pengaturan pendaftaran dan akses'],
      [
        'Review account registration, invitations and password recovery policy.',
        'Tinjau kebijakan pendaftaran akun, undangan, serta pemulihan kata sandi.',
      ],
      [
        [
          ['Open Settings → Authentication', 'Buka Pengaturan → Autentikasi'],
          [
            'Select Registration & access or Password recovery where the respective settings permission allows. Review the currently available registration and recovery choices.',
            'Pilih Pendaftaran & akses atau Pemulihan kata sandi jika diizinkan izin pengaturan terkait. Tinjau pilihan pendaftaran dan pemulihan yang tersedia saat ini.',
          ],
        ],
        [
          [
            'Choose the allowed entry methods',
            'Pilih metode masuk yang diizinkan',
          ],
          [
            'If authorized, manage public registration, invitations and offered password recovery options. Sign-in verification is still required; enabled registration does not grant unrestricted access.',
            'Jika berwenang, kelola pendaftaran publik, undangan, dan pilihan pemulihan kata sandi yang ditawarkan. Verifikasi masuk tetap diperlukan; pendaftaran aktif tidak memberikan akses tanpa batas.',
          ],
        ],
        [
          [
            'Review affected users before saving',
            'Tinjau pengguna terdampak sebelum menyimpan',
          ],
          [
            'Read warnings and review the impact on new or pending accounts. Confirm the intended change with fresh identity verification if required.',
            'Baca peringatan dan tinjau dampak pada akun baru atau tertunda. Konfirmasikan perubahan yang dimaksud dengan verifikasi identitas baru jika diperlukan.',
          ],
        ],
      ],
    ),
    topic(
      'operations-settings',
      'system',
      SlidersHorizontal,
      ['Operations settings', 'Pengaturan operasi'],
      [
        'Review collection, export policy and visible history.',
        'Tinjau kebijakan pengumpulan, ekspor, dan riwayat yang terlihat.',
      ],
      [
        [
          ['Open Settings → Operations', 'Buka Pengaturan → Operasi'],
          [
            'Review the Analytics, Exports and History sections. The analytics toggle controls collection of new aggregate measurements, and the retention setting controls how long eligible aggregates remain.',
            'Tinjau bagian Analitik, Ekspor, dan Riwayat. Toggle analitik mengatur pengumpulan pengukuran agregat baru, dan pengaturan retensi mengatur berapa lama agregat yang memenuhi syarat dipertahankan.',
          ],
        ],
        [
          [
            'Review export and history policy',
            'Tinjau kebijakan ekspor dan riwayat',
          ],
          [
            'If authorized, configure the offered export availability and expiry and visibility windows for Activity and Audit. Visibility limits are distinct from analytics retention.',
            'Jika berwenang, atur ketersediaan dan masa berlaku ekspor serta jendela visibilitas Aktivitas dan Audit yang ditawarkan. Batas visibilitas berbeda dari retensi analitik.',
          ],
        ],
        [
          [
            'Save with awareness of retention',
            'Simpan dengan memahami retensi',
          ],
          [
            'Shortening analytics retention can remove eligible aggregates; cleanup continues even with collection paused. Review the impact before saving and confirm your identity if requested.',
            'Memperpendek retensi analitik dapat menghapus agregat yang memenuhi syarat; pembersihan tetap berjalan saat pengumpulan dihentikan. Tinjau dampak sebelum menyimpan dan konfirmasikan identitas jika diminta.',
          ],
        ],
      ],
    ),
  ]
  return items.filter((item) => keys.has(item.key))
}
