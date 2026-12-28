import { useState } from 'react';
import { useAccount } from '../account/account';
import { LESSONS } from '../lessons/lessons';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '../store';

export function LessonPanel() {
  const { lessonId, done, result, openLesson, checkAnswer, loadSolution } = useStore(useShallow((s) => ({ lessonId: s.lessonId, done: s.done, result: s.result, openLesson: s.openLesson, checkAnswer: s.checkAnswer, loadSolution: s.loadSolution })));
  const [hint, setHint] = useState<string | null>(null);
  const { session, recorded, sending, record } = useAccount();
  const index = LESSONS.findIndex((l) => l.id === lessonId);
  const lesson = LESSONS[index];
  const next = LESSONS[index + 1];
  const graded = LESSONS.filter((l) => l.check);
  const student = session?.role === 'siswa';
  const isRecorded = recorded.includes(lessonId);
  const status = sending[lessonId];
  const send = () => {
    const s = useStore.getState();
    const work = s.work[s.lessonId];
    if (work) void record(s.lessonId, work.parts, work.code, work.board);
  };
  const check = () => {
    checkAnswer();
    if (useStore.getState().result?.ok) send();
  };
  return (
    <section className="panel lesson" aria-label="Materi dan tantangan">
      <label className="picker">
        <span>Misi ({done.length} dari {graded.length} selesai)</span>
        <select value={lessonId} onChange={(e) => openLesson(e.target.value)}>
          {LESSONS.map((l, i) => (
            <option key={l.id} value={l.id}>{done.includes(l.id) ? '✓ ' : ''}{i ? `${i}. ` : ''}{l.title}</option>
          ))}
        </select>
      </label>
      <progress className="done" value={done.length} max={graded.length} aria-label="Misi selesai" />
      <h2>{lesson.title}</h2>
      <p className="goal">{lesson.goal}</p>
      {lesson.theory.map((t) => <p key={t}>{t}</p>)}
      <ol className="todo">{lesson.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      <div className="row">
        {lesson.check && <button className="btn primary" onClick={check}>Cek jawaban</button>}
        <button className="btn" onClick={() => setHint(hint === lesson.id ? null : lesson.id)} aria-expanded={hint === lesson.id}>Petunjuk</button>
      </div>
      {hint === lesson.id && <p className="hint">{lesson.hint}</p>}
      {result && (
        <div className={result.ok ? 'result good' : 'result bad'} role="status">
          <p>{result.message}</p>
          {result.ok && next && <button className="btn" onClick={() => openLesson(next.id)}>Lanjut: {next.title}</button>}
        </div>
      )}
      {student && lesson.check && (isRecorded || status || done.includes(lessonId)) && (
        <p className={isRecorded ? 'record good' : 'record'} role="status">
          {isRecorded ? 'Sudah tercatat di rekap guru.'
            : status?.state === 'kirim' ? 'Mengirim ke rekap guru…'
            : status?.state === 'gagal' ? `Belum tercatat. ${status.message}`
            : 'Selesai di komputer ini, tetapi belum tercatat di kelas.'}
          {!isRecorded && status?.state !== 'kirim' && <button className="btn" onClick={check}>Kirim ke guru</button>}
        </p>
      )}
      {/* siswa yang sudah masuk baru boleh melihat contoh setelah misinya tercatat */}
      {lesson.check && (!student || isRecorded) && (
        <button className="ghost solution" onClick={() => { if (confirm('Ganti rangkaian dan kodemu dengan contoh jawaban?')) loadSolution(); }}>
          Lihat contoh jawaban
        </button>
      )}
    </section>
  );
}
