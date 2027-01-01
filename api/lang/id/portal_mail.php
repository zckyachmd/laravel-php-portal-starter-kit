<?php

return [
    'invitation' => [
        'subject' => 'Undangan akses',
        'title' => 'Anda menerima undangan',
        'body' => 'Administrator yang berwenang mengundang akun Anda yang sudah terdaftar untuk mendapatkan akses tambahan. Masuk sebagai penerima yang dituju dan tinjau penawaran sebelum menerima.',
        'guidance' => 'Membuka undangan tidak memberikan akses. Abaikan pesan ini jika tidak mengharapkannya.',
        'action' => 'Tinjau undangan',
    ],
    'verify' => [
        'subject' => 'Verifikasi alamat email Anda',
        'title' => 'Verifikasi alamat email Anda',
        'body' => 'Konfirmasi bahwa alamat email ini milik Anda. Setelah terverifikasi, Anda dapat melanjutkan pengaturan akun.',
        'action' => 'Verifikasi alamat email',
        'guidance' => 'Jika Anda tidak membuat akun, abaikan email ini.',
    ],
    'reset' => [
        'subject' => 'Atur ulang kata sandi Anda',
        'title' => 'Atur ulang kata sandi Anda',
        'body' => 'Kami menerima permintaan atur ulang kata sandi akun Anda. Gunakan tautan aman berikut untuk memilih kata sandi baru.',
        'action' => 'Atur ulang kata sandi',
        'guidance' => 'Jika Anda tidak meminta atur ulang kata sandi, abaikan email ini. Kata sandi Anda tidak berubah.',
    ],
    'assisted_reset' => [
        'subject' => 'Bantuan atur ulang kata sandi',
        'title' => 'Atur ulang kata sandi Anda',
        'body' => 'Permintaan bantuan pengaturan ulang kata sandi yang berwenang dibuat untuk akun Anda. Jika Anda mengharapkannya, gunakan tautan berikut untuk memilih kata sandi baru.',
        'action' => 'Atur ulang kata sandi',
        'guidance' => 'Jika Anda tidak mengharapkan permintaan ini, abaikan email ini atau hubungi administrator. Kata sandi Anda tidak berubah.',
    ],
    'pending' => [
        'subject' => 'Konfirmasi alamat email baru Anda',
        'title' => 'Konfirmasi email baru Anda',
        'body' => 'Verifikasi alamat email baru ini untuk menyelesaikan permintaan. Alamat email untuk masuk saat ini tidak berubah sampai verifikasi selesai.',
        'action' => 'Verifikasi email baru',
        'guidance' => 'Jika Anda tidak meminta perubahan ini, abaikan email ini.',
    ],
    'changed' => [
        'subject' => 'Email akun Anda telah diubah',
        'title' => 'Email untuk masuk telah diubah',
        'body' => 'Alamat email yang digunakan untuk masuk ke akun Anda telah diubah dan diverifikasi. Pemberitahuan ini dikirim ke alamat email sebelumnya.',
        'guidance' => 'Jika Anda tidak melakukan perubahan ini, segera hubungi administrator.',
    ],
    'announcement' => [
        'subject' => 'Pengumuman baru tersedia',
        'title' => 'Ada pengumuman baru',
        'body' => 'Masuk ke portal untuk membaca pengumuman yang dibagikan dalam ruang kerja yang Anda miliki izinnya.',
        'action' => 'Buka pengumuman',
        'guidance' => 'Anda menerima email pengumuman karena mengaktifkan kategori ini. Atur pilihan di Preferensi Akun.',
    ],
    'expiry' => 'Tautan ini kedaluwarsa :minutes menit setelah dibuat.',
    'expiry_unknown' => 'Jika tautan kedaluwarsa, minta tautan baru.',
    'fallback' => 'Jika tombol tidak berfungsi, salin dan tempel tautan berikut ke browser:',
    'copyright' => '© :year :name. Hak cipta dilindungi.',
];
