function openLinkedUpdate() {
  const update = document.getElementById(window.location.hash.slice(1));
  if (update instanceof HTMLDetailsElement) {
    update.open = true;
    update.scrollIntoView({ block: 'nearest' });
  }
}

openLinkedUpdate();
window.addEventListener('hashchange', openLinkedUpdate);
