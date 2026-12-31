// Vercel Function: POST /api/kelas. Seluruh logika ada di server/core.ts.
import { BlobStore } from '../server/blob.js';
import { createApi } from '../server/core.js';
import { movedStore } from '../server/move.js';
import { selfTest } from '../server/selftest.js';
import { handleRequest, IP_LIMITS } from '../server/http.js';
import { createLimiter } from '../server/limiter.js';
import { SupabaseStore } from '../server/supabase.js';

const { SUPABASE_URL, SUPABASE_SECRET_KEY, BLOB_READ_WRITE_TOKEN, BLOB_STORE_ID } = process.env;
const hasBlob = Boolean(BLOB_READ_WRITE_TOKEN || BLOB_STORE_ID);
const database = SUPABASE_URL && SUPABASE_SECRET_KEY ? new SupabaseStore(SUPABASE_URL, SUPABASE_SECRET_KEY) : null;
// Supabase dipakai jika sudah diisi; data lama di Blob disalin sekali. Kalau belum, tetap Blob.
const store = !database ? new BlobStore() : hasBlob ? movedStore(new BlobStore(), database) : database;
const api = createApi(store);
const limiter = createLimiter(IP_LIMITS);
const configured = Boolean(database) || hasBlob;
const storage = database ? 'supabase' : 'blob';
let health: { at: number; result: Promise<object> } | null = null;

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method === 'GET') {
      if (!configured) return Response.json({ ok: false, step: 'penyimpanan-belum-disambungkan' }, { status: 503 });
      if (!health || Date.now() - health.at > 600_000) health = { at: Date.now(), result: selfTest(store) };
      return Response.json({ ...(await health.result), penyimpanan: storage });
    }
    return handleRequest(request, api, limiter);
  },
};
