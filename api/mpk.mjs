import { createPanel } from '../lib/mpk-app.mjs';
import { store } from '../lib/mpk-store.mjs';

const handler = createPanel({
  store,
  setupDigest: process.env.MPK_SETUP_DIGEST,
  publishImmediately: process.env.MPK_PUBLISH_MODE === 'immediate',
});

export const GET = handler;
export const POST = handler;
