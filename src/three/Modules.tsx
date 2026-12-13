// Model 3D modul: servo, LCD, dan sensor. Badannya berdiri di atas deretan kakinya.
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useLayoutEffect } from 'react';
import { CanvasTexture, SRGBColorSpace, type Group, type Material, type Mesh } from 'three';
import { MODULE_PINS, type Part, type PartType } from '../sim/types';
import { Label } from './labels';
import { legs, Tube } from './Parts';

type V3 = [number, number, number];
export const moduleTop = (type: PartType) => ({ lcd: 9, ultrasonic: 6, servo: 7, dht: 6, pir: 6, gas: 6, soil: 8 } as Partial<Record<PartType, number>>)[type] ?? 4;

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

function LcdScreen({ lines, backlight, powered }: { lines: string[]; backlight: boolean; powered: boolean }) {
  const { canvas, texture } = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 144;
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    return { canvas: c, texture: t };
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  const key = `${lines.join('\n')}|${backlight}|${powered}`;
  useEffect(() => {
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = backlight ? '#2451d6' : powered ? '#1b2c63' : '#17203a';
    ctx.fillRect(0, 0, 512, 144);
    ctx.font = '52px "JetBrains Mono", monospace';
    ctx.fillStyle = backlight ? '#eef4ff' : '#5b6fa8';
    ctx.textBaseline = 'middle';
    lines.forEach((line, row) => [...line].forEach((ch, col) => ctx.fillText(ch, 8 + col * 31, 40 + row * 66)));
    texture.needsUpdate = true;
  }, [key, canvas, texture]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <mesh position={[0, 0, 0.36]} raycast={() => null}>
      <planeGeometry args={[12.8, 3.6]} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  );
}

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
  part: Part; points: V3[]; mid: V3; powered?: boolean; angle?: number; screen?: { lines: string[]; backlight: boolean };
}

/** `faded`: tembus pandang saat memasang komponen, agar lubang dan pin di belakangnya terlihat. */
export function ModuleBody({ faded = false, ...props }: ModuleProps & { faded?: boolean }) {
  const group = useRef<Group>(null);
  useLayoutEffect(() => {
    group.current?.traverse((object) => {
      const material = (object as Mesh).material as Material | undefined;
      if (!material) return;
      const original = (material.userData.original ??= { transparent: material.transparent, depthWrite: material.depthWrite });
      const transparent = faded || original.transparent;
      if (material.transparent !== transparent) material.needsUpdate = true;
      material.transparent = transparent;
      material.depthWrite = faded ? false : original.depthWrite;
      material.opacity = faded ? 0.22 : 1;
    });
  });
  return <group ref={group}><ModuleShape {...props} /></group>;
}

function ModuleShape({ part, points, mid, powered = false, angle = 90, screen }: ModuleProps) {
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
        <group position={[x, 4.6, back]}>
          <Box at={[0, 0, 0]} size={[15, 6, 0.5]} color="#1d6b3c" />
          <Box at={[0, 0, 0.3]} size={[13.6, 4.4, 0.1]} color="#20242a" />
          <LcdScreen lines={screen?.lines ?? ['', '']} backlight={!!screen?.backlight} powered={powered} />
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
