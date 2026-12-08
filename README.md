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
