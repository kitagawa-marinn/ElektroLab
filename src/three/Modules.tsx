// Model 3D modul: servo, LCD, dan sensor. Badannya berdiri di atas deretan kakinya.
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useLayoutEffect, type ReactNode } from 'react';
import { CanvasTexture, DoubleSide, NearestFilter, SRGBColorSpace, type Group, type Material, type Mesh } from 'three';
import type { Screen } from '../arduino/display';
import { MODULE_PINS, type Part, type PartType } from '../sim/types';
import { drawScreen, screenSize, textKey } from '../ui/drawScreen';
import { Label } from './labels';
import { legs, Tube } from './Parts';

type V3 = [number, number, number];
export const moduleTop = (type: PartType) =>
  ({ lcd: 8, oled: 9, ultrasonic: 6, servo: 7, dht: 6, pir: 6, gas: 6, soil: 8, rgb: 5, relay: 6 } as Partial<Record<PartType, number>>)[type] ?? 4;

function Box({ at, size, color, metal = 0 }: { at: V3; size: V3; color: string; metal?: number }) {
  return (
    <mesh position={at} castShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} metalness={metal} roughness={0.5} />
    </mesh>
  );
}

function Cylinder({ at, r, h, color, front = false, metal = 0 }: { at: V3; r: number; h: number; color: string; front?: boolean; metal?: number }) {
  return (
    <mesh position={at} rotation={front ? [Math.PI / 2, 0, 0] : [0, 0, 0]} castShadow>
      <cylinderGeometry args={[r, r, h, 24]} />
      <meshStandardMaterial color={color} metalness={metal} roughness={0.45} />
    </mesh>
  );
}

export function Display({ kind, screen, powered, size }: { kind: 'lcd' | 'oled'; screen?: Screen; powered: boolean; size: [number, number] }) {
  const { canvas, texture } = useMemo(() => {
    const c = Object.assign(document.createElement('canvas'), screenSize(kind));
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    if (kind === 'oled') t.magFilter = NearestFilter;
    return { canvas: c, texture: t };
  }, [kind]);
  useEffect(() => () => texture.dispose(), [texture]);
  const key = textKey(screen);
  useEffect(() => {
    drawScreen(canvas, kind, screen, powered);
    texture.needsUpdate = true;
  }, [key, screen?.pixels, powered, canvas, texture]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <mesh position={[0, 0, 0.36]} raycast={() => null}>
      <planeGeometry args={size} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  );
}

/** layar dimiringkan ke belakang supaya menghadap kamera dan mudah dibaca */
const TILT: V3 = [-0.55, 0, 0];

function ServoHead({ angle }: { angle: number }) {
  const arm = useRef<Group>(null);
  // lengan bergerak dengan kecepatan servo asli (±0,1 detik per 60 derajat)
  useFrame((_, dt) => {
    const g = arm.current;
    if (!g) return;
    const target = ((90 - angle) * Math.PI) / 180;
    const step = Math.min(dt, 0.05) * 10;
    g.rotation.y += Math.max(-step, Math.min(step, target - g.rotation.y));
  });
  return (
    <group ref={arm}>
      <Cylinder at={[0, 0.25, 0]} r={0.65} h={0.5} color="#f4f4f0" />
      <Box at={[0, 0.6, -1.7]} size={[0.8, 0.35, 4]} color="#f4f4f0" />
      <Box at={[0, 0.8, -3.4]} size={[0.8, 0.1, 0.6]} color="#e0392f" />
    </group>
  );
}

interface ModuleProps {
  part: Part; points: V3[]; mid: V3; powered?: boolean; angle?: number; screen?: Screen;
  /** arus tiap warna LED RGB */
  channels?: number[];
  burned?: boolean;
  /** relay sedang menarik */
  engaged?: boolean;
  onToggle?: (on: boolean) => void;
}

/** `faded`: tembus pandang saat memasang komponen, agar lubang dan pin di belakangnya terlihat. */
export function Fadeable({ faded = false, children }: { faded?: boolean; children: ReactNode }) {
  const group = useRef<Group>(null);
  useLayoutEffect(() => {
    group.current?.traverse((object) => {
      const material = (object as Mesh).material as Material | undefined;
      if (!material) return;
      const before = material.userData.before as { transparent: boolean; depthWrite: boolean; opacity: number } | undefined;
      if (faded) {
        material.userData.before ??= { transparent: material.transparent, depthWrite: material.depthWrite, opacity: material.opacity };
        if (!material.transparent) material.needsUpdate = true;
        Object.assign(material, { transparent: true, depthWrite: false, opacity: 0.22 });
      } else if (before) {
        if (material.transparent !== before.transparent) material.needsUpdate = true;
        Object.assign(material, before);
        delete material.userData.before;
      }
    });
  });
  return <group ref={group}>{children}</group>;
}

export function ModuleBody({ faded, ...props }: ModuleProps & { faded?: boolean }) {
  return <Fadeable faded={faded}><ModuleShape {...props} /></Fadeable>;
}

function ModuleShape({ part, points, mid, powered = false, angle = 90, screen, channels, burned, engaged, onToggle }: ModuleProps) {
  const [x, , z] = mid;
  const names = MODULE_PINS[part.type]!;
  const pins = points.map((q, i) => (
    <group key={i}>
      {legs(q, [q[0], 1.4, q[2]])}
      {part.pins.length > 0 && <Label text={names[i]} position={[q[0], 0.06, q[2] + 1.3]} size={0.55} color="#14222e" turn={Math.PI / 2} />}
    </group>
  ));
  const header = <Box at={[x, 1.3, z]} size={[points.length, 0.5, 0.8]} color="#1b1e21" />;
  const back = z - 0.4;

  if (part.type === 'pot') return null;
  if (part.type === 'transistor') {
    return (
      <>
        {pins}
        <mesh position={[x, 2.4, z]} castShadow>
          <cylinderGeometry args={[1.25, 1.25, 2, 24, 1, false, -Math.PI / 2, Math.PI]} />
          <meshStandardMaterial color="#22262a" roughness={0.6} side={DoubleSide} />
        </mesh>
        <Box at={[x, 2.4, z]} size={[2.5, 2, 0.1]} color="#2c3136" />
        <Label text="NPN" position={[x, 3.42, z + 0.5]} size={0.7} color="#ffffff" />
      </>
    );
  }
  if (part.type === 'switch') {
    const on = !!part.props.on;
    return (
      <>
        {pins}
        <Box at={[x, 2, z]} size={[3.4, 1.2, 1.6]} color="#c3c8cc" metal={0.7} />
        <mesh position={[x + (on ? 0.7 : -0.7), 3.1, z]} castShadow
          onClick={(e) => { if (e.delta <= 6 && onToggle) { e.stopPropagation(); onToggle(!on); } }}>
          <boxGeometry args={[0.9, 1.4, 0.9]} />
          <meshStandardMaterial color="#1b1e21" />
        </mesh>
      </>
    );
  }
  if (part.type === 'rgb') {
    const levels = [0, 1, 2].map((k) => (burned ? 0 : Math.min(1, Math.sqrt(Math.max(0, channels?.[k] ?? 0) / 0.012))));
    const glow = Math.max(...levels);
    const mix = glow > 0.02 ? `rgb(${levels.map((v) => Math.round((v / glow) * 255)).join(',')})` : '#dfe5ea';
    return (
      <>
        {pins}
        <Cylinder at={[x, 1.8, z]} r={1.15} h={0.3} color={burned ? '#333333' : '#e8ebee'} />
        {[0, 1].map((i) => (
          <mesh key={i} position={[x, i ? 3.15 : 2.55, z]} castShadow>
            {i ? <sphereGeometry args={[0.95, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2]} /> : <cylinderGeometry args={[0.95, 0.95, 1.2, 28]} />}
            <meshStandardMaterial color={burned ? '#24201f' : mix} emissive={glow > 0.02 ? mix : '#000000'} emissiveIntensity={glow * 1.8}
              transparent opacity={0.6 + glow * 0.4} roughness={0.15} toneMapped={false} />
          </mesh>
        ))}
        {glow > 0.02 && <pointLight position={[x, 4.4, z]} color={mix} intensity={glow * 30} distance={12} />}
      </>
    );
  }
  if (part.type === 'relay') {
    return (
      <>
        {pins}
        {header}
        <Box at={[x, 1.75, z - 2.6]} size={[6.6, 0.4, 4.6]} color="#1f5fae" />
        <Box at={[x - 0.6, 3.4, z - 2.8]} size={[3.8, 2.9, 3.2]} color="#2f7fd0" />
        <Box at={[x + 2.4, 2.5, z - 2.8]} size={[1.3, 1.1, 3.6]} color="#2b8a3e" />
        <mesh position={[x + 2.4, 2.1, z - 0.6]}>
          <boxGeometry args={[0.5, 0.3, 0.3]} />
          <meshStandardMaterial color={engaged ? '#ff5a4d' : '#5a2a26'} emissive="#ff3b30" emissiveIntensity={engaged ? 2.5 : 0} toneMapped={false} />
        </mesh>
        <Label text="RELAY 5V" position={[x - 0.6, 4.87, z - 2.8]} size={0.7} color="#ffffff" />
      </>
    );
  }
  if (part.type === 'servo') {
    const body: V3 = [x, 0, z - 3.6];
    return (
      <>
        {pins}
        {header}
        {['#f08a1c', '#d6342c', '#6b4226'].map((c, i) => (
          <Tube key={c} points={[[points[i][0], 1.5, z], [points[i][0], 3.2, z - 1], [x + (i - 1) * 0.5, 2.4, body[2] + 1.3]]} radius={0.14} color={c} />
        ))}
        <Box at={[x, 1.6, body[2]]} size={[4.6, 3.2, 2.4]} color="#1f5fae" />
        <Box at={[x, 2.6, body[2]]} size={[6, 0.35, 2.4]} color="#1f5fae" />
        <group position={[x - 1, 3.2, body[2]]}>
          <ServoHead angle={angle} />
        </group>
      </>
    );
  }
  if (part.type === 'lcd') {
    return (
      <>
        {pins}
        {header}
        <group position={[x, 1.6, back]} rotation={TILT}>
          <group position={[0, 3, 0]}>
            <Box at={[0, 0, 0]} size={[15, 6, 0.5]} color="#1d6b3c" />
            <Box at={[0, 0, 0.3]} size={[13.6, 4.4, 0.1]} color="#20242a" />
            <Display kind="lcd" screen={screen} powered={powered} size={[12.8, 3.6]} />
          </group>
        </group>
      </>
    );
  }
  if (part.type === 'oled') {
    return (
      <>
        {pins}
        {header}
        <group position={[x, 1.6, back]} rotation={TILT}>
          <group position={[0, 3.6, 0]}>
            <Box at={[0, 0, 0]} size={[11, 7.2, 0.5]} color="#1f4e8c" />
            <Box at={[0, 0, 0.3]} size={[10.6, 5.6, 0.1]} color="#0b0e12" />
            <Display kind="oled" screen={screen} powered={powered} size={[10, 5]} />
          </group>
        </group>
      </>
    );
  }
  const boards: Partial<Record<PartType, { color: string; w: number; h: number }>> = {
    ultrasonic: { color: '#1f5fae', w: 8, h: 3.6 }, dht: { color: '#2b86c5', w: 3.2, h: 3.8 }, pir: { color: '#1d6b3c', w: 5, h: 3.6 },
    gas: { color: '#2463c9', w: 4.4, h: 3.6 }, soil: { color: '#1f2a44', w: 3.2, h: 2 },
  };
  const board = boards[part.type]!;
  const cy = 1.6 + board.h / 2;
  return (
    <>
      {pins}
      {header}
      <Box at={[x, cy, back]} size={[board.w, board.h, 0.4]} color={board.color} />
      {part.type === 'ultrasonic' && [-2.2, 2.2].map((dx) => (
        <group key={dx}>
          <Cylinder at={[x + dx, cy, back + 0.8]} r={1.45} h={1.4} color="#c3c8cc" metal={0.5} front />
          <Cylinder at={[x + dx, cy, back + 1.55]} r={1.05} h={0.1} color="#2a2f34" front />
        </group>
      ))}
      {part.type === 'dht' && [-0.9, -0.3, 0.3, 0.9].map((dy) => <Box key={dy} at={[x, cy + dy, back + 0.3]} size={[2.4, 0.2, 0.2]} color="#14507a" />)}
      {part.type === 'pir' && (
        <mesh position={[x, cy, back + 0.2]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <sphereGeometry args={[1.6, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color={part.props.motion && powered ? '#ffe08a' : '#f2f3ee'} flatShading />
        </mesh>
      )}
      {part.type === 'gas' && (
        <>
          <Cylinder at={[x, cy, back + 0.9]} r={1.35} h={1.4} color="#c3c8cc" metal={0.6} front />
          <Cylinder at={[x, cy, back + 1.65]} r={0.9} h={0.1} color="#7b6a58" front />
        </>
      )}
      {part.type === 'soil' && [-0.8, 0.8].map((dx) => <Box key={dx} at={[x + dx, cy + 2.8, back]} size={[0.7, 4, 0.2]} color="#d8b45a" metal={0.5} />)}
      {powered && <Box at={[x + board.w / 2 - 0.4, cy + board.h / 2 - 0.4, back + 0.3]} size={[0.35, 0.35, 0.2]} color="#38e06a" />}
    </>
  );
}
