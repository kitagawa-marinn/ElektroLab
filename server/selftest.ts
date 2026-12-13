// Memastikan store asli berperilaku seperti yang diandalkan server (tulis, konflik, daftar, hapus).
import { randomBytes } from 'node:crypto';
import { Conflict, type Store } from './store.js';

const RESULT = 'uji/hasil.json';

async function refused(job: Promise<void>) {
  try {
    await job;
    return false;
  } catch (err) {
    if (err instanceof Conflict) return true;
    throw err;
  }
}

/** Dijalankan penuh sekali saja; setelah berhasil hanya membaca hasilnya. */
export async function selfTest(store: Store): Promise<{ ok: boolean; step: string }> {
  let step = 'baca';
  try {
    if (await store.read(RESULT)) return { ok: true, step: 'selesai' };
    const path = `uji/${randomBytes(8).toString('hex')}.json`;
    step = 'buat';
    await store.create(path, { n: 1 });
    step = 'tolak-buat-ganda';
    if (!(await refused(store.create(path, { n: 9 })))) return { ok: false, step };
    const first = (await store.read(path))!;
    step = 'ganti';
    await store.replace(path, { n: 2 }, first.etag);
    step = 'tolak-etag-lama';
    if (!(await refused(store.replace(path, { n: 3 }, first.etag)))) return { ok: false, step };
    step = 'baca-terbaru';
    if ((( await store.read(path))!.value as { n: number }).n !== 2) return { ok: false, step };
    step = 'daftar';
    if (!(await store.list('uji/')).includes(path)) return { ok: false, step };
    step = 'hapus';
    await store.remove([path]);
    step = 'simpan-hasil';
    await store.create(RESULT, { ok: true });
    return { ok: true, step: 'selesai' };
  } catch (err) {
    console.error('selftest', step, err);
    return { ok: false, step };
  }
}
