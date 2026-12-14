import { OrbitControls } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { useEffect, useRef, type ComponentRef } from 'react';
import { useBoard, useParts, useStore } from '../store';
import { ArduinoModel, Breadboard, Highlights } from './Boards';
import { PartView } from './Parts';

function CameraRig() {
  const { camera, size } = useThree();
  const reset = useStore((s) => s.viewReset);
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const aspect = size.width / Math.max(1, size.height);
  const touched = useRef(false);
  const fitted = useRef({ reset: -1, width: 0 });
  useEffect(() => {
    // pandangan yang sudah diputar pengguna dipertahankan, kecuali diminta atau lebar layar berubah
    if (touched.current && fitted.current.reset === reset && fitted.current.width === size.width) return;
    fitted.current = { reset, width: size.width };
    touched.current = false;
    // jarak disesuaikan agar Arduino + breadboard muat di layar
    const fov = Math.tan((35 * Math.PI) / 360);
    const dist = Math.max(20.5 / fov, 19.5 / (fov * aspect));
    const tilt = (36 * Math.PI) / 180;
    camera.position.set(-0.3, dist * Math.cos(tilt), -9 + dist * Math.sin(tilt));
    controls.current?.target.set(-0.3, 0, -9);
    controls.current?.update();
  }, [camera, aspect, reset, size.width]);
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
      <color attach="background" args={['#285a86']} />
      <hemisphereLight args={['#ffffff', '#33516b', 1.15]} />
      <directionalLight position={[14, 40, 10]} intensity={1.5} castShadow shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-35} shadow-camera-right={35} shadow-camera-top={45} shadow-camera-bottom={-30} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.65, 0]} receiveShadow>
        <planeGeometry args={[600, 600]} />
        <meshStandardMaterial color="#2f6595" roughness={0.95} />
      </mesh>
      <gridHelper args={[240, 48, '#4d81ad', '#3b709e']} position={[0, -1.6, 0]} />
      <Breadboard />
      <ArduinoModel key={board} board={board} led13={led13} powered={running} />
      <Circuit />
      <Highlights />
      <CameraRig />
    </Canvas>
  );
}
