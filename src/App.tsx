import { useState } from 'react';
import { useStore } from './store';
import { Catalog } from './ui/Catalog';
import { CodePanel } from './ui/CodePanel';
import { LessonPanel } from './ui/LessonPanel';
import { useBuzzerSound, useClock } from './ui/useSimulation';
import { Workbench } from './ui/Workbench';

type Pane = 'lesson' | 'bench' | 'code';

export function App() {
  const [page, setPage] = useState<'lab' | 'catalog'>('lab');
  const [pane, setPane] = useState<Pane>('bench');
  const [muted, setMuted] = useState(false);
  const { running, run, stop } = useStore();
  useClock();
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
          <button aria-current={page === 'catalog' ? 'page' : undefined} onClick={() => setPage('catalog')}>Katalog</button>
        </nav>
        {page === 'lab' && (
          <div className="actions">
            <button className="quiet" aria-pressed={muted} onClick={() => setMuted(!muted)}>{muted ? 'Suara mati' : 'Suara nyala'}</button>
            <button className={running ? 'power stop' : 'power'} onClick={running ? stop : run}>{running ? 'Berhenti' : 'Jalankan'}</button>
          </div>
        )}
      </header>
      {page === 'catalog' ? <Catalog /> : (
        <main className="lab" data-pane={pane}>
          <LessonPanel />
          <Workbench />
          <CodePanel />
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
