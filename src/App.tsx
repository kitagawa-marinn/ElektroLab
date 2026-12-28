import { useQuality } from './three/quality';
import { useEffect, useState } from 'react';
import { useAccount } from './account/account';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from './store';
import { isProjectId } from './projects/projects';
import { Catalog } from './ui/Catalog';
import { Icon } from './ui/icons';
import { ClassPage } from './ui/ClassPage';
import { CodePanel } from './ui/CodePanel';
import { LessonPanel } from './ui/LessonPanel';
import { ProjectPanel } from './ui/ProjectPanel';
import { Projects } from './ui/Projects';
import { ProjectStage } from './ui/ProjectStage';
import { useBuzzerSound, useClock, useNarrow } from './ui/useSimulation';
import { SelectedPart, Workbench, type Panels } from './ui/Workbench';

type Pane = 'lesson' | 'bench' | 'code';

/** panel samping yang terbuka di komputer; diingat di browser ini */
function savedPanels(): Panels {
  try {
    const v = JSON.parse(localStorage.getItem('elektrolab-panel') ?? '') as Partial<Panels>;
    return { lesson: v.lesson !== false, code: v.code !== false };
  } catch {
    // di layar laptop kecil panel kode tertutup dulu supaya papan lega
    return { lesson: true, code: window.innerWidth >= 1200 };
  }
}

export function App() {
  const [page, setPage] = useState<'lab' | 'projects' | 'catalog' | 'class'>('lab');
  const [pane, setPane] = useState<Pane>('bench');
  const [muted, setMuted] = useState(false);
  const [panels, setPanels] = useState(savedPanels);
  const togglePanel = (key: keyof Panels) => {
    const next = { ...panels, [key]: !panels[key] };
    setPanels(next);
    try { localStorage.setItem('elektrolab-panel', JSON.stringify(next)); } catch { /* penyimpanan diblokir */ }
  };
  // kalau kodenya salah, tampilkan supaya barisnya bisa dilihat
  const codeError = useStore((s) => s.codeError);
  useEffect(() => { if (codeError) setPanels((p) => ({ ...p, code: true })); }, [codeError]);
  const { running, run, stop, lessonId, openLesson } = useStore(useShallow((s) => ({ running: s.running, run: s.run, stop: s.stop, lessonId: s.lessonId, openLesson: s.openLesson })));
  const session = useAccount((s) => s.session);
  const refresh = useAccount((s) => s.refresh);
  useEffect(() => { void refresh(); }, [refresh]);
  useClock();
  const lite = useQuality((q) => q.lite);
  const toggleQuality = useQuality((q) => q.toggle);
  const narrow = useNarrow();
  useBuzzerSound(muted);
  return (
    <div className="app">
      <header className="topbar">
        <h1>
          <span className="bands" aria-hidden="true"><i /><i /><i /><i /></span>
          ElektroLab
        </h1>
        <nav aria-label="Halaman">
          <button aria-current={page === 'lab' ? 'page' : undefined} onClick={() => setPage('lab')}>Lab</button>
          <button aria-current={page === 'projects' ? 'page' : undefined} onClick={() => setPage('projects')}>Projek</button>
          <button aria-current={page === 'catalog' ? 'page' : undefined} onClick={() => setPage('catalog')}>Katalog</button>
          <button aria-current={page === 'class' ? 'page' : undefined} onClick={() => setPage('class')}>Kelas</button>
        </nav>
        {session && <span className="who">{session.name}</span>}
        {page !== 'class' && (
          <button className="quiet gfx" onClick={toggleQuality} title="Ringan cocok untuk HP; Halus untuk laptop atau komputer">
            {lite ? 'Grafis: ringan' : 'Grafis: halus'}
          </button>
        )}
        {page === 'lab' && (
          <div className="actions">
            <button className="quiet" aria-pressed={muted} onClick={() => setMuted(!muted)}>{muted ? 'Suara mati' : 'Suara nyala'}</button>
            <button className={running ? 'power stop' : 'power'} onClick={running ? stop : run}><Icon name={running ? 'stop' : 'play'} />{running ? 'Berhenti' : 'Jalankan'}</button>
          </div>
        )}
      </header>
      {page === 'catalog' ? <Catalog /> : page === 'projects' ? <Projects openLab={() => { setPane('bench'); setPage('lab'); }} /> : page === 'class' ? <ClassPage openLab={() => { setPane('bench'); setPage('lab'); }} /> : (
        <main className="lab" data-pane={pane} data-lesson={panels.lesson ? 'on' : 'off'} data-code={panels.code ? 'on' : 'off'}>
          {isProjectId(lessonId) ? <ProjectPanel showProjects={() => setPage('projects')} openMission={() => openLesson('led')} /> : <LessonPanel />}
          {isProjectId(lessonId) ? <ProjectStage panels={panels} togglePanel={togglePanel} /> : <Workbench narrow={narrow} panels={panels} togglePanel={togglePanel} />}
          <div className="side">
            {!narrow && !isProjectId(lessonId) && <SelectedPart />}
            <CodePanel />
          </div>
          <nav className="pane-switch" aria-label="Panel">
            {([['lesson', 'Misi'], ['bench', 'Papan'], ['code', 'Kode']] as [Pane, string][]).map(([id, label]) => (
              <button key={id} aria-pressed={pane === id} onClick={() => setPane(id)}>{label}</button>
            ))}
          </nav>
        </main>
      )}
    </div>
  );
}
