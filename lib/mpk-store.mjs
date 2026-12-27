import { get, head, put, BlobNotFoundError, BlobPreconditionFailedError } from '@vercel/blob';

export const store = {
  async read(path, { forWrite = false } = {}) {
    const pathname = 'mpk-editor/' + path;
    let etag;
    if (forWrite) {
      try {
        // Use storage metadata for conditional writes. Download responses can carry a representation ETag.
        ({ etag } = await head(pathname));
      } catch (error) {
        if (error instanceof BlobNotFoundError) return null;
        throw error;
      }
      if (!etag) throw new Error('Blob metadata did not include a version.');
    }
    // Read after fetching metadata. If a write intervenes, the older ETag safely rejects the update.
    const result = await get(pathname, { access: 'private', useCache: false });
    if (!result || result.statusCode !== 200) return null;
    return { stream: result.stream, etag };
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
