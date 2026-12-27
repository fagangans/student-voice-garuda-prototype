export const initialPhotos = [
  { src: '/assets/ruang-kelas.jpg', alt: 'Siswa duduk berkelompok di ruang kelas' },
  { src: '/assets/perpustakaan.jpg', alt: 'Deretan rak buku di perpustakaan' },
  { src: '/assets/olahraga.jpg', alt: 'Bola basket di dekat ring' },
];
export const photoSrc = (photo) => photo.src ?? '/api/mpk?photo=' + encodeURIComponent(photo.key);
export const labels = { discussion: 'Sedang dibahas', review: 'Sedang ditinjau', done: 'Selesai', info: 'Informasi' };

export function node(tag, text, className) {
  const result = document.createElement(tag);
  if (text) result.textContent = text;
  if (className) result.className = className;
  return result;
}

export const initialStories = [
  { id: 'perpustakaan', title: 'Usulan agar perpustakaan buka 30 menit lebih lama', date: '2026-12-07', status: 'discussion', summary: 'Tambahan waktu ini diusulkan untuk siswa yang ingin membaca atau meminjam buku setelah kelas.', body: 'MPK sedang membahas tambahan 30 menit setelah kelas. Hari dan jamnya belum ditentukan.', photo: initialPhotos[1], fictional: true },
  { id: 'olahraga', title: 'Lokasi penyimpanan alat olahraga dekat lapangan', date: '2026-12-05', status: 'review', summary: 'Lokasi dekat lapangan sedang dicek.', body: 'MPK sedang mengecek lokasi dekat lapangan yang tidak menghalangi jalan masuk.', photo: null, fictional: true },
  { id: 'ruang-belajar', title: 'Jadwal ruang belajar sudah tersedia di papan asrama', date: '2026-12-02', status: 'done', summary: 'Jadwal pemakaian ruang belajar sudah ditempel.', body: 'Jadwal pemakaian ruang belajar sudah ditempel di papan asrama.', photo: null, fictional: true },
];

