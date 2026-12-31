// Store di tabel `dokumen` Supabase, lewat REST API. Skemanya ada di supabase/skema.sql.
import { randomBytes } from 'node:crypto';
import { Conflict, type Entry, type Store } from './store.js';

/** batas baris per jawaban bawaan Supabase */
const PAGE = 1000;
/** menjaga alamat permintaan hapus tidak terlalu panjang */
const REMOVE_AT_ONCE = 50;
const newVersion = () => randomBytes(8).toString('hex');

export class SupabaseStore implements Store {
  private table: string;
  private auth: Record<string, string>;

  constructor(url: string, key: string, private send: typeof fetch = fetch) {
    this.table = `${url.trim().replace(/\/+$/, '')}/rest/v1/dokumen`;
    const secret = key.trim();
    // kunci lama (service_role) berbentuk JWT dan juga perlu header Authorization; kunci sb_secret_ tidak boleh
    this.auth = { apikey: secret, ...(secret.startsWith('eyJ') && { authorization: `Bearer ${secret}` }) };
  }

  private async call(method: string, query: [string, string][], body?: object, prefer?: string) {
    const res = await this.send(`${this.table}?${new URLSearchParams(query)}`, {
      method,
      headers: { ...this.auth, 'content-type': 'application/json', ...(prefer && { prefer }) },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 409) throw new Conflict();
    if (!res.ok) throw new Error(`Supabase ${res.status}: ${(await res.text()).slice(0, 300)}`);
    return res;
  }

  async read(path: string): Promise<Entry | null> {
    const res = await this.call('GET', [['select', 'isi,versi'], ['path', `eq.${path}`]]);
    const [row] = (await res.json()) as { isi: unknown; versi: string }[];
    return row ? { value: row.isi, etag: row.versi } : null;
  }
  async create(path: string, value: unknown) {
    await this.call('POST', [], { path, isi: value, versi: newVersion() }, 'return=minimal');
  }
  async replace(path: string, value: unknown, etag: string) {
    const res = await this.call('PATCH', [['path', `eq.${path}`], ['versi', `eq.${etag}`], ['select', 'path']], { isi: value, versi: newVersion() }, 'return=representation');
    if (!((await res.json()) as unknown[]).length) throw new Conflict();
  }
  async list(prefix: string) {
    const paths: string[] = [];
    for (;;) {
      // kolom path berkolasi "C", jadi semua berawalan `prefix` ada di antara prefix dan prefix + '~'
      const res = await this.call('GET', [['select', 'path'], ['path', `gte.${prefix}`], ['path', `lt.${prefix}~`], ['order', 'path'], ['limit', String(PAGE)], ['offset', String(paths.length)]]);
      const rows = (await res.json()) as { path: string }[];
      paths.push(...rows.map((r) => r.path));
      if (rows.length < PAGE) return paths;
    }
  }
  async remove(paths: string[]) {
    for (let i = 0; i < paths.length; i += REMOVE_AT_ONCE) {
      const names = paths.slice(i, i + REMOVE_AT_ONCE).map((p) => `"${p}"`).join(',');
      await this.call('DELETE', [['path', `in.(${names})`]]);
    }
  }
}
