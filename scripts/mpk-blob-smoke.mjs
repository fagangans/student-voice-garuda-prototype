import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { del, get } from '@vercel/blob';
import { store } from '../lib/mpk-store.mjs';

const path = 'build-check/' + randomUUID() + '.json';
const pathname = 'mpk-editor/' + path;
const data = (align) => JSON.stringify({
  align,
  text: 'SMA Unggul Garuda Belitung Timur',
  // Match a real draft with multiple entries so the download may be compressed.
  examples: Array.from({ length: 20 }, (_, index) => ({ index, title: randomUUID(), summary: randomUUID(), body: randomUUID() })),
});
async function read() {
  const saved = await store.read(path, { forWrite: true });
  assert.ok(saved);
  return { etag: saved.etag, data: await new Response(saved.stream).json() };
}

try {
  assert.equal(await store.read(path, { forWrite: true }), null);
  assert.equal(await store.write(path, data('right'), 'application/json'), true);
  const right = await read();
  assert.equal(right.data.align, 'right');

  const download = await get(pathname, { access: 'private', useCache: false });
  console.log('Download encoding:', download.headers.get('content-encoding') ?? 'identity');
  console.log('Download and storage versions match:', download.blob.etag === right.etag);
  await download.stream.cancel();

  assert.equal(await store.write(path, data('left'), 'application/json', right.etag), true);
  assert.equal(await store.write(path, data('center'), 'application/json', right.etag), false);
  const left = await read();
  assert.equal(left.data.align, 'left');
  assert.equal(await store.write(path, data('right'), 'application/json', left.etag), true);
  assert.equal((await read()).data.align, 'right');
  console.log('MPK Blob verified: right → left → right, stale version rejected.');
} finally {
  await del(pathname);
}
