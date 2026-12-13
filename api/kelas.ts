// Vercel Function: POST /api/kelas. Seluruh logika ada di server/core.ts.
import { BlobStore } from '../server/blob.js';
import { createApi } from '../server/core.js';
import { selfTest } from '../server/selftest.js';
import { handleRequest, IP_LIMITS } from '../server/http.js';
import { createLimiter } from '../server/limiter.js';

const store = new BlobStore();
const api = createApi(store);
const limiter = createLimiter(IP_LIMITS);
const configured = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
let health: { at: number; result: Promise<object> } | null = null;

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method === 'GET') {
      if (!configured()) return Response.json({ ok: false, step: 'penyimpanan-belum-disambungkan' }, { status: 503 });
      if (!health || Date.now() - health.at > 600_000) health = { at: Date.now(), result: selfTest(store) };
      return Response.json(await health.result);
    }
    return handleRequest(request, api, limiter);
  },
};
