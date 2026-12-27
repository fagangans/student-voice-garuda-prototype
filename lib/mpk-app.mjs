import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { initialStories } from '../public/assets/mpk-types.js';
import { photoKey, referencedPhotos, validateEdit } from './mpk-content.mjs';

const derive = promisify(scrypt);
const hash = (data) => createHash('sha256').update(data).digest('hex');
const sessionAge = 12 * 60 * 60;
const imageLimit = 3 * 1024 * 1024;
const cookieName = '__Host-mpk';
const namePattern = /^[a-z0-9][a-z0-9._-]{2,23}$/;
const authPath = 'accounts.json';
const contentPath = 'content.json';
const newAuth = () => ({ accounts: {}, sessions: {} });
const newContent = () => ({
  draft: Object.fromEntries(initialStories.map((story) => ['story:' + story.id, { value: story, version: '' }])),
  published: {}, revision: '', publishedRevision: '', history: [],
});

class PanelError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function json(data, status = 200, headers = {}) {
  return Response.json(data, { status, headers: {
    'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', ...headers,
  } });
}

function credentials(input) {
  const name = typeof input.name === 'string' ? input.name.trim().toLowerCase() : '';
  const password = input.password;
  if (!namePattern.test(name) || typeof password !== 'string' || password.length < 12 || password.length > 128) {
    throw new PanelError(400, 'Gunakan nama pengguna 3–24 karakter dan kata sandi 12–128 karakter.');
  }
  return { name, password };
}

async function passwordHash(password, salt) {
  return (await derive(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })).toString('hex');
}

async function newAccount(password, owner) {
  const salt = randomBytes(16).toString('hex');
  return { owner, salt, password: await passwordHash(password, salt), version: randomUUID(), attempts: [] };
}

function matches(hashValue, expected) {
  return typeof expected === 'string' && expected.length === hashValue.length &&
    timingSafeEqual(Buffer.from(hashValue), Buffer.from(expected));
}

function sessionId(request) {
  const match = (request.headers.get('cookie') ?? '').match(/(?:^|; )__Host-mpk=([a-f0-9]{64})(?:;|$)/);
  return match ? hash(match[1]) : null;
}

function signedIn(request, auth) {
  const id = sessionId(request);
  const session = id ? auth.sessions[id] : null;
  if (!session || session.expires <= Date.now()) return null;
  const account = auth.accounts[session.name];
  return account?.version === session.version ? { name: session.name, owner: account.owner, id } : null;
}

function cookie(token, seconds) {
  return `${cookieName}=${token}; Secure; HttpOnly; Path=/; SameSite=Strict; Max-Age=${seconds}`;
}

export function createPanel({ store, setupDigest, publishImmediately = false, accountLimit = 8 }) {
  async function read(path, empty, options) {
    const entry = await store.read(path, options);
    return entry ? { data: await new Response(entry.stream).json(), etag: entry.etag } : { data: empty(), etag: null };
  }

  async function update(path, empty, change) {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const { data, etag } = await read(path, empty, { forWrite: true });
      const result = change(data);
      if (await store.write(path, JSON.stringify(data), 'application/json', etag)) return result;
    }
    throw new PanelError(409, 'Perubahan lain sedang disimpan. Coba lagi.');
  }

  function issue(auth, name, token) {
    const now = Date.now();
    const account = auth.accounts[name];
    auth.sessions = Object.fromEntries(Object.entries(auth.sessions).filter(([, s]) =>
      s.expires > now && auth.accounts[s.name]?.version === s.version));
    const forAccount = Object.entries(auth.sessions).filter(([, s]) => s.name === name);
    for (const [id] of forAccount.slice(0, Math.max(0, forAccount.length - 7))) delete auth.sessions[id];
    auth.sessions[hash(token)] = { name, version: account.version, seen: now, expires: now + sessionAge * 1000 };
  }

  async function login(input) {
    const { name, password } = credentials(input);
    const token = randomBytes(32).toString('hex');
    if (input.action === 'setup') {
      if (!setupDigest || typeof input.code !== 'string' || !matches(hash(input.code), setupDigest)) {
        throw new PanelError(403, 'Kode aktivasi tidak valid.');
      }
      const account = await newAccount(password, true);
      await update(authPath, newAuth, (auth) => {
        if (Object.keys(auth.accounts).length) throw new PanelError(409, 'Panel sudah diaktifkan.');
        auth.accounts[name] = account;
        issue(auth, name, token);
      });
    } else {
      const invalid = () => new PanelError(401, 'Nama pengguna atau kata sandi salah.');
      const { data: snapshot } = await read(authPath, newAuth);
      if (!Object.hasOwn(snapshot.accounts, name)) throw invalid();
      const account = await update(authPath, newAuth, (auth) => {
        if (!Object.hasOwn(auth.accounts, name)) throw invalid();
        const current = auth.accounts[name];
        const now = Date.now();
        current.attempts = current.attempts.filter((time) => time > now - 60_000);
        if (current.attempts.length >= 10) throw new PanelError(429, 'Terlalu banyak percobaan. Tunggu satu menit.');
        current.attempts.push(now);
        return current;
      });
      if (!matches(await passwordHash(password, account.salt), account.password)) throw invalid();
      await update(authPath, newAuth, (auth) => {
        if (auth.accounts[name]?.version !== account.version) throw invalid();
        auth.accounts[name].attempts = [];
        issue(auth, name, token);
      });
    }
    return json({ ok: true }, 200, { 'Set-Cookie': cookie(token, sessionAge) });
  }

  async function upload(request) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(request.headers.get('content-type'))) {
      throw new PanelError(415, 'Pilih foto JPEG, PNG, atau WebP.');
    }
    const bytes = Buffer.from(await request.arrayBuffer());
    if (bytes.length > imageLimit) throw new PanelError(413, 'Foto maksimal 3 MB.');
    let webp;
    try {
      webp = await sharp(bytes, { limitInputPixels: 24_000_000 }).rotate()
        .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 83 }).toBuffer();
    } catch {
      throw new PanelError(400, 'Foto tidak bisa dibaca.');
    }
    const key = randomUUID();
    if (!await store.write('photos/' + key, webp, 'image/webp')) throw new PanelError(409, 'Unggah kembali foto.');
    return json({ key });
  }

  async function edit(user, input) {
    const { key, version, action } = input;
    let value;
    if (action === 'edit') {
      try { value = validateEdit(key, input.value); }
      catch (error) { throw new PanelError(400, error.message); }
      const entries = { [key]: { value } };
      const photos = await Promise.all(referencedPhotos(entries).map((photo) => store.read('photos/' + photo.key)));
      await Promise.all(photos.map((photo) => photo?.stream.cancel()));
      if (photos.includes(null)) throw new PanelError(400, 'Foto belum tersedia.');
    }
    await update(contentPath, newContent, (content) => {
      if (action === 'publish') {
        if (version !== content.revision) throw new PanelError(409, 'Draf sudah berubah. Tinjau perubahan terbaru sebelum menerbitkan.');
      } else {
        if ((content.draft[key]?.version ?? '') !== version) {
          throw new PanelError(409, 'Admin lain mengubah bagian ini. Salin teksmu, tutup editor, lalu buka bagian terbaru.');
        }
        if (key.startsWith('story:') && !content.draft[key] && Object.keys(content.draft).filter((id) => id.startsWith('story:')).length >= 100) {
          throw new PanelError(400, 'Batas 100 kabar tercapai.');
        }
        content.draft[key] = { value, version: randomUUID() };
        content.revision = randomUUID();
        if (publishImmediately) {
          content.published[key] = content.draft[key];
          content.publishedRevision = content.revision;
        }
      }
      if (action === 'publish') {
        content.published = content.draft;
        content.publishedRevision = content.revision;
      }
      content.history = [{ by: user.name, key: action === 'publish' ? 'publish' : key, at: new Date().toISOString() }, ...content.history.slice(0, 29)];
    });
    return json({ ok: true });
  }

  async function get(request, url) {
    if (url.searchParams.get('view') === 'public') {
      const { data: content } = await read(contentPath, newContent);
      return json({ entries: Object.fromEntries(Object.entries(content.published).filter(([, entry]) => entry.version).map(([key, entry]) => [key, { value: entry.value }])) });
    }
    const { data: auth } = await read(authPath, newAuth);
    const user = signedIn(request, auth);
    if (url.searchParams.has('photo')) {
      const key = url.searchParams.get('photo');
      if (!photoKey.test(key)) return json({}, 404);
      if (!user) {
        const { data: content } = await read(contentPath, newContent);
        if (!referencedPhotos(content.published).some((photo) => photo.key === key)) return json({}, 404);
      }
      const photo = await store.read('photos/' + key);
      return photo ? new Response(photo.stream, { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } }) : json({}, 404);
    }
    if (!user) return json({ setup: Boolean(setupDigest) && !Object.keys(auth.accounts).length }, 401);
    const { data: content } = await read(contentPath, newContent);
    const online = [...new Set(Object.values(auth.sessions).filter((s) =>
      s.expires > Date.now() && s.seen > Date.now() - 55_000 && auth.accounts[s.name]?.version === s.version).map((s) => s.name))];
    return json({
      user: { name: user.name, owner: user.owner }, online, publishImmediately, content, accountLimit,
      ...(user.owner ? { accounts: Object.keys(auth.accounts).filter((name) => name !== user.name) } : {}),
    });
  }

  async function post(request, url) {
    if (request.headers.get('origin') !== url.origin) throw new PanelError(403, 'Permintaan tidak diizinkan.');
    const isPhoto = url.searchParams.has('upload');
    if (Number(request.headers.get('content-length')) > (isPhoto ? imageLimit : 64_000)) throw new PanelError(413, 'Kiriman terlalu besar.');
    let input;
    if (!isPhoto) {
      if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') throw new PanelError(415, 'Format kiriman tidak didukung.');
      try {
        const body = await request.text();
        if (Buffer.byteLength(body) > 64_000) throw new PanelError(413, 'Kiriman terlalu besar.');
        input = JSON.parse(body);
      } catch (error) {
        if (error instanceof PanelError) throw error;
        throw new PanelError(400, 'Kiriman tidak bisa dibaca.');
      }
      if (!input || typeof input !== 'object') throw new PanelError(400, 'Kiriman tidak valid.');
      if (input.action === 'setup' || input.action === 'login') return login(input);
    }
    const { data: auth } = await read(authPath, newAuth);
    const user = signedIn(request, auth);
    if (!user) throw new PanelError(401, 'Masuk lagi untuk membuka panel.');
    if (isPhoto) return upload(request);
    if (input.action === 'edit' || input.action === 'publish') return edit(user, input);
    if (input.action === 'presence' || input.action === 'logout') {
      if (input.action === 'presence' && Date.now() - auth.sessions[user.id].seen < 22_000) return json({ ok: true });
      await update(authPath, newAuth, (current) => {
        if (!signedIn(request, current)) return;
        if (input.action === 'logout') delete current.sessions[user.id];
        else current.sessions[user.id].seen = Date.now();
      });
      return input.action === 'logout' ? json({ ok: true }, 200, { 'Set-Cookie': cookie('', 0) }) : json({ ok: true });
    }
    if (['account', 'revoke'].includes(input.action)) {
      if (!user.owner) throw new PanelError(403, 'Hanya admin utama yang bisa mengelola akun.');
      const name = typeof input.name === 'string' ? input.name.trim().toLowerCase() : '';
      if (!namePattern.test(name) || name === user.name) throw new PanelError(400, 'Pilih nama pengguna admin.');
      const account = input.action === 'account' ? await newAccount(credentials(input).password, false) : null;
      await update(authPath, newAuth, (current) => {
        if (!signedIn(request, current)?.owner) throw new PanelError(403, 'Akses admin utama diperlukan.');
        if (account) {
          if (!Object.hasOwn(current.accounts, name) && Object.keys(current.accounts).length >= accountLimit) {
            throw new PanelError(400, 'Jumlah akun sudah mencapai batas.');
          }
          current.accounts[name] = account;
        } else delete current.accounts[name];
        for (const [id, session] of Object.entries(current.sessions)) {
          if (session.name === name) delete current.sessions[id];
        }
      });
      return json({ ok: true });
    }
    throw new PanelError(400, 'Tindakan tidak tersedia.');
  }

  return async (request) => {
    const url = new URL(request.url);
    try {
      if (request.method === 'GET') return await get(request, url);
      if (request.method === 'POST') return await post(request, url);
      return json({ error: 'Metode tidak didukung.' }, 405);
    } catch (error) {
      if (error instanceof PanelError) return json({ error: error.message }, error.status);
      console.error('MPK storage or runtime error', error?.name);
      return json({ error: 'Panel belum bisa memuat data. Coba lagi.' }, 503);
    }
  };
}
