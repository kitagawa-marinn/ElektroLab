// Penyimpanan dokumen JSON. Dipakai Vercel Blob di produksi dan memori saat pengembangan/tes.
export interface Entry { value: unknown; etag: string }

/** Dokumen sudah ada, atau sudah berubah sejak dibaca. */
export class Conflict extends Error {}

export interface Store {
  read(path: string): Promise<Entry | null>;
  create(path: string, value: unknown): Promise<void>;
  replace(path: string, value: unknown, etag: string): Promise<void>;
  list(prefix: string): Promise<string[]>;
  remove(paths: string[]): Promise<void>;
}

export class MemoryStore implements Store {
  private files = new Map<string, { text: string; version: number }>();
  private version = 0;

  async read(path: string) {
    const f = this.files.get(path);
    return f ? { value: JSON.parse(f.text) as unknown, etag: String(f.version) } : null;
  }
  async create(path: string, value: unknown) {
    if (this.files.has(path)) throw new Conflict();
    this.files.set(path, { text: JSON.stringify(value), version: ++this.version });
  }
  async replace(path: string, value: unknown, etag: string) {
    if (String(this.files.get(path)?.version) !== etag) throw new Conflict();
    this.files.set(path, { text: JSON.stringify(value), version: ++this.version });
  }
  async list(prefix: string) {
    return [...this.files.keys()].filter((p) => p.startsWith(prefix));
  }
  async remove(paths: string[]) {
    for (const p of paths) this.files.delete(p);
  }
}
