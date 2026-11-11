# Usulan kontrak login (issue #73)

Halaman login di frontend sudah jadi, tapi backend belum punya endpoint login dan semua request masih pakai header `X-User-Id`. Di dokumen ini aku tulis endpoint yang dipakai frontend, supaya backend bisa menyesuaikan. Kalau ada yang mau diubah (nama field, format token, dan lain-lain), kabari aja nanti frontend yang menyesuaikan.

## Cara kerja di frontend

- Kalau belum ada token dan `VITE_USER_ID` kosong, aplikasi langsung membuka halaman login.
- Kalau `VITE_USER_ID` masih diisi (seperti sekarang di `.env.example`), dashboard tetap terbuka seperti biasa pakai header `X-User-Id`. Jadi alur dev yang sekarang tidak berubah.
- Halaman login tetap bisa dibuka langsung lewat `/login` untuk dicek tampilannya.
- Setelah login berhasil, token disimpan di browser dan semua request berikutnya mengirim header `Authorization: Bearer <token>`. Selama ada token, header `X-User-Id` tidak dikirim.
- Tombol Keluar ada di menu profil, hanya muncul kalau masuk lewat login (bukan mode `VITE_USER_ID`).

## POST /api/auth/login

Request:

```json
{
  "email": "ops.medan1.utama@example.com",
  "password": "rahasia"
}
```

Email sudah di-trim di frontend. Endpoint ini dipanggil tanpa header autentikasi.

Response 200:

```json
{
  "token": "eyJhbGciOi...",
  "user": {
    "id": 4,
    "name": "Budi Santoso",
    "email": "ops.medan1.utama@example.com",
    "role": "uko"
  }
}
```

Yang wajib cuma `token`. Isi `user` boleh mengikuti bentuk `GET /api/me` yang sekarang, karena setelah login frontend tetap memanggil `GET /api/me` untuk mengambil data lengkapnya.

Status error yang sudah ditangani frontend:

| Status | Arti | Pesan di layar |
| --- | --- | --- |
| 400 | Body tidak lengkap | Terjadi kesalahan saat masuk. Coba lagi beberapa saat lagi. |
| 401 | Email atau kata sandi salah | Email atau kata sandi salah. |
| 403 | Akun nonaktif | Akun Anda tidak aktif. Hubungi administrator sistem. |
| 404 | Endpoint belum ada | Layanan masuk belum tersedia. Hubungi administrator sistem. |
| 429 | Terlalu banyak percobaan | Terlalu banyak percobaan masuk. Coba lagi beberapa saat lagi. |
| lainnya | Error server | Terjadi kesalahan saat masuk. Coba lagi beberapa saat lagi. |

Untuk 401 sebaiknya pesannya sama saja baik email tidak terdaftar maupun kata sandi salah, supaya orang tidak bisa menebak email mana yang terdaftar.

## POST /api/auth/logout

Dipanggil dengan header `Authorization: Bearer <token>`, tanpa body. Response cukup 204 atau 200. Kalau gagal pun frontend tetap menghapus token dan kembali ke halaman login.

## Endpoint lain

- Semua endpoint yang sekarang dijaga AuthGuard perlu menerima `Authorization: Bearer <token>`. Selama masa transisi, `X-User-Id` boleh tetap diterima supaya mode dev masih jalan.
- Kalau token kedaluwarsa atau tidak valid, balas 401. Frontend akan menghapus token, kembali ke `/login`, dan menampilkan "Sesi Anda telah berakhir. Silakan masuk kembali."
- 401 dari request yang pakai `X-User-Id` tidak memicu logout, jadi mode dev tidak terpengaruh.

## Data seed

Seed sekarang belum punya kata sandi. Untuk testing mungkin bisa ditambah satu kata sandi default untuk semua akun seed, disimpan dalam bentuk hash. Kalau perlu variabel baru (misalnya secret untuk token atau masa berlaku sesi), tolong ditambahkan juga di `.env.example`.

## Yang tidak berubah

- Tidak ada dependency baru di frontend.
- Tidak ada variabel baru di `.env.example`.
- `VITE_USER_ID` tetap dipakai sampai backend login siap. Setelah siap, cukup dikosongkan supaya aplikasi selalu lewat halaman login.
