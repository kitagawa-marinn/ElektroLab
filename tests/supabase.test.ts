import { describe, expect, it } from 'vitest';
import { createApi } from '../server/core';
import { movedStore } from '../server/move';
import { selfTest } from '../server/selftest';
import { Conflict, MemoryStore } from '../server/store';
import { SupabaseStore } from '../server/supabase';

type Row = { path: string; isi: unknown; versi: string };

/** tiruan REST API Supabase, hanya bagian yang dipakai SupabaseStore */
function fakeSupabase(maxRows = 1000) {
  const rows = new Map<string, Row>();
  const headers: Headers[] = [];
  const send = (async (input: string, init: RequestInit) => {
    const url = new URL(input);
    expect(url.pathname).toBe('/rest/v1/dokumen');
    headers.push(new Headers(init.headers));
    const tests: ((r: Row) => boolean)[] = [];
    for (const [column, filter] of url.searchParams) {
      if (column !== 'path' && column !== 'versi') continue;
      const [, op, value] = /^(\w+)\.(.*)$/.exec(filter)!;
      const names = op === 'in' ? value.slice(1, -1).split(',').map((n) => n.slice(1, -1)) : [];
      tests.push((r) => op === 'eq' ? r[column] === value : op === 'gte' ? r[column] >= value : op === 'lt' ? r[column] < value : names.includes(r[column]));
    }
    const found = [...rows.values()].filter((r) => tests.every((t) => t(r))).sort((a, b) => (a.path < b.path ? -1 : 1));
    const body = init.body ? (JSON.parse(init.body as string) as Row) : null;
    if (init.method === 'POST') {
      if (rows.has(body!.path)) return Response.json({ code: '23505' }, { status: 409 });
      rows.set(body!.path, body!);
      return new Response(null, { status: 201 });
    }
    if (init.method === 'PATCH') {
      for (const r of found) Object.assign(r, body);
      return Response.json(found);
    }
    if (init.method === 'DELETE') {
      for (const r of found) rows.delete(r.path);
      return new Response(null, { status: 204 });
    }
    const from = Number(url.searchParams.get('offset') ?? 0);
    return Response.json(structuredClone(found.slice(from, from + Math.min(maxRows, Number(url.searchParams.get('limit') ?? maxRows)))));
  }) as unknown as typeof fetch;
  return { rows, headers, send };
}
const open = (fake = fakeSupabase(), key = 'sb_secret_uji') => new SupabaseStore('https://contoh.supabase.co/', key, fake.send);

describe('penyimpanan Supabase', () => {
  it('lolos uji perilaku store yang sama dengan di produksi', async () => {
    expect(await selfTest(open())).toEqual({ ok: true, step: 'selesai' });
  });

  it('menolak penanda versi lama setelah dokumen dibuat ulang', async () => {
    const store = open();
    await store.create('a.json', 1);
    const old = (await store.read('a.json'))!;
    await store.remove(['a.json']);
    await store.create('a.json', 2);
    await expect(store.replace('a.json', 3, old.etag)).rejects.toBeInstanceOf(Conflict);
  });

  it('mendaftar lebih dari satu halaman dan menghapus banyak sekaligus', async () => {
    const fake = fakeSupabase();
    const store = open(fake);
    for (let i = 0; i < 1005; i++) await store.create(`k/${String(i).padStart(4, '0')}.json`, i);
    await store.create('l/lain.json', 0);
    const paths = await store.list('k/');
    expect(paths).toHaveLength(1005);
    await store.remove(paths);
    expect([...fake.rows.keys()]).toEqual(['l/lain.json']);
  });

  it('mengirim kunci rahasia baru tanpa header Authorization, kunci lama dengan', async () => {
    const fresh = fakeSupabase();
    await open(fresh).read('x');
    expect(fresh.headers[0].get('apikey')).toBe('sb_secret_uji');
    expect(fresh.headers[0].get('authorization')).toBeNull();
    const legacy = fakeSupabase();
    await open(legacy, 'eyJabc').read('x');
    expect(legacy.headers[0].get('authorization')).toBe('Bearer eyJabc');
  });

  it('melaporkan jawaban gagal tanpa menyebut kunci', async () => {
    const store = new SupabaseStore('https://contoh.supabase.co', 'sb_secret_uji', (async () => new Response('Invalid API key', { status: 401 })) as unknown as typeof fetch);
    await expect(store.read('x')).rejects.toThrow('Supabase 401: Invalid API key');
  });
});

describe('pemindahan dari penyimpanan lama', () => {
  it('kelas, siswa, dan sesi lama tetap berlaku, dan penghapusan mengenai keduanya', async () => {
    const old = new MemoryStore();
    const before = createApi(old);
    const teacher = (await before({ action: 'createClass', className: 'XI TKJ', teacherName: 'Bu Sari', password: 'rahasia-guru-1' })).body as { token: string; code: string };
    const student = (await before({ action: 'register', code: teacher.code, name: 'Budi', pin: '123456' })).body as { token: string; key: string };

    const fake = fakeSupabase();
    const after = createApi(movedStore(old, open(fake)));
    expect((await after({ action: 'me' }, student.token)).status).toBe(200);
    expect((await after({ action: 'loginTeacher', code: teacher.code, password: 'rahasia-guru-1' })).status).toBe(200);
    expect((await after({ action: 'loginStudent', code: teacher.code, name: 'Budi', pin: '123456' })).status).toBe(200);

    expect((await after({ action: 'removeStudent', key: student.key }, teacher.token)).status).toBe(200);
    expect(await old.list(`kelas/${teacher.code}/siswa/`)).toEqual([]);
    expect([...fake.rows.keys()].filter((p) => p.includes('/siswa/'))).toEqual([]);
  });

  it('menyalin sekali saja', async () => {
    const old = new MemoryStore();
    await old.create('rahasia.json', { key: 'a' });
    const fake = fakeSupabase();
    await movedStore(old, open(fake)).read('rahasia.json');
    await old.create('kelas/BARU22/info.json', {});
    expect(await movedStore(old, open(fake)).read('kelas/BARU22/info.json')).toBeNull();
  });

  it('mencoba lagi jika penyalinan gagal', async () => {
    const old = new MemoryStore();
    await old.create('rahasia.json', { key: 'a' });
    const list = old.list.bind(old);
    let failures = 1;
    old.list = async (prefix) => { if (failures-- > 0) throw new Error('putus'); return list(prefix); };
    const store = movedStore(old, open());
    await expect(store.read('rahasia.json')).rejects.toThrow('putus');
    expect((await store.read('rahasia.json'))?.value).toEqual({ key: 'a' });
  });
});
