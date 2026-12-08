const form = document.querySelector('#aspiration');
const subject = document.querySelector('#subject');
const idea = document.querySelector('#idea');
const categories = form.elements.category;
const count = document.querySelector('#character-count');
const confirmation = document.querySelector('#confirmation');

const selectedCategory = new URLSearchParams(window.location.search).get('kategori');
const selectedOption = Array.from(categories).find((option) => option.value === selectedCategory);
if (selectedOption) selectedOption.checked = true;

function updateCount() {
  count.textContent = `${idea.value.length} / ${idea.maxLength}`;
}

for (const field of [subject, idea]) {
  field.addEventListener('input', () => field.setCustomValidity(''));
}
idea.addEventListener('input', updateCount);

form.addEventListener('submit', (event) => {
  event.preventDefault();
  for (const field of [subject, idea]) {
    field.setCustomValidity(field.value.trim() ? '' : 'Isi kolom ini sebelum melanjutkan.');
  }
  if (!form.reportValidity()) return;

  form.reset();
  updateCount();
  form.hidden = true;
  confirmation.hidden = false;
  document.querySelector('#confirmation-title').focus();
});

document.querySelector('#restart').addEventListener('click', () => {
  confirmation.hidden = true;
  form.hidden = false;
  subject.focus();
});
document.querySelector('#send').disabled = false;
