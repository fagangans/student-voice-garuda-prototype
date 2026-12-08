const form = document.querySelector('#aspiration');
const senderEmail = document.querySelector('#sender-email');
const subject = document.querySelector('#subject');
const idea = document.querySelector('#idea');
const categoryField = form.querySelector('.topic-field');
const categories = form.elements.category;
const count = document.querySelector('#character-count');
const confirmation = document.querySelector('#confirmation');
const confirmationTitle = document.querySelector('#confirmation-title');
const sendButton = document.querySelector('#send');
const sendLabel = document.querySelector('#send-label');
const status = document.querySelector('#delivery-status');
const endpoint = '/api/aspirasi';
const unavailable = 'Pengiriman aspirasi belum tersedia. Coba lagi nanti.';
let requestId;

const selectedCategory = new URLSearchParams(window.location.search).get('kategori');
const selectedOption = Array.from(categories).find((option) => option.value === selectedCategory);
if (selectedOption) selectedOption.checked = true;

function updateCount() {
  count.textContent = `${idea.value.length} / ${idea.maxLength}`;
}

async function checkDelivery() {
  try {
    const response = await fetch(endpoint, { cache: 'no-store' });
    const data = response.ok && await response.json();
    if (data?.available === true) {
      sendButton.disabled = false;
      status.textContent = '';
      return;
    }
  } catch {
    // The form stays unavailable if the service cannot be reached.
  }
  status.textContent = unavailable;
}

function setSending(sending) {
  sendButton.disabled = sending;
  sendLabel.textContent = sending ? 'Sedang mengirim…' : 'Kirim aspirasi';
  senderEmail.readOnly = sending;
  subject.readOnly = sending;
  idea.readOnly = sending;
  categoryField.disabled = sending;
}

for (const field of [subject, idea]) {
  field.addEventListener('input', () => field.setCustomValidity(''));
}
senderEmail.addEventListener('input', () => senderEmail.setCustomValidity(''));
idea.addEventListener('input', updateCount);
form.addEventListener('input', () => { requestId = undefined; });

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (sendButton.disabled) return;
  for (const field of [subject, idea]) {
    field.setCustomValidity(field.value.trim() ? '' : 'Isi kolom ini sebelum melanjutkan.');
  }
  senderEmail.setCustomValidity(
    /@gmail\.com$/i.test(senderEmail.value.trim()) ? '' : 'Masukkan alamat Gmail yang berakhiran @gmail.com.',
  );
  if (!form.reportValidity()) return;

  requestId ??= crypto.randomUUID();
  const payload = {
    id: requestId,
    senderEmail: senderEmail.value.trim(),
    title: subject.value,
    idea: idea.value,
    category: categories.value,
  };
  status.textContent = '';
  setSending(true);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || result?.accepted !== true) {
      status.textContent = result?.error ?? 'Aspirasi belum terkirim. Coba lagi.';
      return;
    }

    requestId = undefined;
    form.reset();
    updateCount();
    form.hidden = true;
    confirmation.hidden = false;
    confirmationTitle.focus();
  } catch {
    status.textContent = 'Status kiriman belum bisa dikonfirmasi. Coba lagi.';
  } finally {
    setSending(false);
  }
});

document.querySelector('#restart').addEventListener('click', () => {
  confirmation.hidden = true;
  form.hidden = false;
  senderEmail.focus();
});
checkDelivery();
