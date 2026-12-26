import { OrbitControls } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { useEffect, useRef, type ComponentRef } from 'react';
import { BOARDS, type BoardId } from '../sim/boards';
import { useBoard, useParts, useStore } from '../store';
import { ArduinoModel, Breadboard, Highlights } from './Boards';
import { Studio, grainTex } from './materials';
import { PartView } from './Parts';

const TILT = (36 * Math.PI) / 180;
const TARGET_X = -0.3;

/** posisi kamera terdekat yang masih memuat breadboard dan Arduino, untuk bentuk layar ini */
function fitView(board: BoardId, aspect: number) {
  const fov = Math.tan((35 * Math.PI) / 360);
  const { x, z, w, d } = BOARDS[board].body;
  const corners: [number, number, number][] = [];
  for (const px of [-16.2, 16.2]) for (const pz of [-10.1, 10.1]) corners.push([px, 0, pz]);
  // Arduino, termasuk colokan USB di kiri, komponen dan lengkung kabel di atasnya
  for (const px of [x - w / 2 - 1.2, x + w / 2]) for (const pz of [z - d / 2, z + d / 2]) corners.push([px, 3, pz]);
  const distance = (tz: number) => Math.max(...corners.map(([px, py, pz]) => {
    const up = py * Math.sin(TILT) - (pz - tz) * Math.cos(TILT);
    const depth = py * Math.cos(TILT) + (pz - tz) * Math.sin(TILT);
    return Math.max(Math.abs(px - TARGET_X) / (fov * aspect), Math.abs(up) / fov) + depth;
  }));
  // cari titik tengah yang membuat jaraknya paling kecil (fungsinya cekung)
  let low = -25;
  let high = 5;
  for (let i = 0; i < 40; i++) {
    const third = (high - low) / 3;
    if (distance(low + third) < distance(high - third)) high -= third;
    else low += third;
  }
  return { targetZ: low, dist: distance(low) * 1.04 };
}

function CameraRig() {
  const { camera, size } = useThree();
  const reset = useStore((s) => s.viewReset);
  const board = useBoard();
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const aspect = size.width / Math.max(1, size.height);
  const touched = useRef(false);
  const fitted = useRef('');
  useEffect(() => {
    // pandangan yang sudah diputar pengguna dipertahankan, kecuali diminta atau lebar layar / board berubah
    const key = `${reset} ${size.width} ${board}`;
    if (touched.current && fitted.current === key) return;
    fitted.current = key;
    touched.current = false;
    const { targetZ, dist } = fitView(board, aspect);
    camera.position.set(TARGET_X, dist * Math.cos(TILT), targetZ + dist * Math.sin(TILT));
    controls.current?.target.set(TARGET_X, 0, targetZ);
    controls.current?.update();
  }, [camera, aspect, reset, size.width, board]);
  return <OrbitControls ref={controls} onStart={() => { touched.current = true; }} makeDefault maxPolarAngle={1.35} minDistance={12} maxDistance={220} screenSpacePanning={false} />;
}

function Circuit() {
  const parts = useParts();
  const readings = useStore((s) => s.live.readings);
  const burned = useStore((s) => s.live.burned);
  const selected = useStore((s) => s.selected);
  const powered = useStore((s) => s.live.powered);
  const angles = useStore((s) => s.live.angles);
  const screens = useStore((s) => s.live.screens);
  const tool = useStore((s) => s.tool);
  const engaged = useStore((s) => s.live.engaged);
  const board = useBoard();
  const batteries = parts.filter((p) => p.type === 'battery').map((p) => p.id);
  const picking = tool === 'select' || tool === 'delete';
  return (
    <>
      {parts.map((part) => {
        const r = readings.get(part.id);
        return (
          <PartView
            key={part.id} part={part} board={board} channels={r?.channels} engaged={engaged.has(part.id)} slot={batteries.indexOf(part.id)}
            current={r?.i} voltage={r?.v} burned={burned.has(part.id)} selected={selected === part.id}
            powered={powered.has(part.id)} angle={angles.get(part.id)} screen={screens.get(part.id)} faded={!picking}
            // saat memasang komponen, klik diteruskan ke lubang di bawahnya
            onPick={picking ? (e) => { e.stopPropagation(); useStore.getState().clickPart(part.id); } : undefined}
            onPress={tool === 'select' ? (patch) => { useStore.getState().select(part.id); useStore.getState().patchPart(part.id, patch); } : undefined}
          />
        );
      })}
    </>
  );
}

export function Bench() {
  const led13 = useStore((s) => s.live.led13);
  const running = useStore((s) => s.running);
  const board = useBoard();
  useEffect(() => {
    const up = () => useStore.getState().releaseButtons();
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => { window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
  }, []);
  return (
    <Canvas shadows dpr={[1, 2]} camera={{ fov: 35, position: [0, 60, 35], near: 1, far: 600 }}>
      <color attach="background" args={['#1f3a52']} />
      <Studio intensity={0.9} />
      <hemisphereLight args={['#dfeeff', '#2a3f52', 0.35]} />
      <directionalLight position={[14, 40, 10]} intensity={1.7} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.03} shadow-radius={4}
        shadow-camera-left={-35} shadow-camera-right={35} shadow-camera-top={45} shadow-camera-bottom={-30} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.65, 0]} receiveShadow>
        <planeGeometry args={[600, 600]} />
        <meshPhysicalMaterial color="#25323d" roughness={0.78} bumpMap={grainTex()} bumpScale={0.25} clearcoat={0.15} />
      </mesh>
      <gridHelper args={[240, 48, '#3d5568', '#2f4556']} position={[0, -1.6, 0]} />
      <Breadboard />
      <ArduinoModel key={board} board={board} led13={led13} powered={running} />
      <Circuit />
      <Highlights />
      <CameraRig />
    </Canvas>
  );
}
