import { describe, expect, it } from 'vitest';
import { createApi, MAX_STUDENTS } from '../server/core';
import { handleRequest, IP_LIMITS } from '../server/http';
import { createLimiter } from '../server/limiter';
import { selfTest } from '../server/selftest';
import { MemoryStore } from '../server/store';
import { LESSONS } from '../src/lessons/lessons';

const solution = (id: string) => LESSONS.find((l) => l.id === id)!.solution;

function setup() {
  let time = 1_000_000;
  const store = new MemoryStore();
  const api = createApi(store, () => time);
  const call = async (action: string, data: object = {}, token?: string) => (await api({ action, ...data }, token)) as { status: number; body: any };
  return { store, call, wait: (ms: number) => { time += ms; } };
}
async function withClass() {
  const t = setup();
  const teacher = (await t.call('createClass', { className: 'X TKJ 1', teacherName: 'Bu Rina', password: 'rahasia-guru' })).body;
  const join = (name: string, pin = '123456') => t.call('register', { code: teacher.code, name, pin });
  return { ...t, teacher, join };
}

describe('akun kelas', () => {
  it('menilai misi ESP32 memakai board yang dikirim', async () => {
    const { call, join } = await withClass();
    const token = (await join('Eka')).body.token;
    const lesson = LESSONS.find((l) => l.id === 'esp32-redup')!;
    const send = (board?: string) => call('submit', { lessonId: lesson.id, ...lesson.solution, board }, token);
    expect((await send()).status).toBe(400); // tanpa board dianggap Uno: GPIO34 tidak ada
    expect((await send('esp32')).body.done).toContain('esp32-redup');
  });

  it('guru membuat kelas, siswa daftar dan masuk tanpa membedakan huruf besar', async () => {
    const { call, teacher, join } = await withClass();
    expect(teacher.code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect((await join('Budi Santoso')).status).toBe(200);
    expect((await join('  budi   santoso ')).status).toBe(409);
    const login = await call('loginStudent', { code: teacher.code.toLowerCase(), name: 'BUDI SANTOSO', pin: '123456' });
    expect(login.status).toBe(200);
    expect(login.body.name).toBe('Budi Santoso');
    expect((await call('loginTeacher', { code: teacher.code, password: 'rahasia-guru' })).status).toBe(200);
  });

  it('sandi dan PIN tidak disimpan apa adanya', async () => {
    const { store, teacher, join } = await withClass();
    await join('Sari', '654321');
    const files = await store.list('kelas/');
    const all = JSON.stringify(await Promise.all(files.map(async (f) => (await store.read(f))!.value)));
    expect(all).not.toContain('654321');
    expect(all).not.toContain('rahasia-guru');
    expect(files.every((f) => f.startsWith(`kelas/${teacher.code}/`))).toBe(true);
  });

  it('PIN salah dikunci sementara, termasuk tebakan yang dikirim serentak', async () => {
    const { call, teacher, join, wait } = await withClass();
    await join('Budi');
    const guess = (pin: string) => call('loginStudent', { code: teacher.code, name: 'Budi', pin });
    const burst = await Promise.all(Array.from({ length: 30 }, (_, i) => guess(String(100000 + i))));
    expect(burst.filter((r) => r.status === 401).length).toBeLessThanOrEqual(8);
    for (let i = 0; i < 10; i++) await guess('000000');
    expect((await guess('123456')).status).toBe(429);
    wait(16 * 60_000);
    expect((await guess('123456')).status).toBe(200);
  });

  it('guru tidak bisa dikunci oleh tebakan siswa, dan sandi mudah ditolak', async () => {
    const { call, teacher } = await withClass();
    for (let i = 0; i < 20; i++) await call('loginTeacher', { code: teacher.code, password: 'tebakan-salah' });
    expect((await call('loginTeacher', { code: teacher.code, password: 'rahasia-guru' })).status).toBe(200);
    for (const password of ['12345678', 'aaaaaaaa', 'pendek'])
      expect((await call('createClass', { className: 'XI', teacherName: 'Pak A', password })).status, password).toBe(400);
  });

  it('menghentikan kode yang sengaja dibuat berat', async () => {
    const { call, join } = await withClass();
    const { token } = (await join('Budi')).body;
    const bomb = '#define a a a a a a a a a\nvoid setup(){ a }\nvoid loop(){}';
    const slow = `void setup(){ long x = 1; for(;;) x = ${Array(1500).fill('x').join('+')}; }\nvoid loop(){}`;
    for (const code of [bomb, slow]) {
      const started = Date.now();
      const res = await call('submit', { lessonId: 'blink', parts: solution('blink').parts, code }, token);
      expect(res.status).toBe(422);
      expect(res.body.error).toContain(code === bomb ? 'terlalu besar' : 'terlalu berat');
      expect(Date.now() - started).toBeLessThan(8000);
    }
  }, 30_000);

  it('membatasi seberapa sering satu akun membebani penyimpanan', async () => {
    const { call, teacher } = await withClass();
    let last = 200;
    for (let i = 0; i < 21; i++) last = (await call('roster', {}, teacher.token)).status;
    expect(last).toBe(429);
  });

  it('menilai ulang di server dan menolak jawaban yang salah', async () => {
    const { call, teacher, join } = await withClass();
    const { token } = (await join('Budi')).body;
    expect((await call('submit', { lessonId: 'led', parts: [], code: '' }, token)).status).toBe(422);
    const ok = await call('submit', { lessonId: 'led', ...solution('led') }, token);
    expect(ok.body.done).toEqual(['led']);
    const servo = await call('submit', { lessonId: 'servo', ...solution('servo') }, token);
    expect(servo.body.done).toEqual(['led', 'servo']);
    expect((await call('me', {}, token)).body.done).toEqual(['led', 'servo']);
    const roster = await call('roster', {}, teacher.token);
    expect(Object.keys(roster.body.students[0].done)).toEqual(['led', 'servo']);
    expect(JSON.stringify(roster.body)).not.toContain('hash');
    expect((await call('submit', { lessonId: 'bebas', parts: [], code: '' }, token)).status).toBe(400);
    expect((await call('submit', { lessonId: 'blink', parts: 'x', code: '' }, token)).status).toBe(400);
  });

  it('peran dan tanda tangan token diperiksa', async () => {
    const { call, teacher, join, wait } = await withClass();
    const { token } = (await join('Budi')).body;
    expect((await call('roster', {}, token)).status).toBe(401);
    expect((await call('me', {}, teacher.token)).status).toBe(401);
    expect((await call('roster', {})).status).toBe(401);
    const [body, sig] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url').toString()), r: 'guru' })).toString('base64url');
    expect((await call('roster', {}, `${forged}.${sig}`)).status).toBe(401);
    wait(25 * 3_600_000);
    expect((await call('roster', {}, teacher.token)).status).toBe(401);
  });

  it('guru hanya bisa mengelola kelasnya sendiri; akun yang dihapus kehilangan akses', async () => {
    const a = await withClass();
    const other = (await a.call('createClass', { className: 'Lain', teacherName: 'Pak Ari', password: 'sandi-lain-1' })).body;
    const old = (await a.join('Budi')).body;
    await a.call('removeStudent', { key: old.key }, other.token);
    expect((await a.call('me', {}, old.token)).status).toBe(200);
    await a.call('removeStudent', { key: old.key }, a.teacher.token);
    expect((await a.call('me', {}, old.token)).status).toBe(401);
    await a.join('Budi', '999999');
    expect((await a.call('me', {}, old.token)).status).toBe(401);
    expect((await a.call('deleteClass', { confirm: 'salah' }, a.teacher.token)).status).toBe(400);
    expect((await a.call('deleteClass', { confirm: a.teacher.code }, a.teacher.token)).status).toBe(200);
    expect(await a.store.list(`kelas/${a.teacher.code}/`)).toEqual([]);
    expect((await a.call('roster', {}, a.teacher.token)).status).toBe(401);
  });

  it('menolak masukan berbahaya', async () => {
    const { call, teacher, join } = await withClass();
    for (const name of ['=HYPERLINK("x")', '../info', '', 'a'.repeat(31), '123']) expect((await join(name)).status, name).toBe(400);
    expect((await call('register', { code: '../../', name: 'Budi', pin: '123456' })).status).toBe(400);
    expect((await join('Budi', '12345')).status).toBe(400);
    expect((await call('constructor')).status).toBe(400);
    expect((await call('removeStudent', { key: '../info' }, teacher.token)).status).toBe(400);
  });

  it('guru mereset PIN: nilai tetap, sesi lama berakhir', async () => {
    const a = await withClass();
    const old = (await a.join('Budi')).body;
    await a.call('submit', { lessonId: 'led', ...solution('led') }, old.token);
    expect((await a.call('resetPin', { key: old.key, pin: '111111' }, old.token)).status).toBe(401);
    expect((await a.call('resetPin', { key: old.key, pin: '12' }, a.teacher.token)).status).toBe(400);
    expect((await a.call('resetPin', { key: 'f'.repeat(32), pin: '111111' }, a.teacher.token)).status).toBe(404);
    expect((await a.call('resetPin', { key: old.key, pin: '111111' }, a.teacher.token)).status).toBe(200);
    expect((await a.call('me', {}, old.token)).status).toBe(401);
    const login = (pin: string) => a.call('loginStudent', { code: a.teacher.code, name: 'Budi', pin });
    expect((await login('123456')).status).toBe(401);
    expect((await login('111111')).body.done).toEqual(['led']);
  });

  it('kode pemulihan mengganti sandi guru sekali pakai', async () => {
    const { call, teacher, wait } = await withClass();
    expect(teacher.recovery).toMatch(/^([A-Z2-9]{4}-){3}[A-Z2-9]{4}$/);
    const reset = (recovery: string, password = 'sandi-baru-1') => call('resetPassword', { code: teacher.code, recovery, password });
    expect((await reset('AAAA-BBBB-CCCC-DDDD')).status).toBe(401);
    expect((await reset(teacher.recovery, '12345678')).status).toBe(400);
    const done = await reset(teacher.recovery.toLowerCase().replace(/-/g, ' '));
    expect(done.status).toBe(200);
    expect(done.body.recovery).not.toBe(teacher.recovery);
    expect((await reset(teacher.recovery)).status).toBe(401);
    expect((await call('roster', {}, teacher.token)).status).toBe(401);
    expect((await call('roster', {}, done.body.token)).status).toBe(200);
    expect((await call('loginTeacher', { code: teacher.code, password: 'rahasia-guru' })).status).toBe(401);
    expect((await call('loginTeacher', { code: teacher.code, password: 'sandi-baru-1' })).status).toBe(200);
    wait(60_000);
    const fresh = (await call('newRecovery', {}, done.body.token)).body.recovery;
    expect((await reset(done.body.recovery, 'sandi-baru-2')).status).toBe(401);
    expect((await reset(fresh, 'sandi-baru-2')).status).toBe(200);
  });

  it('menandai kiriman yang persis sama dengan contoh jawaban', async () => {
    const { call, teacher, join } = await withClass();
    const { token } = (await join('Budi')).body;
    const led = solution('led');
    await call('submit', { lessonId: 'led', parts: led.parts, code: `// punyaku\n${led.code}` }, token);
    const blink = solution('blink');
    await call('submit', { lessonId: 'blink', parts: blink.parts, code: blink.code.replace('delay(', 'delay(0 + ') }, token);
    const [student] = (await call('roster', {}, teacher.token)).body.students;
    expect(Object.keys(student.done)).toEqual(['led', 'blink']);
    expect(student.same).toEqual(['led']);
  });

  it('membatasi jumlah siswa', async () => {
    const { join } = await withClass();
    for (let i = 0; i < MAX_STUDENTS; i++) expect((await join(`Siswa ${i}`)).status).toBe(200);
    expect((await join('Satu Lagi')).status).toBe(409);
  }, 30_000);
});

describe('lapisan HTTP', () => {
  const api = createApi(new MemoryStore());
  const post = (body: string, headers: Record<string, string> = { 'content-type': 'application/json' }, limiter = createLimiter(IP_LIMITS)) =>
    handleRequest(new Request('http://x/api/kelas', { method: 'POST', headers, body }), api, limiter);
  it('menolak format yang salah dan data terlalu besar', async () => {
    expect((await post('{}', { 'content-type': 'text/plain' })).status).toBe(415);
    expect((await post('{')).status).toBe(400);
    expect((await post(`"${'a'.repeat(250_001)}"`)).status).toBe(413);
    expect((await post('null')).status).toBe(400);
  });
  it('mengerem pembuatan kelas dari satu alamat', async () => {
    const limiter = createLimiter(IP_LIMITS);
    const statuses = [];
    for (let i = 0; i < 7; i++) statuses.push((await post('{"action":"createClass"}', undefined, limiter)).status);
    expect(statuses).toEqual([400, 400, 400, 400, 400, 429, 429]);
  });
  it('uji mandiri penyimpanan lolos di store memori', async () => {
    const store = new MemoryStore();
    expect(await selfTest(store)).toEqual({ ok: true, step: 'selesai' });
    expect(await store.list('uji/')).toEqual(['uji/hasil.json']);
    expect(await selfTest(store)).toEqual({ ok: true, step: 'selesai' });
  });
});
