import { projectOf } from '../projects/projects';
import { useStore } from '../store';

/** Panel kiri di Lab saat sebuah projek dibuka: langkah perakitan satu per satu. */
export function ProjectPanel({ showProjects, openMission }: { showProjects: () => void; openMission: () => void }) {
  const lessonId = useStore((s) => s.lessonId);
  const step = useStore((s) => s.projectStep);
  const running = useStore((s) => s.running);
  const setStep = useStore((s) => s.setProjectStep);
  const stop = useStore((s) => s.stop);
  const reset = useStore((s) => s.resetProject);
  const project = projectOf(lessonId)!;
  const last = project.steps.length - 1;
  const now = project.steps[Math.min(step, last)];
  const go = (n: number) => { if (running) stop(); setStep(n); };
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
      <div className="row">
        <button className="btn" disabled={step === 0} onClick={() => go(step - 1)}>‹ Kembali</button>
        <button className="btn primary" disabled={step === last} onClick={() => go(step + 1)}>Lanjut ›</button>
      </div>
      {step === last && (
        <div className="result good">
          <p>Rakitan selesai. Tekan Jalankan di atas, lalu coba:</p>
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
      <button className="ghost solution" onClick={() => { if (confirm('Kembalikan kode dan rangkaian ke bentuk awal projek?')) reset(); }}>
        Kembalikan kode awal
      </button>
    </section>
  );
}
