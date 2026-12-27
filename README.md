# Student Voice Garuda

Ruang usulan umum untuk kegiatan belajar, fasilitas, dan kehidupan asrama SMA Unggul Garuda Belitung Timur. Berita dan contoh di situs bersifat fiktif. Isi aspirasi yang dikirim melalui formulir diteruskan ke pengelola lewat email. Situs tidak menyimpan salinan usulan.

## Menjalankan situs

Jalankan `python3 -m http.server 8000 --directory public` untuk melihat halaman statis. Formulir memerlukan Vercel Function di `api/aspirasi.mjs`, jadi pengiriman dinonaktifkan saat hanya menyajikan halaman statis.

## Mengaktifkan pengiriman di Vercel

Atur variabel berikut untuk lingkungan Production, lalu deploy ulang:

- `ASPIRATION_TO` untuk satu alamat penerima yang disetujui.
- `RESEND_API_KEY` untuk kunci pengiriman Resend. Simpan sebagai variabel sensitif.
- `ASPIRATION_FROM` opsional untuk alamat pengirim pada domain yang sudah diverifikasi di Resend. Jika kosong, formulir memakai `onboarding@resend.dev`, yang hanya bisa mengirim ke alamat milik akun Resend saat tidak ada domain pengirim yang diverifikasi.

Subjek email selalu `[Student Voice] Aspirasi baru` agar mudah disaring di Gmail. Pengiriman hanya diaktifkan ketika kunci dan alamat penerima tersedia.

Logo berasal dari [portal SMA Unggul Garuda](https://smaunggulgaruda.kemdiktisaintek.go.id/img/logo-sug.png). Foto kelas, perpustakaan, dan olahraga adalah ilustrasi.

## Panel Admin MPK

Panel tersedia di `/mpk/`. Halaman publik menampilkan perubahan yang sudah terbit. Admin memilih halaman lalu mengeklik teks, foto, atau judul kabar untuk membuka editor. Draf yang tersimpan muncul di panel Admin lain saat panel memperbarui data, kira-kira setiap 12 detik selama tab aktif. Editor menolak simpan jika bagian yang sama sudah diperbarui sejak dibuka.

- Gunakan **Akun Admin** untuk membuat atau mereset akun. Panel mendukung hingga delapan akun, termasuk Admin utama. Kata sandi minimal 12 karakter. Reset atau pencabutan akses mengakhiri sesi akun terkait.
- **Simpan draf** membagikan hasil edit ke panel, dan **Terbitkan draf** menayangkan isi draf di situs. `MPK_PUBLISH_MODE=immediate` mengaktifkan penerbitan per perubahan.
- Pasang Vercel Blob dengan akses privat. Simpan SHA-256 kode aktivasi acak di variabel sensitif `MPK_SETUP_DIGEST` untuk produksi. Admin utama memilih nama pengguna dan kata sandi melalui formulir aktivasi. Setelah akun utama dibuat, kode aktivasi tidak bisa dipakai kembali.
