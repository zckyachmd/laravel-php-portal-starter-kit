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

Vite meneruskan permintaan API ke Laravel. Lihat [panduan pengembangan](../docs/DEVELOPMENT.md#web) dan [standar desain](DESIGN.md).

Jalankan `npm run quality` dan `npm run build` sebelum mengirim perubahan. Rute berada di [router.tsx](src/app/router.tsx) dan provider di [providers.tsx](src/app/providers.tsx).
