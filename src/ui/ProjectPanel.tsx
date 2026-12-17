import { useState } from 'react';
import { PROJECT_PREFIX, projectById, stateAt } from '../projects/projects';
import { useStore } from '../store';

/** Panel kiri di Lab saat sebuah projek dibuka: langkah perakitan satu per satu. */
export function ProjectPanel({ showProjects, openMission }: { showProjects: () => void; openMission: () => void }) {
  const lessonId = useStore((s) => s.lessonId);
  const parts = useStore((s) => s.work[s.lessonId]?.parts.length ?? 0);
  const openProject = useStore((s) => s.openProject);
  const clearBoard = useStore((s) => s.clearBoard);
  const project = projectById(lessonId.slice(PROJECT_PREFIX.length))!;
  const last = project.steps.length - 1;
  // papan yang sudah berisi dianggap sedang dikerjakan; mulai dari langkah terakhir
  const [step, setStep] = useState(() => (parts > 0 ? last : 0));
  const go = (n: number) => {
    setStep(n);
    openProject(project.id, n);
  };
  const now = project.steps[step];
  const full = stateAt(project, last).parts.length;
  return (
    <section className="panel lesson project-panel" aria-label="Langkah perakitan projek">
      <div className="row between">
        <button className="ghost" onClick={showProjects}>‹ Semua projek</button>
        <button className="ghost" onClick={openMission}>Ke misi belajar</button>
      </div>
      <h2>{project.title}</h2>
      <p className="muted">Langkah {step + 1} dari {project.steps.length}</p>
      <div className="stepbar" role="progressbar" aria-valuemin={1} aria-valuemax={project.steps.length} aria-valuenow={step + 1} aria-label="Kemajuan perakitan">
        {project.steps.map((s, i) => <i key={s.title} className={i <= step ? 'on' : ''} />)}
      </div>
      <h3>{now.title}</h3>
      <p>{now.text}</p>
      {now.code && <p className="hint">Program sudah dimuat di panel Kode. Tekan Jalankan di atas untuk mengujinya.</p>}
      <div className="row">
        <button className="btn" disabled={step === 0} onClick={() => go(step - 1)}>‹ Kembali</button>
        <button className="btn primary" disabled={step === last} onClick={() => go(step + 1)}>Lanjut ›</button>
      </div>
      {step === last && (
        <div className="result good">
          <p>Rangkaian lengkap ({full} komponen). Coba hal berikut:</p>
          <ul>{project.tests.map((t) => <li key={t}>{t}</li>)}</ul>
        </div>
      )}
      <details className="steplist">
        <summary>Semua langkah</summary>
        <ol>
          {project.steps.map((s, i) => (
            <li key={s.title}><button className="link" aria-current={i === step ? 'step' : undefined} onClick={() => go(i)}>{s.title}</button></li>
          ))}
        </ol>
      </details>
      <button className="ghost solution" onClick={() => { if (confirm('Kosongkan papan dan rakit sendiri sambil mengikuti langkah?')) clearBoard(); }}>
        Kosongkan papan, rakit sendiri
      </button>
    </section>
  );
}
