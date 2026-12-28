import { useState } from 'react';
import { boardName, PROJECTS, type Project } from '../projects/projects';
import { PART_NAME, useStore } from '../store';
import { thumb } from './thumbs';

type Tab = 'bahan' | 'alat' | 'rakit' | 'uji';
const TABS: [Tab, string][] = [['bahan', 'Bahan'], ['alat', 'Alat'], ['rakit', 'Perakitan'], ['uji', 'Uji di web']];
const LEVELS = ['Semua', 'Pemula', 'Menengah', 'Lanjut'] as const;

export function Projects({ openLab }: { openLab: () => void }) {
  const [id, setId] = useState<string | null>(null);
  const [level, setLevel] = useState<(typeof LEVELS)[number]>('Semua');
  const project = PROJECTS.find((p) => p.id === id);
  if (project) return <Detail project={project} back={() => setId(null)} openLab={openLab} />;
  const shown = PROJECTS.filter((p) => level === 'Semua' || p.level === level);
  return (
    <main className="projects">
      <header className="projects-head">
        <h2>Ide projek</h2>
        <p>Pilih projek, siapkan bahannya, rakit langkah demi langkah, lalu coba langsung di Lab tanpa membeli apa pun.</p>
        <div className="choice" role="group" aria-label="Tingkat kesulitan">
          {LEVELS.map((l) => <button key={l} aria-pressed={level === l} onClick={() => setLevel(l)}>{l}</button>)}
        </div>
      </header>
      <ul className="project-grid">
        {shown.map((p) => (
          <li key={p.id}>
            <button className="project-card" onClick={() => setId(p.id)}>
              <span className="shelf" role="img" aria-label={`Komponen: ${partsOf(p).map((t) => PART_NAME[t]).join(', ')}`}>
                <img className="main" src={thumb(p.board)} alt="" />
                {partsOf(p).slice(0, 4).map((t) => <img key={t} src={thumb(t)} alt="" />)}
              </span>
              <strong>{p.title}</strong>
              <span>{p.summary}</span>
              <span className={`level ${p.level.toLowerCase()}`}>{p.level}</span>
              <small className="muted">{p.minutes} menit · {p.steps.length} langkah · {p.materials.length} bahan</small>
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}

/** jenis komponen utama projek, yang paling khas (bukan kabel/resistor) didahulukan */
const COMMON = ['resistor', 'led', 'button'];
const partsOf = (p: Project) => [...new Set(p.parts.map((q) => q.type))]
  .filter((t) => t !== 'wire')
  .sort((a, b) => Number(COMMON.includes(a)) - Number(COMMON.includes(b)));

function Detail({ project, back, openLab }: { project: Project; back: () => void; openLab: () => void }) {
  const [tab, setTab] = useState<Tab>('bahan');
  const [have, setHave] = useState<ReadonlySet<string>>(new Set());
  const openProject = useStore((s) => s.openProject);
  const materials = project.materials;
  const last = project.steps.length - 1;
  const start = (step: number) => { openProject(project.id, step); openLab(); };
  const toggle = (name: string) => setHave((h) => { const n = new Set(h); if (n.has(name)) n.delete(name); else n.add(name); return n; });
  return (
    <main className="projects detail">
      <button className="ghost" onClick={back}>‹ Semua projek</button>
      <header className="detail-head">
        <div>
          <span className={`level ${project.level.toLowerCase()}`}>{project.level}</span>
          <h2>{project.title}</h2>
          <p>{project.summary}</p>
          <small className="muted">{project.minutes} menit · papan {boardName(project.board)} · {project.materials.length} bahan</small>
        </div>
        <div className="cta">
          <button className="btn primary" onClick={() => start(0)}>Rakit dan uji, langkah demi langkah</button>
          <button className="btn" onClick={() => start(last)}>Langsung coba yang sudah jadi</button>
        </div>
      </header>
      <div className="tabs" role="tablist" aria-label="Isi projek">
        {TABS.map(([t, label]) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{label}</button>)}
      </div>
      <section className="tabpanel" role="tabpanel" aria-label={TABS.find(([t]) => t === tab)![1]}>
        {tab === 'bahan' && (
          <>
            <p className="muted">{have.size} dari {materials.length} bahan sudah siap. Centang yang sudah kamu punya.</p>
            <ul className="materials">
              {materials.map((m) => (
                <li key={m.name}>
                  <label>
                    <input type="checkbox" checked={have.has(m.name)} onChange={() => toggle(m.name)} />
                    <span className="qty">{m.qty}×</span>
                    <span><strong>{m.name}</strong><small className="muted">{m.use}</small></span>
                  </label>
                </li>
              ))}
            </ul>
            <p className="muted">Harga berbeda-beda di tiap toko, jadi tidak dicantumkan. Di Lab semua bahan ini gratis.</p>
          </>
        )}
        {tab === 'alat' && (
          <>
            <ul className="tools">{project.tools.map((t) => <li key={t}>{t}</li>)}</ul>
            <h3>Cara kerja</h3>
            {project.how.map((t) => <p key={t}>{t}</p>)}
          </>
        )}
        {tab === 'rakit' && (
          <ol className="assembly">
            {project.steps.map((s, i) => (
              <li key={s.title}>
                <div>
                  <strong>{s.title}</strong>
                  <p>{s.text}</p>
                </div>
                <button className="btn" onClick={() => start(i)}>Lihat langkah ini</button>
              </li>
            ))}
          </ol>
        )}
        {tab === 'uji' && (
          <>
            <p>Buka adegan 3D-nya, tekan Jalankan, lalu coba:</p>
            <ul>{project.tests.map((t) => <li key={t}>{t}</li>)}</ul>
            <h3>Ide pengembangan</h3>
            <ul>{project.ideas.map((t) => <li key={t}>{t}</li>)}</ul>
            <button className="btn primary" onClick={() => start(last)}>Coba yang sudah jadi</button>
          </>
        )}
      </section>
    </main>
  );
}
