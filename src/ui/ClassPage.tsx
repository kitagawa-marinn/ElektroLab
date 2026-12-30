// Halaman kelas: masuk siswa, masuk/buat kelas guru, dan rekap nilai.
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { request, useAccount, type Profile } from '../account/account';
import { LESSONS } from '../lessons/lessons';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '../store';

const GRADED = LESSONS.filter((l) => l.check);

function Form({ submit, label, children }: { submit: (data: Record<string, string>) => Promise<void>; label: string; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true);
    setError(null);
    try {
      await submit(data);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={onSubmit}>
      {children}
      {error && <p className="bad" role="alert">{error}</p>}
      <button className="btn primary" disabled={busy}>{busy ? 'Menunggu…' : label}</button>
    </form>
  );
}

const Field = ({ label, note, ...input }: { label: string; note?: string } & React.InputHTMLAttributes<HTMLInputElement>) => (
  <label>{label}
    <input required autoComplete="off" {...input} />
    {note && <small className="muted">{note}</small>}
  </label>
);
const codeField = <Field label="Kode kelas" name="code" minLength={6} maxLength={6} autoCapitalize="characters" className="code-input" />;
const pinProps = { type: 'password', inputMode: 'numeric' as const, pattern: '\\d{6}', maxLength: 6, title: '6 angka' };

function Choice<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="choice">
      {options.map(([id, label]) => <button type="button" key={id} aria-pressed={value === id} onClick={() => onChange(id)}>{label}</button>)}
    </div>
  );
}

function SignedOut() {
  const { signIn, notice } = useAccount();
  const [student, setStudent] = useState<'masuk' | 'daftar'>('masuk');
  const [teacher, setTeacher] = useState<'masuk' | 'buat' | 'lupa'>('masuk');
  return (
    <div className="kelas-body">
      <h2>Kelas</h2>
      <p>Masuk supaya misi yang kamu selesaikan tercatat untuk gurumu. Tanpa masuk pun lab tetap bisa dipakai.</p>
      {notice && <p className="bad" role="alert">{notice}</p>}
      <div className="kelas-cols">
        <section>
          <h3>Siswa</h3>
          <Choice value={student} onChange={setStudent} options={[['masuk', 'Masuk'], ['daftar', 'Daftar baru']]} />
          <Form key={student} label={student === 'masuk' ? 'Masuk' : 'Daftar'} submit={async (d) => {
            if (student === 'daftar' && d.pin !== d.again) throw new Error('Kedua PIN tidak sama.');
            const action = student === 'masuk' ? 'loginStudent' : 'register';
            signIn('siswa', await request<Profile>(action, { code: d.code, name: d.name, pin: d.pin }));
          }}>
            {codeField}
            <Field label="Nama" name="name" minLength={2} maxLength={30} note="Cukup nama panggilan atau nama depan." />
            <Field label="PIN (6 angka)" name="pin" {...pinProps} />
            {student === 'daftar' && <Field label="Ulangi PIN" name="again" {...pinProps} />}
          </Form>
        </section>
        <section>
          <h3>Guru</h3>
          <Choice value={teacher} onChange={setTeacher} options={[['masuk', 'Masuk'], ['buat', 'Buat kelas'], ['lupa', 'Lupa sandi']]} />
          <Form key={teacher} label={teacher === 'masuk' ? 'Masuk sebagai guru' : teacher === 'buat' ? 'Buat kelas' : 'Ganti kata sandi'} submit={async (d) => {
            const action = teacher === 'masuk' ? 'loginTeacher' : teacher === 'buat' ? 'createClass' : 'resetPassword';
            signIn('guru', await request<Profile>(action, d));
          }}>
            {teacher !== 'buat' ? codeField : (
              <>
                <Field label="Nama kelas" name="className" minLength={2} maxLength={40} placeholder="X TKJ 1" />
                <Field label="Nama guru" name="teacherName" minLength={2} maxLength={40} />
              </>
            )}
            {teacher === 'lupa' && <Field label="Kode pemulihan" name="recovery" maxLength={32} autoCapitalize="characters" className="code-input" note="16 karakter yang kamu catat saat membuat kelas." />}
            <Field label={teacher === 'lupa' ? 'Kata sandi baru' : 'Kata sandi'} name="password" type="password" minLength={8} maxLength={100}
              note={teacher === 'masuk' ? undefined : 'Minimal 8 karakter, campur huruf dan angka.'} />
          </Form>
        </section>
      </div>
    </div>
  );
}

function StudentView({ openLab }: { openLab: () => void }) {
  const { session, recorded, signOut, refresh } = useAccount();
  const { done, openLesson } = useStore(useShallow((s) => ({ done: s.done, openLesson: s.openLesson })));
  useEffect(() => { void refresh(); }, [refresh]);
  return (
    <div className="kelas-body narrow">
      <header className="kelas-head">
        <div>
          <h2>{session!.name}</h2>
          <p className="muted">{session!.className}, kode {session!.code}</p>
        </div>
        <button className="btn" onClick={() => signOut()}>Keluar</button>
      </header>
      <p>{recorded.length} dari {GRADED.length} misi sudah tercatat. Di komputer bersama, selalu tekan Keluar setelah selesai.</p>
      <ol className="missions">
        {GRADED.map((l) => (
          <li key={l.id}>
            <button onClick={() => { openLesson(l.id); openLab(); }}>
              <span>{l.title}</span>
              <span className={recorded.includes(l.id) ? 'power-on' : 'muted'}>
                {recorded.includes(l.id) ? 'Tercatat' : done.includes(l.id) ? 'Belum terkirim' : 'Belum selesai'}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

interface Roster { className: string; code: string; students: { key: string; name: string; done: Record<string, number>; same: string[] }[] }

const day = (t: number) => new Date(t).toLocaleDateString('sv-SE'); // YYYY-MM-DD waktu setempat
function downloadCsv(roster: Roster) {
  // awalan ' mencegah isi sel dijalankan sebagai rumus di Excel
  const cell = (v: string | number) => `"${String(v).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;
  const rows = [
    ['Nama', 'Jumlah selesai', ...GRADED.map((l) => l.title)],
    ...roster.students.map((s) => [s.name, Object.keys(s.done).length, ...GRADED.map((l) => (s.done[l.id] ? day(s.done[l.id]) + (s.same.includes(l.id) ? ' (sama dengan contoh)' : '') : ''))]),
  ];
  const csv = '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  Object.assign(document.createElement('a'), { href: url, download: `rekap-${roster.code}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function TeacherView() {
  const { session, signOut, recovery, setRecovery } = useAccount();
  const [roster, setRoster] = useState<Roster | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const token = session!.token;
  const run = useCallback(async (job: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await job();
    } catch (err) {
      if ((err as { status?: number }).status === 401) signOut((err as Error).message);
      else setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }, [signOut]);
  const load = useCallback(() => run(async () => setRoster(await request<Roster>('roster', {}, token))), [run, token]);
  useEffect(() => { void load(); }, [load]);

  return (
    <div className="kelas-body">
      <header className="kelas-head">
        <div>
          <h2>{session!.className}</h2>
          <p className="muted">{session!.name}</p>
        </div>
        <button className="btn" onClick={() => signOut()}>Keluar</button>
      </header>
      <div className="class-code">
        <span>Kode kelas</span>
        <strong>{session!.code}</strong>
        <button className="btn" onClick={() => void navigator.clipboard?.writeText(session!.code).then(() => setCopied(true))}>
          {copied ? 'Tersalin' : 'Salin'}
        </button>
        <p className="muted">Siswa membuka menu Kelas, memilih Daftar baru, lalu memasukkan kode ini.</p>
      </div>
      {recovery && (
        <div className="class-code recovery" role="status">
          <span>Kode pemulihan</span>
          <strong>{recovery}</strong>
          <p>Catat sekarang di tempat yang aman. Kode ini satu-satunya cara masuk lagi kalau kata sandi lupa, dan tidak akan ditampilkan lagi.</p>
          <button className="btn" onClick={() => setRecovery(null)}>Sudah kucatat</button>
        </div>
      )}
      <div className="row">
        <button className="btn" onClick={() => void load()} disabled={busy}>{busy ? 'Memuat…' : 'Muat ulang'}</button>
        <button className="btn" onClick={() => roster && downloadCsv(roster)} disabled={!roster?.students.length}>Unduh CSV</button>
      </div>
      {error && <p className="bad" role="alert">{error}</p>}
      {roster && !roster.students.length && <p>Belum ada siswa. Bagikan kode kelas di atas.</p>}
      {!!roster?.students.length && (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Nama</th>
                  <th scope="col">Selesai</th>
                  {GRADED.map((l, i) => <th scope="col" key={l.id} title={l.title}><abbr title={l.title}>{i + 1}</abbr></th>)}
                  <th scope="col"><span className="sr">Tindakan</span></th>
                </tr>
              </thead>
              <tbody>
                {roster.students.map((s) => (
                  <tr key={s.key}>
                    <th scope="row">{s.name}</th>
                    <td>{Object.keys(s.done).length}/{GRADED.length}</td>
                    {GRADED.map((l) => {
                      const same = s.same.includes(l.id);
                      return (
                        <td key={l.id} className={s.done[l.id] ? (same ? 'tick same' : 'tick') : ''}
                          title={s.done[l.id] ? `${l.title}: ${day(s.done[l.id])}${same ? ', sama persis dengan contoh jawaban' : ''}` : `${l.title}: belum`}>
                          {s.done[l.id] ? <><span aria-hidden="true">{same ? '≡' : '✓'}</span><span className="sr">{same ? 'selesai, sama dengan contoh' : 'selesai'}</span></> : <span className="sr">belum</span>}
                        </td>
                      );
                    })}
                    <td className="actions">
                      <button className="ghost" onClick={() => {
                        const suggestion = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0');
                        const pin = prompt(`PIN baru untuk ${s.name} (6 angka). Nilainya tetap.`, suggestion)?.trim();
                        if (!pin) return;
                        void run(async () => { await request('resetPin', { key: s.key, pin }, token); alert(`PIN ${s.name} sekarang ${pin}.`); });
                      }}>Reset PIN</button>
                      <button className="ghost danger" onClick={() => {
                        if (!confirm(`Hapus ${s.name} beserta nilainya? Kalau hanya lupa PIN, pakai Reset PIN.`)) return;
                        void run(async () => { await request('removeStudent', { key: s.key }, token); await load(); });
                      }}>Hapus</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted">✓ selesai. ≡ rangkaian dan kodenya sama persis dengan contoh jawaban, jadi sebaiknya tanyakan ke siswanya.</p>
          <ol className="legend">{GRADED.map((l) => <li key={l.id}>{l.title}</li>)}</ol>
        </>
      )}
      <button className="ghost" onClick={() => {
        if (!confirm('Buat kode pemulihan baru? Kode yang lama tidak berlaku lagi.')) return;
        void run(async () => setRecovery((await request<{ recovery: string }>('newRecovery', {}, token)).recovery));
      }}>Buat kode pemulihan baru</button>
      <button className="ghost danger delete-class" onClick={() => {
        const typed = prompt(`Menghapus kelas akan menghapus semua siswa dan nilainya. Ketik ${session!.code} untuk melanjutkan.`);
        if (typed === null) return;
        void run(async () => { await request('deleteClass', { confirm: typed.trim().toUpperCase() }, token); signOut('Kelas sudah dihapus.'); });
      }}>Hapus kelas ini</button>
    </div>
  );
}

export function ClassPage({ openLab }: { openLab: () => void }) {
  const role = useAccount((s) => s.session?.role);
  return (
    <main className="kelas">
      {role === 'guru' ? <TeacherView /> : role === 'siswa' ? <StudentView openLab={openLab} /> : <SignedOut />}
    </main>
  );
}
