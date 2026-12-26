import { OrbitControls } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { useLayoutEffect, useState } from 'react';
import { Vector3 } from 'three';
import { Table, StepCtx } from '../projects/kit';
import { projectOf, type Input } from '../projects/projects';
import { SCENES } from '../projects/scenes';
import { useStore } from '../store';
import { Bench } from '../three/Bench';
import { Studio } from '../three/materials';
import { Throttle, canvasQuality, useLite } from '../three/quality';
import { PanelToggle, type Panels } from './Workbench';

function Slider({ input }: { input: Input }) {
  const value = useStore((s) => Number(s.work[s.lessonId]?.parts.find((p) => p.id === input.part)?.props[input.prop] ?? 0));
  const patch = useStore((s) => s.patchPart);
  const raw = useStore((s) => s.work[s.lessonId]?.parts.find((p) => p.id === input.part)?.props[input.prop]);
  const shown = Math.round(value * (input.scale ?? 1));
  if (input.toggle) {
    return (
      <label className="slider check">
        <span><input type="checkbox" checked={!!raw} onChange={(e) => patch(input.part, { [input.prop]: e.target.checked })} /> {input.label}</span>
      </label>
    );
  }
  return (
    <label className="slider">
      <span>{input.label}: <b>{shown} {input.unit}</b></span>
      <input type="range" min={input.min} max={input.max} step={input.step} value={value} onChange={(e) => patch(input.part, { [input.prop]: Number(e.target.value) })} />
    </label>
  );
}

/** Kamera awal projek; makin sempit layarnya, makin jauh supaya adegan tetap muat. */
function Rig({ view }: { view: { pos: [number, number, number]; target: [number, number, number] } }) {
  const { camera, size } = useThree();
  useLayoutEffect(() => {
    const k = Math.max(1, 1.45 / (size.width / Math.max(1, size.height)));
    const target = new Vector3(...view.target);
    camera.position.copy(target.clone().add(new Vector3(...view.pos).sub(target).multiplyScalar(k)));
    camera.lookAt(target);
  }, [camera, size.width, size.height, view]);
  return null;
}

/** Panggung 3D projek: dunia nyata (rakitan sungguhan) atau skema breadboard-nya. */
export function ProjectStage({ panels, togglePanel }: { panels: Panels; togglePanel: (key: keyof Panels) => void }) {
  const lite = useLite();
  const lessonId = useStore((s) => s.lessonId);
  const step = useStore((s) => s.projectStep);
  const running = useStore((s) => s.running);
  const warning = useStore((s) => s.live.warnings[0] ?? (s.live.burned.size ? 'Ada komponen yang rusak karena arus berlebih.' : null));
  const codeError = useStore((s) => s.codeError);
  const [mode, setMode] = useState<'nyata' | 'skema'>('nyata');
  const project = projectOf(lessonId)!;
  const Scene = SCENES[project.id];
  const last = project.steps.length - 1;
  // saat program berjalan, rakitan harus lengkap
  const shown = running ? last : step;
  const problem = codeError?.message ?? warning;
  return (
    <section className="workbench" aria-label="Panggung projek">
      <div className="pbench">
        <div className="bar">
          <PanelToggle side="lesson" open={panels.lesson} onClick={() => togglePanel('lesson')} />
          <div className="say">
            <div className="choice" role="group" aria-label="Tampilan">
              <button aria-pressed={mode === 'nyata'} onClick={() => setMode('nyata')}>Rakitan 3D</button>
              <button aria-pressed={mode === 'skema'} onClick={() => setMode('skema')}>Skema breadboard</button>
            </div>
            <p className="help">{mode === 'nyata' ? (running ? 'Program berjalan. Geser pengatur di bawah untuk mengubah keadaan sekitar.' : project.steps[Math.min(step, last)].title) : 'Rangkaian listrik yang sama dalam bentuk skema di breadboard.'}</p>
          </div>
          <PanelToggle side="code" open={panels.code} onClick={() => togglePanel('code')} />
        </div>
        <div className="stage pstage">
          {mode === 'skema' ? <Bench /> : (
            <Canvas key={`${project.id}${lite}`} {...canvasQuality(lite)} camera={{ fov: 38, position: project.view.pos, near: 1, far: 800 }}>
              <Throttle />
              <color attach="background" args={['#cfdbe3']} />
              <Studio intensity={0.6} />
              <hemisphereLight args={['#ffffff', '#b9ad98', 0.25]} />
              <directionalLight position={[40, 70, 30]} intensity={1.35} castShadow shadow-mapSize={lite ? [1024, 1024] : [2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.04} shadow-radius={4}
                shadow-camera-left={-60} shadow-camera-right={60} shadow-camera-top={60} shadow-camera-bottom={-60} />
              <Rig view={project.view} />
              <Table />
              <StepCtx.Provider value={{ step: shown, focus: !running }}>
                {Scene && <Scene />}
              </StepCtx.Provider>
              <OrbitControls makeDefault target={project.view.target} maxPolarAngle={1.5} minDistance={15} maxDistance={180} />
            </Canvas>
          )}
        </div>
        {project.inputs.length > 0 && (
          <div className="inputs" role="group" aria-label="Keadaan sekitar">
            {project.inputs.map((input) => <Slider key={`${input.part}.${input.prop}`} input={input} />)}
          </div>
        )}
        <div className="status">
          {problem ? <p className="alert" role="alert">{problem}</p> : <p className="muted">Seret untuk memutar, gulir atau cubit untuk zoom.</p>}
        </div>
      </div>
    </section>
  );
}
