const categories = new Set(['', 'Belajar', 'Asrama', 'Fasilitas', 'Konsumsi', 'Kegiatan siswa', 'Lainnya']);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const gmailAddress = /^[a-z0-9]+(?:\.[a-z0-9]+)*(?:\+[a-z0-9.!#$%&'*+/=?^_`{|}~-]+)?@gmail\.com$/i;
const minute = 60_000;
const requestsByIp = new Map();
let currentWindow = 0;

const emailEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeEmailText(text) {
  return text.replace(/[&<>"']/g, (character) => emailEntities[character]);
}

function formatAspirationEmail({ title, idea, category, senderEmail }) {
  const topic = category || 'Tanpa kategori';
  return {
    text: `Garuda × MPK\nNotifikasi Student Voice\n\nJudul: ${title}\nKategori: ${topic}\nGmail pengirim: ${senderEmail}\n\n${idea}\n\nAlamat Gmail diisi oleh pengirim dan belum diverifikasi.`,
    html: `<!doctype html>
<html lang="id">
  <body style="margin:0;background-color:#f6f4ef;color:#262723;font-family:Arial,sans-serif">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#f6f4ef">
      <tr><td align="center" style="padding:24px 12px">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="max-width:600px;border:1px solid #ded9d0">
          <tr><td bgcolor="#781f25" style="padding:20px 24px;color:#ffffff">
            <table role="presentation" cellspacing="0" cellpadding="0">
              <tr>
                <td width="58" valign="middle">
                  <img src="https://student-voice-garuda-prototype.vercel.app/assets/logo-garuda.png" alt="" width="44" height="30" style="display:block;background-color:#ffffff;padding:3px">
                </td>
                <td valign="middle" style="font-family:Arial,sans-serif;color:#ffffff">
                  <p style="margin:0;font-size:13px;line-height:1.4">Student Voice</p>
                  <p style="margin:3px 0 0;font-size:21px;line-height:1.3"><strong>Garuda × MPK</strong></p>
                </td>
              </tr>
            </table>
          </td></tr>
          <tr><td style="padding:24px;font-family:Arial,sans-serif;overflow-wrap:anywhere">
            <p style="margin:0 0 8px;color:#59554e;font-size:13px;line-height:1.5">Aspirasi baru</p>
            <h1 style="margin:0 0 12px;color:#262723;font-size:24px;line-height:1.3">${escapeEmailText(title)}</h1>
            <p style="margin:0 0 6px;color:#59554e;font-size:14px;line-height:1.5">Kategori: ${escapeEmailText(topic)}</p>
            <p style="margin:0 0 18px;color:#59554e;font-size:14px;line-height:1.5">Gmail pengirim: ${escapeEmailText(senderEmail)}</p>
            <div style="border-top:1px solid #ded9d0;padding-top:18px;color:#262723;font-size:16px;line-height:1.6">${escapeEmailText(idea).replace(/\r\n|\r|\n/g, '<br>')}</div>
          </td></tr>
          <tr><td bgcolor="#f6f4ef" style="padding:12px 24px;border-top:1px solid #ded9d0;color:#59554e;font-size:13px;line-height:1.45">Alamat Gmail diisi oleh pengirim dan belum diverifikasi.<br>Student Voice Garuda · Inisiatif siswa</td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`,
  };
}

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

  const senderEmail = typeof body?.senderEmail === 'string' ? body.senderEmail.trim() : '';
  if (senderEmail.length > 74 || !gmailAddress.test(senderEmail)) {
    return reply({ error: 'Masukkan alamat Gmail yang berakhiran @gmail.com.' }, 400);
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
        reply_to: senderEmail,
        ...formatAspirationEmail({ title, idea, category, senderEmail }),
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
