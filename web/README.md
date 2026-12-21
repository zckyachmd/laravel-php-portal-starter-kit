# Web

Frontend React dan TypeScript untuk monorepo ini. Aplikasi menggunakan Vite,
TanStack Router (code-based routing), dan TanStack Query. Backend Laravel berada
pada direktori `../api` dan dijalankan secara terpisah.

## Memulai

Gunakan Node.js yang didukung oleh Vite (lihat `engines` pada paket Vite), lalu:

```sh
npm ci
npm run dev
```

Vite akan menampilkan alamat server pengembangan di terminal. Konfigurasi akses
API, termasuk URL dan autentikasi, dapat ditambahkan sesuai kebutuhan backend.

## Perintah

- `npm run build` — memeriksa TypeScript dan membuat build produksi di `dist`.
- `npm run preview` — melihat hasil build secara lokal.
- `npm run typecheck` — memeriksa TypeScript.
- `npm run lint` — menjalankan Oxlint.
- `npm run format` / `npm run format:check` — memformat atau memeriksa format Prettier.

Tambahkan rute pada `src/router.tsx`. `QueryClientProvider` dipasang pada
`src/main.tsx` sehingga TanStack Query tersedia untuk seluruh aplikasi.
