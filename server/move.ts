// Memindahkan data kelas dari penyimpanan lama ke yang baru, sekali saja, saat pertama kali dipakai.
import { Conflict, type Store } from './store.js';

const DONE = 'pindahan.json';
const AT_ONCE = 10;

const skipExisting = (job: Promise<void>) => job.catch((err) => { if (!(err instanceof Conflict)) throw err; });

/** Aman diulang atau dijalankan bersamaan: dokumen yang sudah ada di tujuan tidak ditimpa. */
async function copyOnce(from: Store, to: Store) {
  if (await to.read(DONE)) return;
  // kunci tanda tangan ikut dipindah supaya sesi yang sedang masuk tetap berlaku
  const paths = ['rahasia.json', ...(await from.list('kelas/'))];
  for (let i = 0; i < paths.length; i += AT_ONCE) {
    await Promise.all(paths.slice(i, i + AT_ONCE).map(async (path) => {
      const entry = await from.read(path);
      if (entry) await skipExisting(to.create(path, entry.value));
    }));
  }
  await skipExisting(to.create(DONE, { jumlah: paths.length }));
}

/** Store tujuan yang baru melayani setelah data lama tersalin. */
export function movedStore(from: Store, to: Store): Store {
  let copying: Promise<void> | null = null;
  const ready = () => (copying ??= copyOnce(from, to).catch((err) => { copying = null; throw err; }));
  return {
    async read(path) { await ready(); return to.read(path); },
    async create(path, value) { await ready(); return to.create(path, value); },
    async replace(path, value, etag) { await ready(); return to.replace(path, value, etag); },
    async list(prefix) { await ready(); return to.list(prefix); },
    async remove(paths) {
      await ready();
      // salinan lama ikut dihapus: "hapus siswa/kelas" harus benar-benar menghapus
      await from.remove(paths);
      await to.remove(paths);
    },
  };
}
