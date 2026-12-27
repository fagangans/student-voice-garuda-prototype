import { initialPhotos, labels, node, photoSrc } from './mpk-types.js';

const $ = (id) => document.getElementById(id);
const surface = $('surface');
const editor = $('editor');
const access = $('access-form');
const form = $('edit-form');
const pages = { '/': 'Beranda', '/kabar/': 'Kabar MPK', '/aspirasi/': 'Kirim Aspirasi', '/panduan/': 'Panduan' };
const slots = ['Kiri besar', 'Kanan atas', 'Kanan bawah'];
let state, selection;
let busy = false;
let activePage = '/';

function note(message, error = false, target = editor.open ? $('edit-message') : $('message')) {
  target.textContent = message;
  target.dataset.error = String(error);
}

async function request(action, data = {}) {
  const response = await fetch('/api/mpk', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...data }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error ?? 'Panel tidak bisa terhubung.');
  return result;
}

async function run(operation) {
  if (busy) return;
  busy = true;
  const buttons = [...document.querySelectorAll('button:not(:disabled)')];
  buttons.forEach((button) => { button.disabled = true; });
  try { await operation(); }
  catch (error) { note(error.message, true); }
  finally {
    busy = false;
    buttons.forEach((button) => { button.disabled = false; });
    updatePublish();
  }
}

function updatePublish() {
  if (state) $('publish').disabled = state.content.revision === state.content.publishedRevision;
}

function displayPreview(entries = state?.content.draft) {
  if (entries) surface.contentWindow.postMessage({ type: 'mpk-preview', entries }, location.origin);
}

function showPage(path) {
  activePage = path;
  for (const button of document.querySelectorAll('[data-page]')) {
    button.setAttribute('aria-pressed', String(button.dataset.page === path));
  }
  surface.src = path + '?mpk-editor=1';
}

function displayHistory(history) {
  const timeFormat = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'short', timeStyle: 'short' });
  $('history').replaceChildren(...history.map(({ by, key, at }) => {
    const label = key === 'publish' ? 'menerbitkan draf' : key === 'hero' ? 'mengubah foto Beranda'
      : key.startsWith('story:') ? 'mengubah kabar' : 'mengubah teks';
    return node('li', `${by} ${label} · ${timeFormat.format(new Date(at))} WIB`);
  }));
}

function displayAccounts(accounts) {
  const list = $('account-list');
  if (list.dataset.accounts === JSON.stringify(accounts)) return;
  list.dataset.accounts = JSON.stringify(accounts);
  list.replaceChildren(...accounts.map((name) => {
    const row = node('li', name + ' ');
    const revoke = node('button', 'Cabut akses', 'button secondary');
    revoke.type = 'button';
    revoke.setAttribute('aria-label', 'Cabut akses ' + name);
    revoke.onclick = () => {
      if (!confirm('Cabut akses untuk ' + name + '?')) return;
      run(async () => {
        await request('revoke', { name });
        await refresh();
        note('Akses dicabut.');
      });
    };
    row.append(revoke);
    return row;
  }));
}

async function refresh() {
  const response = await fetch('/api/mpk', { cache: 'no-store' });
  const data = await response.json().catch(() => null);
  if (response.status === 401 && data) {
    const wasSignedIn = Boolean(state);
    state = null;
    if (editor.open) editor.close();
    $('workspace').hidden = true;
    $('logout').hidden = true;
    $('access').hidden = false;
    $('setup-box').hidden = !data.setup;
    $('setup-code').required = Boolean(data.setup);
    $('password').autocomplete = data.setup ? 'new-password' : 'current-password';
    $('access-title').textContent = data.setup ? 'Aktifkan akun Admin utama' : 'Masuk sebagai Admin';
    $('access-submit').textContent = data.setup ? 'Aktifkan panel' : 'Masuk';
    note(wasSignedIn ? 'Sesi berakhir. Masuk lagi.' : '');
    return;
  }
  if (!response.ok || !data) throw new Error(data?.error ?? 'Panel belum tersedia.');
  const first = !state;
  state = data;
  $('access').hidden = true;
  $('workspace').hidden = false;
  $('logout').hidden = false;
  $('username').textContent = 'Admin · ' + data.user.name;
  $('online').textContent = 'Aktif · ' + data.online.join(', ');
  $('account-tools').hidden = !data.user.owner;
  $('publish').hidden = data.publishImmediately;
  $('save').textContent = data.publishImmediately ? 'Simpan dan terbitkan' : 'Simpan draf';
  $('workflow').textContent = data.publishImmediately
    ? 'Perubahan yang disimpan langsung tayang di situs.'
    : 'Perubahan tersimpan dibagikan ke Admin lain. Klik Terbitkan draf untuk menayangkannya di situs.';
  updatePublish();
  displayHistory(data.content.history);
  if (data.user.owner) displayAccounts(data.accounts);
  if (first) showPage(activePage);
  if (!editor.open) displayPreview();
}

function field(label, name, tag, value, options = {}) {
  const wrapper = node('div');
  const control = node(tag);
  control.name = name;
  control.id = 'edit-' + name;
  Object.assign(control, options);
  if (control.type !== 'file') control.value = value ?? '';
  const caption = node('label', label);
  caption.htmlFor = control.id;
  wrapper.append(caption, control);
  $('fields').append(wrapper);
  return control;
}

function selectField(label, name, value, options) {
  const select = field(label, name, 'select', '');
  for (const [key, text] of options) select.add(new Option(text, key));
  select.value = value;
  return select;
}

function photoInput(onUpload) {
  const input = field('Unggah foto JPEG, PNG, atau WebP · maks. 3 MB', 'photo', 'input', '', {
    type: 'file', accept: 'image/jpeg,image/png,image/webp',
  });
  input.onchange = () => {
    const file = input.files[0];
    if (!file) return;
    run(async () => {
      if (file.size > 3 * 1024 * 1024) throw new Error('Foto maksimal 3 MB.');
      const response = await fetch('/api/mpk?upload=1', {
        method: 'POST', headers: { 'Content-Type': file.type }, body: file,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.key) throw new Error(data?.error ?? 'Foto belum terunggah.');
      onUpload({ key: data.key, alt: '' });
      note('Foto siap. Isi deskripsinya sebelum menyimpan.');
    });
  };
}

function openEditor(key, text) {
  const [section, id] = key.split(':');
  const draftKey = section === 'hero' ? 'hero' : key;
  const existing = state.content.draft[draftKey];
  selection = { key: draftKey, version: existing?.version ?? '' };
  $('fields').replaceChildren();
  $('delete-story').hidden = true;
  note('', false, $('edit-message'));
  if (section === 'copy') {
    $('editor-title').textContent = 'Edit teks';
    const value = existing?.value ?? { text, align: 'inherit' };
    const input = field('Teks', 'text', 'textarea', value.text, { rows: 5, required: true, maxLength: 500 });
    const align = selectField('Perataan', 'align', value.align,
      [['inherit', 'Bawaan halaman'], ['left', 'Kiri'], ['center', 'Tengah'], ['right', 'Kanan']]);
    selection.value = () => ({ text: input.value, align: align.value });
    $('fields').oninput = () => displayPreview({ ...state.content.draft, [key]: { value: selection.value() } });
  }
  if (section === 'hero') {
    $('fields').oninput = null;
    let index = Number(id);
    const photos = structuredClone(existing?.value ?? initialPhotos);
    function showPhoto() {
      const box = $('fields');
      box.replaceChildren();
      $('editor-title').textContent = 'Edit foto · ' + slots[index];
      const image = node('img');
      image.src = photoSrc(photos[index]);
      image.alt = photos[index].alt;
      box.append(image);
      const alt = field('Deskripsi foto', 'alt', 'input', photos[index].alt, { required: true, maxLength: 160 });
      alt.oninput = () => { photos[index].alt = alt.value; };
      photoInput((photo) => {
        photos[index] = photo;
        showPhoto();
        displayPreview({ ...state.content.draft, hero: { value: photos } });
      });
      const swap = selectField('Tukar posisi', 'position', '', [['', 'Pilih posisi'], ...slots.flatMap((label, number) => number === index ? [] : [[String(number), label]])]);
      swap.onchange = () => {
        if (swap.value === '' || !alt.reportValidity()) return;
        const next = Number(swap.value);
        [photos[index], photos[next]] = [photos[next], photos[index]];
        index = next;
        showPhoto();
        displayPreview({ ...state.content.draft, hero: { value: photos } });
      };
    }
    selection.value = () => photos;
    showPhoto();
  }
  if (section === 'story') {
    $('fields').oninput = null;
    const story = existing?.value;
    $('editor-title').textContent = story ? 'Edit kabar' : 'Tambah kabar';
    $('delete-story').hidden = !story;
    const title = field('Judul', 'title', 'input', story?.title, { required: true, maxLength: 140 });
    const today = new Intl.DateTimeFormat('en-CA', { dateStyle: 'short', timeZone: 'Asia/Jakarta' }).format(new Date());
    const date = field('Tanggal', 'date', 'input', story?.date ?? today, { type: 'date', required: true });
    const status = selectField('Status', 'status', story?.status ?? 'info', Object.entries(labels));
    const summary = field('Ringkasan', 'summary', 'textarea', story?.summary, { rows: 2, required: true, maxLength: 260 });
    const body = field('Isi kabar', 'body', 'textarea', story?.body, { rows: 6, required: true, maxLength: 8000 });
    const fictional = field('Contoh fiktif', 'fictional', 'input', '', { type: 'checkbox', checked: Boolean(story?.fictional) });
    let photo = story?.photo ?? null;
    let alt;
    const photoBox = node('div');
    photoInput((uploaded) => { photo = uploaded; showStoryPhoto(); });
    $('fields').append(photoBox);
    function showStoryPhoto() {
      photoBox.replaceChildren();
      if (!photo) return;
      const image = node('img');
      image.src = photoSrc(photo);
      image.alt = photo.alt;
      const description = field('Deskripsi foto kabar', 'story-alt', 'input', photo.alt, { required: true, maxLength: 160 });
      photoBox.append(image, description.parentElement);
      alt = description;
      const remove = node('button', 'Lepas foto', 'button secondary');
      remove.type = 'button';
      remove.onclick = () => { photo = null; showStoryPhoto(); };
      photoBox.append(remove);
    }
    showStoryPhoto();
    selection.value = () => ({
      title: title.value, date: date.value, status: status.value, summary: summary.value, body: body.value, fictional: fictional.checked,
      photo: photo ? { ...photo, alt: alt.value } : null,
    });
  }
  editor.showModal();
}

function save(value) {
  run(async () => {
    await request('edit', { key: selection.key, version: selection.version, value });
    editor.close();
    await refresh();
    note(state?.publishImmediately ? 'Perubahan sudah tayang.' : 'Draf tersimpan dan dibagikan ke Admin.');
  });
}

access.onsubmit = (event) => {
  event.preventDefault();
  run(async () => {
    await request($('setup-box').hidden ? 'login' : 'setup', Object.fromEntries(new FormData(access)));
    access.reset();
    await refresh();
    note('');
  });
};
$('account-form').onsubmit = (event) => {
  event.preventDefault();
  const current = event.currentTarget;
  const data = Object.fromEntries(new FormData(current));
  if (state.accounts.includes(data.name.trim().toLowerCase()) && !confirm('Ganti kata sandi dan akhiri sesi admin ini?')) return;
  run(async () => {
    await request('account', data);
    current.reset();
    await refresh();
    note('Akun tersimpan.');
  });
};
$('logout').onclick = () => run(async () => { await request('logout'); state = null; await refresh(); });
$('publish').onclick = () => {
  if (!confirm('Terbitkan seluruh perubahan draf ke situs?')) return;
  const version = state.content.revision;
  run(async () => {
    await request('publish', { version });
    await refresh();
    note('Draf sudah tayang.');
  });
};
$('add-story').onclick = () => {
  if (activePage !== '/kabar/') showPage('/kabar/');
  openEditor('story:' + crypto.randomUUID());
};
$('close').onclick = () => { if (!busy) editor.close(); };
editor.addEventListener('cancel', (event) => { if (busy) event.preventDefault(); });
editor.addEventListener('close', () => { selection = null; displayPreview(); refresh().catch(() => {}); });
form.onsubmit = (event) => { event.preventDefault(); save(selection.value()); };
$('delete-story').onclick = () => { if (confirm('Hapus kabar ini?')) save(null); };
surface.addEventListener('load', () => displayPreview());
for (const button of document.querySelectorAll('[data-page]')) button.onclick = () => showPage(button.dataset.page);
window.addEventListener('message', (event) => {
  if (!state || editor.open || busy || event.origin !== location.origin || event.source !== surface.contentWindow || event.data?.type !== 'mpk-pick') return;
  openEditor(event.data.key, event.data.text);
});
setInterval(async () => {
  if (!state || busy || document.visibilityState !== 'visible') return;
  try {
    await request('presence');
    await refresh();
  } catch {
    await refresh().catch(() => {});
  }
}, 12_000);
refresh().catch((error) => note(error.message, true));
