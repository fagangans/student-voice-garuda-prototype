const categories = new Set(['', 'Belajar', 'Asrama', 'Fasilitas', 'Konsumsi', 'Kegiatan siswa', 'Lainnya']);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const minute = 60_000;
const requestsByIp = new Map();
let currentWindow = 0;

function reply(body, status = 200, headers) {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', ...headers },
  });
}

async function logDeliveryError(response) {
  const detail = await response.json().catch(() => null);
  const code = typeof detail?.name === 'string' && /^[a-z_]{1,60}$/.test(detail.name)
    ? detail.name : 'unknown';
  const message = typeof detail?.message === 'string' ? detail.message : '';
  const hints = ['idempotency', 'domain', 'api key', 'recipient', 'email address', 'subject', 'sender', 'from', 'text', 'html', 'quota'];
  const matchedHints = hints.filter((hint) => message.toLowerCase().includes(hint));
  console.warn('Aspirasi: layanan email menolak kiriman', response.status, code, matchedHints.join(',') || 'no_hint');
}

function unavailable() {
  return reply({ error: 'Pengiriman aspirasi belum tersedia. Coba lagi nanti.' }, 503);
}

function limitReached(request) {
  const window = Math.floor(Date.now() / minute);
  if (window !== currentWindow) {
    currentWindow = window;
    requestsByIp.clear();
  }
  const ip = request.headers.get('x-vercel-forwarded-for')?.split(',')[0].trim() || 'unknown';
  const count = requestsByIp.get(ip) ?? 0;
  if (count >= 12 || (!count && requestsByIp.size >= 5000)) return true;

  requestsByIp.set(ip, count + 1);
  return false;
}

export function GET() {
  return reply({ available: Boolean(process.env.RESEND_API_KEY && process.env.ASPIRATION_TO) });
}

export async function POST(request) {
  const { RESEND_API_KEY, ASPIRATION_TO, ASPIRATION_FROM } = process.env;
  if (!RESEND_API_KEY || !ASPIRATION_TO) return unavailable();

  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return reply({ error: 'Buka halaman Kirim Aspirasi untuk mengirim usulan.' }, 403);
  }
  if (limitReached(request)) {
    return reply({ error: 'Terlalu banyak kiriman. Coba lagi dalam satu menit.' }, 429, { 'Retry-After': '60' });
  }

  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    return reply({ error: 'Format kiriman tidak didukung.' }, 415);
  }
  if (Number(request.headers.get('content-length')) > 8192) {
    return reply({ error: 'Kiriman terlalu panjang.' }, 413);
  }

  let body;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw) > 8192) return reply({ error: 'Kiriman terlalu panjang.' }, 413);
    body = JSON.parse(raw);
  } catch {
    return reply({ error: 'Kiriman tidak bisa dibaca.' }, 400);
  }

  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  const idea = typeof body?.idea === 'string' ? body.idea.trim() : '';
  const { category, id } = body ?? {};
  if (!title || title.length > 120 || !idea || idea.length > 1000 ||
      !categories.has(category) || typeof id !== 'string' || !uuid.test(id)) {
    return reply({ error: 'Periksa judul, kategori, dan isi usulanmu.' }, 400);
  }

  try {
    const email = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY.trim()}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `student-voice/${id}`,
      },
      body: JSON.stringify({
        from: ASPIRATION_FROM?.trim() || 'Student Voice Garuda <onboarding@resend.dev>',
        to: [ASPIRATION_TO.trim()],
        subject: '[Student Voice] Aspirasi baru',
        text: `Judul: ${title}\nKategori: ${category || 'Tanpa kategori'}\n\n${idea}`,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (email.status === 429) {
      return reply({ error: 'Pengiriman sedang sibuk. Coba lagi dalam satu menit.' }, 429, { 'Retry-After': '60' });
    }
    if (!email.ok) {
      await logDeliveryError(email);
      return unavailable();
    }
    const receipt = await email.json();
    if (typeof receipt?.id === 'string' && receipt.id) return reply({ accepted: true });
  } catch (error) {
    console.warn('Aspirasi: layanan email belum bisa dihubungi', error.name);
  }
  return unavailable();
}
