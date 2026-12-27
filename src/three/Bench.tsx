import { OrbitControls } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { memo, useEffect, useRef, type ComponentRef } from 'react';
import { BOARDS, type BoardId } from '../sim/boards';
import type { Part } from '../sim/types';
import { useBoard, useParts, useStore } from '../store';
import { ArduinoModel, Breadboard, Highlights } from './Boards';
import { Floor, Studio } from './materials';
import { PartView } from './Parts';
import { Throttle, canvasQuality, useLite } from './quality';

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

/** satu komponen: digambar ulang hanya bila keadaannya sendiri berubah */
const PartSlot = memo(function PartSlot({ part, board, slot }: { part: Part; board: BoardId; slot: number }) {
  const r = useStore((s) => s.live.readings.get(part.id));
  const burned = useStore((s) => s.live.burned.has(part.id));
  const powered = useStore((s) => s.live.powered.has(part.id));
  const engaged = useStore((s) => s.live.engaged.has(part.id));
  const angle = useStore((s) => s.live.angles.get(part.id));
  const screen = useStore((s) => s.live.screens.get(part.id));
  const selected = useStore((s) => s.selected === part.id);
  const tool = useStore((s) => s.tool);
  const picking = tool === 'select' || tool === 'delete';
  return (
    <PartView
      part={part} board={board} channels={r?.channels} engaged={engaged} slot={slot}
      current={r?.i} voltage={r?.v} burned={burned} selected={selected}
      powered={powered} angle={angle} screen={screen} faded={!picking}
      // saat memasang komponen, klik diteruskan ke lubang di bawahnya
      onPick={picking ? (e) => { e.stopPropagation(); useStore.getState().clickPart(part.id); } : undefined}
      onPress={tool === 'select' ? (patch) => { useStore.getState().select(part.id); useStore.getState().patchPart(part.id, patch); } : undefined}
    />
  );
});

function Circuit() {
  const parts = useParts();
  const board = useBoard();
  const batteries = parts.filter((p) => p.type === 'battery').map((p) => p.id);
  return (
    <>
      {parts.map((part) => <PartSlot key={part.id} part={part} board={board} slot={batteries.indexOf(part.id)} />)}
    </>
  );
}

export function Bench() {
  const led13 = useStore((s) => s.live.led13);
  const running = useStore((s) => s.running);
  const board = useBoard();
  const lite = useLite();
  useEffect(() => {
    const up = () => useStore.getState().releaseButtons();
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => { window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
  }, []);
  return (
    <Canvas key={String(lite)} {...canvasQuality(lite)} camera={{ fov: 35, position: [0, 60, 35], near: 1, far: 600 }}>
      <Throttle fps={running ? 30 : 12} />
      <color attach="background" args={['#1f3a52']} />
      <Studio intensity={0.9} />
      <hemisphereLight args={['#dfeeff', '#2a3f52', 0.35]} />
      <directionalLight position={[14, 40, 10]} intensity={1.7} castShadow shadow-mapSize={lite ? [1024, 1024] : [2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.03} shadow-radius={4}
        shadow-camera-left={-35} shadow-camera-right={35} shadow-camera-top={45} shadow-camera-bottom={-30} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.65, 0]} receiveShadow>
        <planeGeometry args={[600, 600]} />
        <Floor color="#25323d" rough={0.78} bump={0.25} />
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
