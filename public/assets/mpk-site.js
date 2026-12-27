import { initialStories, labels, node, photoSrc } from './mpk-types.js';

const editing = window.top !== window && new URLSearchParams(location.search).has('mpk-editor');
const defaults = new WeakMap();
let storyVersion;
const dateFormat = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: 'UTC' });

function picture(photo) {
  const img = node('img');
  img.src = photoSrc(photo);
  img.alt = photo.alt;
  return img;
}

function storyList(entries) {
  const stories = new Map(initialStories.map((story) => [story.id, story]));
  for (const [key, entry] of Object.entries(entries)) {
    if (!key.startsWith('story:')) continue;
    if (entry.value) stories.set(key.slice(6), entry.value);
    else stories.delete(key.slice(6));
  }
  return [...stories.values()].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

function mark(element, key, label) {
  if (!editing) return;
  element.dataset.edit = key;
  element.tabIndex = 0;
  if (element.tagName !== 'A') element.setAttribute('role', 'button');
  element.setAttribute('aria-label', label);
}

function status(story) {
  return node('span', labels[story.status] + (story.fictional ? ' · Contoh fiktif' : ''), 'status-' + story.status);
}

function date(story) {
  const time = node('time', dateFormat.format(new Date(story.date)));
  time.dateTime = story.date;
  return time;
}

function updateNews(entries) {
  const masthead = document.querySelector('.journal-masthead');
  const home = document.querySelector('.news');
  if (!masthead && !home) return;
  const version = JSON.stringify(Object.entries(entries).filter(([key]) => key.startsWith('story:')));
  if (version === storyVersion || (!editing && !Object.keys(entries).some((key) => key.startsWith('story:')))) return;
  storyVersion = version;
  const [lead, ...rest] = storyList(entries);
  if (home) {
    home.querySelectorAll('.news-row, .section-heading .hint').forEach((child) => child.remove());
    for (const story of [lead, ...rest].filter(Boolean).slice(0, 2)) {
      const row = node('article', '', 'news-row');
      if (story.photo) row.append(picture(story.photo));
      const text = node('div');
      const link = node('a', story.title);
      link.href = '/kabar/#' + story.id;
      mark(link, 'story:' + story.id, 'Edit kabar: ' + story.title);
      const title = node('h3');
      title.append(link);
      text.append(status(story), title, node('p', story.summary));
      row.append(text);
      home.querySelector('.all-news').before(row);
    }
    return;
  }

  const open = new Set([...document.querySelectorAll('.journal-row[open]')].map((item) => item.id));
  document.querySelectorAll('.journal-feature, .journal-list').forEach((child) => child.remove());
  masthead.querySelector('p').hidden = true;
  if (!lead) {
    masthead.after(node('p', 'Belum ada kabar.', 'journal-list'));
    return;
  }
  const article = node('article', '', 'journal-feature');
  if (lead.photo) {
    const figure = node('figure', '', 'journal-photo');
    const img = picture(lead.photo);
    mark(img, 'story:' + lead.id, 'Edit foto kabar: ' + lead.title);
    figure.append(img);
    article.append(figure);
  }
  const details = node('details', '', 'story-details');
  details.id = lead.id;
  details.open = true;
  details.append(node('summary', 'Perkembangan'), node('p', lead.body));
  const info = node('div', '', 'journal-story');
  const meta = node('p', '', 'story-meta');
  meta.append(date(lead), status(lead));
  const title = node('h2', lead.title);
  mark(title, 'story:' + lead.id, 'Edit kabar: ' + lead.title);
  info.append(meta, title, node('p', lead.summary), details);
  article.append(info);
  masthead.after(article);
  if (rest.length) {
    const list = node('section', '', 'journal-list');
    const heading = node('h2', 'Kabar lainnya');
    heading.dataset.copy = 'news-more';
    list.append(heading);
    for (const story of rest) {
      const item = node('details', '', 'journal-row');
      item.id = story.id;
      item.open = open.has(story.id) || location.hash.slice(1) === story.id;
      const summary = node('summary');
      summary.append(date(story), node('strong', story.title), status(story));
      mark(summary, 'story:' + story.id, 'Edit kabar: ' + story.title);
      item.append(summary, node('p', story.body));
      if (story.photo) item.append(picture(story.photo));
      list.append(item);
    }
    article.after(list);
  }
  if (!editing && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}

function render(entries) {
  updateNews(entries);
  for (const element of document.querySelectorAll('[data-copy], [data-copy-mirror]')) {
    const key = element.dataset.copy ?? element.dataset.copyMirror;
    if (!defaults.has(element)) defaults.set(element, element.textContent);
    const value = entries['copy:' + key]?.value;
    const text = value?.text ?? defaults.get(element);
    if (element.textContent !== text) element.textContent = text;
    if (element.dataset.copy) {
      element.style.textAlign = value?.align === 'inherit' ? '' : value?.align ?? '';
      mark(element, 'copy:' + key, 'Edit teks: ' + text.trim());
    }
  }
  document.querySelectorAll('.hero-backdrop img').forEach((image, index) => {
    const photo = entries.hero?.value[index];
    if (photo) {
      const src = photoSrc(photo);
      if (image.getAttribute('src') !== src) image.src = src;
      image.alt = photo.alt;
    }
    mark(image, 'hero:' + index, 'Edit foto ' + (index + 1));
  });
  if (entries.hero) document.querySelector('.hero-credit')?.replaceChildren('Foto kolase Beranda');
}

if (editing) {
  document.documentElement.classList.add('mpk-editing');
  document.querySelectorAll('.handbook-answer').forEach((item) => { item.open = true; });
  document.addEventListener('submit', (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  document.addEventListener('click', pick);
  document.addEventListener('keydown', (event) => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target.closest('[data-edit]')) pick(event);
  });
  function pick(event) {
    const target = event.target.closest('[data-edit]');
    if (target) {
      event.preventDefault();
      parent.postMessage({ type: 'mpk-pick', key: target.dataset.edit, text: target.textContent }, location.origin);
    } else if (event.target.closest('a:not([href^="#"])')) event.preventDefault();
  }
  window.addEventListener('message', (event) => {
    if (event.origin === location.origin && event.source === parent && event.data?.type === 'mpk-preview') render(event.data.entries);
  });
  render({});
} else {
  fetch('/api/mpk?view=public').then((response) => response.ok ? response.json() : null)
    .then((data) => { if (data) render(data.entries); }).catch(() => { /* Keep the static website. */ });
}
