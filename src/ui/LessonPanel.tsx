import { useState } from 'react';
import { LESSONS } from '../lessons/lessons';
import { useStore } from '../store';

export function LessonPanel() {
  const { lessonId, done, result, openLesson, checkAnswer, loadSolution } = useStore();
  const [hint, setHint] = useState<string | null>(null);
  const index = LESSONS.findIndex((l) => l.id === lessonId);
  const lesson = LESSONS[index];
  const next = LESSONS[index + 1];
  const graded = LESSONS.filter((l) => l.check);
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
      <h2>{lesson.title}</h2>
      <p className="goal">{lesson.goal}</p>
      {lesson.theory.map((t) => <p key={t}>{t}</p>)}
      <ol>{lesson.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      <div className="row">
        {lesson.check && <button className="btn primary" onClick={checkAnswer}>Cek jawaban</button>}
        <button className="btn" onClick={() => setHint(hint === lesson.id ? null : lesson.id)} aria-expanded={hint === lesson.id}>Petunjuk</button>
      </div>
      {hint === lesson.id && <p className="hint">{lesson.hint}</p>}
      {result && (
        <div className={result.ok ? 'result good' : 'result bad'} role="status">
          <p>{result.message}</p>
          {result.ok && next && <button className="btn" onClick={() => openLesson(next.id)}>Lanjut: {next.title}</button>}
        </div>
      )}
      {lesson.check && (
        <button className="ghost solution" onClick={() => { if (confirm('Ganti rangkaian dan kodemu dengan contoh jawaban?')) loadSolution(); }}>
          Lihat contoh jawaban
        </button>
      )}
    </section>
  );
}
