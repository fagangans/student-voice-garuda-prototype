import { initialPhotos as originalPhotos } from "../public/assets/mpk-types.js";

export const photoKey = /^[0-9a-f-]{36}$/;
const copyKeys = new Set([
  'home-school', 'home-title', 'home-intro', 'home-topics', 'home-news',
  'home-belajar', 'home-belajar-info', 'home-asrama', 'home-asrama-info',
  'home-fasilitas', 'home-fasilitas-info', 'home-konsumsi', 'home-konsumsi-info',
  'form-title', 'form-intro', 'form-checklist', 'news-title', 'news-more',
  'guide-title', 'guide-intro', 'guide-steps', 'guide-example', 'guide-example-text',
  'guide-example-title', 'guide-offline', 'guide-offline-text', 'guide-faq',
  'guide-step-topics', 'guide-step-situation', 'guide-step-change',
  'guide-faq-topics', 'guide-faq-topics-text',
]);
const statuses = new Set(['discussion', 'review', 'done', 'info']);

export function checkedText(value, max) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new Error('Isi teks sesuai batas panjang kolom.');
  return value.trim();
}

function validatePhoto(photo) {
  const sources = originalPhotos.some((original) => original.src === photo?.src);
  if (!sources && !photoKey.test(photo?.key ?? '')) throw new Error('Pilih foto dari editor.');
  const alt = checkedText(photo.alt, 160);
  return sources ? { src: photo.src, alt } : { key: photo.key, alt };
}

export function validateEdit(key, value) {
  if (typeof key !== 'string') throw new Error('Pilih bagian yang akan diedit.');
  if (key.startsWith('copy:') && copyKeys.has(key.slice(5))) {
    if (!['inherit', 'left', 'center', 'right'].includes(value?.align)) throw new Error('Perataan teks tidak tersedia.');
    return { text: checkedText(value.text, 500), align: value.align };
  }
  if (key === 'hero' && Array.isArray(value) && value.length === 3) return value.map(validatePhoto);
  if (key.startsWith('story:') && /^[a-z0-9-]{1,60}$/.test(key.slice(6))) {
    if (value === null) return null;
    const { date, status, title, summary, body, fictional, photo } = value ?? {};
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date || !statuses.has(status) || typeof fictional !== 'boolean') {
      throw new Error('Periksa tanggal, status, dan label contoh.');
    }
    return { id: key.slice(6), date, status, title: checkedText(title, 140), summary: checkedText(summary, 260), body: checkedText(body, 8000), fictional, photo: photo ? validatePhoto(photo) : null };
  }
  throw new Error('Bagian ini tidak tersedia di editor.');
}

export function referencedPhotos(entries) {
  return [
    ...(entries.hero?.value ?? []),
    ...Object.entries(entries).filter(([key]) => key.startsWith('story:')).map(([, entry]) => entry.value?.photo),
  ].filter((photo) => photo?.key);
}
