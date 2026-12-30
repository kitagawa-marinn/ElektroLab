// Akun kelas, masuk, dan rekap nilai. Tidak bergantung pada HTTP atau Vercel.
import { createHash, createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { withTimeLimit } from '../src/arduino/machine.js';
import { LESSONS } from '../src/lessons/lessons.js';
import { asBoard } from '../src/sim/boards.js';
import { cleanParts, MAX_CODE } from '../src/sim/io.js';
import type { Part } from '../src/sim/types.js';
import { createLimiter } from './limiter.js';
import { Conflict, type Store } from './store.js';

export const MAX_STUDENTS = 100;
const HOUR = 3_600_000;
const STUDENT_SESSION = 7 * 24 * HOUR;
const TEACHER_SESSION = 24 * HOUR;
const WINDOW = 15 * 60_000;
const STUDENT_TRIES = 8;
const GRADING_MS = 4000;
/** batas per akun atau per kelas per 10 menit, menjaga kuota penyimpanan */
const ACCOUNT_LIMITS = { me: 40, submit: 20, roster: 20, register: 130, newRecovery: 5, resetPin: 60 };
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const GRADED = new Set(LESSONS.filter((l) => l.check).map((l) => l.id));

interface Secret { salt: string; hash: string }
interface Tries { since: number; n: number }
interface ClassInfo { id: string; code: string; name: string; teacher: string; password: Secret; recovery?: Secret; createdAt: number }
/** `same`: misi yang dikirim persis seperti contoh jawaban */
interface Student { id: string; name: string; pin: Secret; tries: Tries; done: Record<string, number>; same?: string[]; createdAt: number }
/** r = peran, c = kode kelas, i = id kelas/siswa (agar token lama mati saat datanya dihapus), k = kunci siswa */
interface Session { r: 'guru' | 'siswa'; c: string; i: string; k?: string; exp: number }

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
const fail = (status: number, message: string): never => { throw new ApiError(status, message); };

const infoPath = (code: string) => `kelas/${code}/info.json`;
const studentPrefix = (code: string) => `kelas/${code}/siswa/`;
const studentPath = (code: string, key: string) => `${studentPrefix(code)}${key}.json`;
const SECRET_PATH = 'rahasia.json';

const hashWith = (text: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) => scrypt(text, salt, 32, (err, key) => (err ? reject(err) : resolve(key))));
async function makeSecret(text: string): Promise<Secret> {
  const salt = randomBytes(16).toString('hex');
  return { salt, hash: (await hashWith(text, salt)).toString('hex') };
}
const newId = () => randomBytes(8).toString('hex');
const randomCode = (length: number) => Array.from({ length }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
/** 16 karakter acak (80 bit), ditulis per empat agar mudah disalin */
const newRecovery = () => randomCode(16).match(/.{4}/g)!.join('-');
const plainRecovery = (v: unknown) => (typeof v === 'string' ? v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 32) : '');

/** isi jawaban tanpa komentar, spasi, warna kabel, dan pengenal komponen */
function fingerprint(parts: Part[], code: string) {
  const wiring = parts.map((p) => `${p.type}:${p.type === 'wire' || p.type === 'resistor' ? [...p.pins].sort() : p.pins}`).sort();
  const source = code.replace(/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|\/\/.*|\/\*[\s\S]*?\*\//g, (_, text: string | undefined) => text ?? '').replace(/\s+/g, '');
  return JSON.stringify([wiring, source]);
}

const matches = async (text: string, s: Secret) => timingSafeEqual(await hashWith(text, s.salt), Buffer.from(s.hash, 'hex'));

function text(value: unknown, label: string, min: number, max: number): string {
  const out = typeof value === 'string' ? value.normalize('NFKC').trim().replace(/\s+/g, ' ') : '';
  if (out.length < min || out.length > max) fail(400, `${label} harus ${min}–${max} karakter.`);
  if (/[\p{Cc}\p{Cf}]/u.test(out)) fail(400, `${label} mengandung karakter yang tidak diizinkan.`);
  return out;
}
function studentName(value: unknown) {
  const name = text(value, 'Nama', 2, 30);
  if (!/^\p{L}[\p{L}\p{M}\p{N} .'-]*$/u.test(name)) fail(400, 'Nama harus diawali huruf; hanya huruf, angka, spasi, titik, dan tanda hubung.');
  return name;
}
const studentKey = (name: string) => createHash('sha256').update(name.toLowerCase()).digest('hex').slice(0, 32);
function classCode(value: unknown) {
  const code = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) fail(400, 'Kode kelas terdiri dari 6 huruf/angka.');
  return code;
}
function pinCode(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{6}$/.test(value)) fail(400, 'PIN harus 6 angka.');
  return value as string;
}
function password(value: unknown): string {
  if (typeof value !== 'string' || value.length < 8 || value.length > 100) fail(400, 'Kata sandi minimal 8 karakter.');
  return value as string;
}
function newPassword(value: unknown) {
  const chosen = password(value);
  if (/^\d+$/.test(chosen) || new Set(chosen).size < 4) fail(400, 'Kata sandi terlalu mudah ditebak. Campur huruf dan angka.');
  return chosen;
}

export function createApi(store: Store, now: () => number = Date.now) {
  let key: Promise<string> | null = null;
  const limiter = createLimiter(ACCOUNT_LIMITS, now);
  const throttle = (who: string, action: keyof typeof ACCOUNT_LIMITS) => {
    if (!limiter(who, action)) fail(429, 'Terlalu sering. Coba lagi beberapa menit lagi.');
  };

  /** Kunci tanda tangan token, dibuat sekali lalu disimpan di store privat. */
  const signingKey = () => {
    key ??= (async () => {
      const found = await store.read(SECRET_PATH);
      if (found) return (found.value as { key: string }).key;
      try {
        const fresh = randomBytes(32).toString('hex');
        await store.create(SECRET_PATH, { key: fresh });
        return fresh;
      } catch (err) {
        if (!(err instanceof Conflict)) throw err;
        return ((await store.read(SECRET_PATH))!.value as { key: string }).key;
      }
    })().catch((err) => { key = null; throw err; });
    return key;
  };
  const mac = async (body: string) => createHmac('sha256', await signingKey()).update(body).digest();
  const sign = async (s: Omit<Session, 'exp'>, ttl: number) => {
    const body = Buffer.from(JSON.stringify({ ...s, exp: now() + ttl })).toString('base64url');
    return `${body}.${(await mac(body)).toString('base64url')}`;
  };
  const expired = 'Sesi sudah berakhir. Silakan masuk lagi.';
  async function session(token: string | undefined, role: Session['r']): Promise<Session> {
    const [body, sig] = (token ?? '').split('.');
    if (!body || !sig) fail(401, expired);
    const given = Buffer.from(sig, 'base64url');
    const good = await mac(body);
    if (given.length !== good.length || !timingSafeEqual(given, good)) fail(401, expired);
    const s = JSON.parse(Buffer.from(body, 'base64url').toString()) as Session;
    if (s.exp < now() || s.r !== role) fail(401, expired);
    return s;
  }

  async function update<T>(path: string, change: (value: T) => T): Promise<T> {
    for (let attempt = 0; attempt < 4; attempt++) {
      const entry = await store.read(path);
      if (!entry) fail(404, 'Data tidak ditemukan.');
      const next = change(entry!.value as T);
      try {
        await store.replace(path, next, entry!.etag);
        return next;
      } catch (err) {
        if (!(err instanceof Conflict)) throw err;
      }
    }
    return fail(409, 'Server sedang sibuk. Coba lagi.');
  }

  /**
   * Catat percobaan PIN SEBELUM diperiksa, supaya tebakan serentak tetap terhitung.
   * Akun guru tidak dikunci: semua siswa tahu kode kelas dan bisa mengunci gurunya.
   * Sandi guru dilindungi panjang minimalnya dan batas per IP.
   */
  const reserve = <T extends { tries: Tries }>(path: string, max: number) =>
    update<T>(path, (v) => {
      const tries = now() - v.tries.since >= WINDOW ? { since: now(), n: 0 } : v.tries;
      if (tries.n >= max) {
        const minutes = Math.ceil((tries.since + WINDOW - now()) / 60_000);
        fail(429, `Terlalu banyak percobaan masuk. Coba lagi dalam ${minutes} menit.`);
      }
      return { ...v, tries: { since: tries.since, n: tries.n + 1 } };
    });

  async function teacherClass(token: string | undefined) {
    const s = await session(token, 'guru');
    const info = (await store.read(infoPath(s.c)))?.value as ClassInfo | undefined;
    if (!info || info.id !== s.i) fail(401, expired);
    return info!;
  }
  async function currentStudent(token: string | undefined) {
    const s = await session(token, 'siswa');
    const path = studentPath(s.c, s.k!);
    const student = (await store.read(path))?.value as Student | undefined;
    if (!student || student.id !== s.i) fail(401, 'Akunmu sudah tidak ada di kelas ini. Daftar lagi atau tanya gurumu.');
    return { s, path, student: student! };
  }
  const profile = async (info: ClassInfo, k: string, student: Student) => ({
    token: await sign({ r: 'siswa', c: info.code, i: student.id, k }, STUDENT_SESSION),
    code: info.code, key: k, name: student.name, className: info.name, done: Object.keys(student.done),
  });
  const teacherProfile = async (info: ClassInfo) => ({
    token: await sign({ r: 'guru', c: info.code, i: info.id }, TEACHER_SESSION),
    code: info.code, name: info.teacher, className: info.name,
  });

  const actions: Record<string, (body: Record<string, unknown>, token?: string) => Promise<object>> = {
    async createClass(body) {
      const name = text(body.className, 'Nama kelas', 2, 40);
      const teacher = text(body.teacherName, 'Nama guru', 2, 40);
      const secret = await makeSecret(newPassword(body.password));
      const recovery = newRecovery();
      const recoverySecret = await makeSecret(plainRecovery(recovery));
      for (let attempt = 0; attempt < 5; attempt++) {
        const code = randomCode(6);
        const info: ClassInfo = { id: newId(), code, name, teacher, password: secret, recovery: recoverySecret, createdAt: now() };
        try {
          await store.create(infoPath(code), info);
          return { ...(await teacherProfile(info)), recovery };
        } catch (err) {
          if (!(err instanceof Conflict)) throw err;
        }
      }
      return fail(409, 'Gagal membuat kode kelas. Coba lagi.');
    },

    async loginTeacher(body) {
      const code = classCode(body.code);
      const given = password(body.password);
      const wrong = 'Kode kelas atau kata sandi salah.';
      const info = (await store.read(infoPath(code)))?.value as ClassInfo | undefined;
      if (!info || !(await matches(given, info.password))) fail(401, wrong);
      return teacherProfile(info!);
    },

    /** guru lupa sandi: kode pemulihan dipakai sekali, lalu diganti yang baru */
    async resetPassword(body) {
      const code = classCode(body.code);
      const given = plainRecovery(body.recovery);
      const chosen = newPassword(body.password);
      const wrong = 'Kode kelas atau kode pemulihan salah.';
      const info = (await store.read(infoPath(code)))?.value as ClassInfo | undefined;
      if (!info?.recovery || !(await matches(given, info.recovery))) fail(401, wrong);
      const used = info!.recovery!.hash;
      const recovery = newRecovery();
      const secrets = { password: await makeSecret(chosen), recovery: await makeSecret(plainRecovery(recovery)) };
      // pengenal kelas diganti supaya sesi guru yang lama ikut berakhir
      const next = await update<ClassInfo>(infoPath(code), (v) => (v.recovery?.hash === used ? { ...v, ...secrets, id: newId() } : fail(401, wrong)));
      return { ...(await teacherProfile(next)), recovery };
    },

    async newRecovery(_body, token) {
      const info = await teacherClass(token);
      throttle(info.id, 'newRecovery');
      const recovery = newRecovery();
      const secret = await makeSecret(plainRecovery(recovery));
      await update<ClassInfo>(infoPath(info.code), (v) => ({ ...v, recovery: secret }));
      return { recovery };
    },

    /** siswa lupa PIN: guru memberi PIN baru, nilainya tetap, sesi lamanya berakhir */
    async resetPin(body, token) {
      const info = await teacherClass(token);
      throttle(info.id, 'resetPin');
      if (typeof body.key !== 'string' || !/^[0-9a-f]{32}$/.test(body.key)) fail(400, 'Siswa tidak dikenal.');
      const secret = await makeSecret(pinCode(body.pin));
      await update<Student>(studentPath(info.code, body.key as string), (v) => ({ ...v, id: newId(), pin: secret, tries: { since: 0, n: 0 } }));
      return {};
    },

    async register(body) {
      const code = classCode(body.code);
      const name = studentName(body.name);
      const pin = pinCode(body.pin);
      const info = (await store.read(infoPath(code)))?.value as ClassInfo | undefined;
      if (!info) fail(404, 'Kelas dengan kode itu tidak ditemukan.');
      throttle(code, 'register');
      if ((await store.list(studentPrefix(code))).length >= MAX_STUDENTS) fail(409, `Kelas sudah penuh (${MAX_STUDENTS} siswa).`);
      const k = studentKey(name);
      const student: Student = { id: newId(), name, pin: await makeSecret(pin), tries: { since: 0, n: 0 }, done: {}, createdAt: now() };
      try {
        await store.create(studentPath(code, k), student);
      } catch (err) {
        if (!(err instanceof Conflict)) throw err;
        fail(409, 'Nama itu sudah terdaftar di kelas ini. Pilih "Masuk", atau pakai nama lain.');
      }
      return profile(info!, k, student);
    },

    async loginStudent(body) {
      const code = classCode(body.code);
      const k = studentKey(studentName(body.name));
      const pin = pinCode(body.pin);
      const wrong = 'Kode kelas, nama, atau PIN salah.';
      const info = (await store.read(infoPath(code)))?.value as ClassInfo | undefined;
      const path = studentPath(code, k);
      if (!info || !(await store.read(path))) fail(401, wrong);
      const student = await reserve<Student>(path, STUDENT_TRIES);
      if (!(await matches(pin, student.pin))) fail(401, wrong);
      return profile(info!, k, student);
    },

    async me(_body, token) {
      const { s, student } = await currentStudent(token);
      throttle(s.i, 'me');
      return { name: student.name, done: Object.keys(student.done) };
    },

    /** Nilai tidak dipercaya dari browser: rangkaian dan kode dijalankan ulang di server. */
    async submit(body, token) {
      const { s, path, student } = await currentStudent(token);
      throttle(s.i, 'submit');
      const lesson = LESSONS.find((l) => l.id === body.lessonId);
      if (!lesson?.check) fail(400, 'Misi ini tidak dinilai.');
      const id = lesson!.id;
      if (student.done[id]) return { done: Object.keys(student.done) };
      if (typeof body.code !== 'string' || body.code.length > MAX_CODE) fail(400, 'Kode terlalu panjang.');
      let result, same = false;
      try {
        const board = asBoard(body.board);
        const parts = cleanParts(body.parts, board);
        same = fingerprint(parts, body.code as string) === fingerprint(lesson!.solution.parts, lesson!.solution.code);
        result = withTimeLimit(GRADING_MS, () => lesson!.check!(parts, body.code as string, board));
      } catch (err) {
        return fail(400, `Rangkaian tidak bisa dinilai: ${(err as Error).message}`);
      }
      if (!result.ok) fail(422, `Server belum menerima jawaban ini: ${result.message}`);
      const next = await update<Student>(path, (v) => ({
        ...v, done: { ...v.done, [id]: v.done[id] ?? now() },
        ...(same && !v.done[id] && { same: [...(v.same ?? []), id] }),
      }));
      return { done: Object.keys(next.done) };
    },

    async roster(_body, token) {
      const info = await teacherClass(token);
      throttle(info.id, 'roster');
      const paths = await store.list(studentPrefix(info.code));
      const students = [];
      for (let i = 0; i < paths.length; i += 10) {
        const batch = await Promise.all(paths.slice(i, i + 10).map(async (p) => ({ p, entry: await store.read(p) })));
        for (const { p, entry } of batch) {
          if (!entry) continue;
          const s = entry.value as Student;
          const done = Object.fromEntries(Object.entries(s.done).filter(([id]) => GRADED.has(id)));
          students.push({ key: p.slice(studentPrefix(info.code).length, -'.json'.length), name: s.name, done, same: s.same ?? [] });
        }
      }
      students.sort((a, b) => a.name.localeCompare(b.name, 'id'));
      return { code: info.code, className: info.name, students };
    },

    async removeStudent(body, token) {
      const info = await teacherClass(token);
      if (typeof body.key !== 'string' || !/^[0-9a-f]{32}$/.test(body.key)) fail(400, 'Siswa tidak dikenal.');
      await store.remove([studentPath(info.code, body.key as string)]);
      return {};
    },

    async deleteClass(body, token) {
      const info = await teacherClass(token);
      if (body.confirm !== info.code) fail(400, 'Ketik kode kelas untuk menghapus.');
      await store.remove([...(await store.list(studentPrefix(info.code))), infoPath(info.code)]);
      return {};
    },
  };

  return async function handle(body: unknown, token?: string): Promise<{ status: number; body: object }> {
    try {
      const data = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
      const action = typeof data.action === 'string' && Object.hasOwn(actions, data.action) ? actions[data.action] : null;
      if (!action) fail(400, 'Permintaan tidak dikenal.');
      return { status: 200, body: await action!(data, token) };
    } catch (err) {
      if (err instanceof ApiError) return { status: err.status, body: { error: err.message } };
      console.error(err);
      return { status: 500, body: { error: 'Terjadi masalah di server. Coba lagi sebentar.' } };
    }
  };
}
