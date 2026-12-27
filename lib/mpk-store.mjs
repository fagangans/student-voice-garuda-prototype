import { get, put, BlobPreconditionFailedError } from '@vercel/blob';

export const store = {
  async read(path) {
    const result = await get('mpk-editor/' + path, { access: 'private', useCache: false });
    if (!result || result.statusCode !== 200) return null;
    return { stream: result.stream, etag: result.blob.etag };
  },

  async write(path, data, contentType, etag) {
    try {
      await put('mpk-editor/' + path, data, {
        access: 'private', contentType, addRandomSuffix: false,
        ...(etag ? { allowOverwrite: true, ifMatch: etag } : { allowOverwrite: false }),
      });
      return true;
    } catch (error) {
      if (error instanceof BlobPreconditionFailedError) return false;
      if (!etag) {
        const existing = await store.read(path);
        if (existing) {
          await existing.stream.cancel();
          return false;
        }
      }
      throw error;
    }
  },
};
