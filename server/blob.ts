import { BlobPreconditionFailedError, del, get, list, put } from '@vercel/blob';
import { Conflict, type Entry, type Store } from './store.js';

const options = { access: 'private' as const, addRandomSuffix: false, contentType: 'application/json' };

/** Store Vercel Blob privat: isinya hanya bisa dibaca lewat fungsi server ini. */
export class BlobStore implements Store {
  async read(path: string): Promise<Entry | null> {
    const res = await get(path, { access: 'private', useCache: false });
    if (!res || res.statusCode !== 200) return null;
    return { value: await new Response(res.stream).json(), etag: res.blob.etag };
  }
  async create(path: string, value: unknown) {
    try {
      await put(path, JSON.stringify(value), options);
    } catch (err) {
      // tanpa allowOverwrite, put menolak file yang sudah ada
      if (await this.read(path)) throw new Conflict();
      throw err;
    }
  }
  async replace(path: string, value: unknown, etag: string) {
    try {
      await put(path, JSON.stringify(value), { ...options, ifMatch: etag });
    } catch (err) {
      if (err instanceof BlobPreconditionFailedError) throw new Conflict();
      throw err;
    }
  }
  async list(prefix: string) {
    const paths: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await list({ prefix, cursor, limit: 1000 });
      paths.push(...page.blobs.map((b) => b.pathname));
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    return paths;
  }
  async remove(paths: string[]) {
    if (paths.length) await del(paths);
  }
}
