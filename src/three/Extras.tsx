// Model 3D komponen elektronika tambahan: kapasitor, dioda, motor DC, dan baterai.
import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { Quaternion, Vector3, type Group } from 'three';
import { Label } from './labels';
import { Blk, Cy } from './shapes';
import { legs, Tube } from './Parts';

type V3 = [number, number, number];
interface TwoLegs { a: V3; b: V3; mid: V3 }

const toward = (from: V3, to: V3, t: number, y: number): V3 => [from[0] + (to[0] - from[0]) * t, y, from[2] + (to[2] - from[2]) * t];

export function CapacitorBody({ a, b, mid, plus }: TwoLegs & { plus: boolean }) {
  // setrip putih berada di sisi kaki negatif
  const angle = Math.atan2(b[0] - a[0], b[2] - a[2]);
  return (
    <>
      {legs(a, toward(mid, a, 0.15, 1.4))}
      {legs(b, toward(mid, b, 0.15, 1.4))}
      <group position={[mid[0], 2.8, mid[2]]} rotation={[0, angle, 0]}>
        <Cy at={[0, 0, 0]} r={1.05} h={2.8} seg={48} color="#1f3a68" rough={0.35} />
        <Cy at={[0, -1.43, 0]} r={1.08} h={0.12} seg={48} color="#14161a" rough={0.6} shadow={false} />
        <mesh>
          <cylinderGeometry args={[1.07, 1.07, 2.6, 16, 1, true, -0.45, 0.9]} />
          <meshPhysicalMaterial color="#d9dde1" roughness={0.4} clearcoat={0.4} />
        </mesh>
        <Cy at={[0, 1.41, 0]} r={1.0} h={0.07} seg={48} color="#c3c8cc" metal={0.85} rough={0.35} shadow={false} />
        <Blk at={[0, 1.46, 0]} size={[1.3, 0.02, 0.06]} r={0.005} color="#6d7378" metal={0.6} shadow={false} />
        <Blk at={[0, 1.46, 0]} size={[0.06, 0.02, 1.3]} r={0.005} color="#6d7378" metal={0.6} shadow={false} />
      </group>
      {plus && <Label text="+" position={[a[0], 0.05, a[2] + 0.75]} size={0.9} color="#c22a22" />}
    </>
  );
}

export function DiodeBody({ a, b, mid }: TwoLegs) {
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const bl = Math.min(2.2, Math.max(1.4, len * 0.55));
  const dir = new Vector3(b[0] - a[0], 0, b[2] - a[2]).normalize();
  const q = new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), dir);
  const end = (s: number): V3 => [mid[0] + dir.x * s * bl / 2, 1.1, mid[2] + dir.z * s * bl / 2];
  return (
    <>
      <Tube points={[a, [a[0], 1.1, a[2]], end(-1)]} radius={0.09} color="#c5cbd0" metal />
      <Tube points={[b, [b[0], 1.1, b[2]], end(1)]} radius={0.09} color="#c5cbd0" metal />
      <group position={[mid[0], 1.1, mid[2]]} quaternion={q}>
        <Cy at={[0, 0, 0]} r={0.42} h={bl} axis="x" seg={32} color="#17191c" rough={0.4} />
        <Cy at={[bl * 0.3, 0, 0]} r={0.435} h={bl * 0.14} axis="x" seg={32} color="#d4d8dc" metal={0.7} rough={0.3} shadow={false} />
        <Cy at={[-bl * 0.5 + 0.02, 0, 0]} r={0.36} h={0.1} axis="x" seg={24} color="#0d0f11" shadow={false} />
        <Cy at={[bl * 0.5 - 0.02, 0, 0]} r={0.36} h={0.1} axis="x" seg={24} color="#0d0f11" shadow={false} />
      </group>
    </>
  );
}

/** kumparan tembaga pada inti ferit */
export function InductorBody({ a, b, mid }: TwoLegs) {
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const bl = Math.min(2.6, Math.max(1.6, len * 0.6));
  const dir = new Vector3(b[0] - a[0], 0, b[2] - a[2]).normalize();
  const q = new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), dir);
  const end = (s: number): V3 => [mid[0] + dir.x * s * bl / 2, 1.3, mid[2] + dir.z * s * bl / 2];
  return (
    <>
      <Tube points={[a, [a[0], 1.3, a[2]], end(-1)]} radius={0.09} color="#c5cbd0" metal />
      <Tube points={[b, [b[0], 1.3, b[2]], end(1)]} radius={0.09} color="#c5cbd0" metal />
      <group position={[mid[0], 1.3, mid[2]]} quaternion={q}>
        <Cy at={[0, 0, 0]} r={0.45} h={bl} axis="x" seg={32} color="#3a3f45" rough={0.8} />
        {Array.from({ length: 9 }, (_, i) => (
          <mesh key={i} position={[(i / 8 - 0.5) * bl * 0.78, 0, 0]} rotation={[0, Math.PI / 2, 0]} castShadow>
            <torusGeometry args={[0.55, 0.11, 10, 28]} />
            <meshStandardMaterial color="#c4742f" metalness={0.85} roughness={0.3} />
          </mesh>
        ))}
      </group>
    </>
  );
}

export function MotorBody({ a, b, mid, voltage }: TwoLegs & { voltage: number }) {
  const rotor = useRef<Group>(null);
  useFrame((_, dt) => {
    // di bawah 1,5 V motor tidak cukup kuat untuk berputar
    if (rotor.current && Math.abs(voltage) > 1.5) rotor.current.rotation.y += Math.min(dt, 0.05) * voltage * 2.4;
  });
  return (
    <>
      <Tube points={[a, [a[0], 2.2, a[2]], [mid[0] - 0.8, 1.6, mid[2]]]} radius={0.12} color="#d6342c" />
      <Tube points={[b, [b[0], 2.2, b[2]], [mid[0] + 0.8, 1.6, mid[2]]]} radius={0.12} color="#1f252b" />
      <Cy at={[mid[0], 2.7, mid[2]]} r={1.4} h={2.6} seg={48} color="#c3c8cc" metal={0.92} rough={0.3} />
      <Cy at={[mid[0], 1.58, mid[2]]} r={1.46} h={0.5} seg={48} color="#16181b" rough={0.5} />
      <Cy at={[mid[0], 4.02, mid[2]]} r={1.0} h={0.45} seg={32} color="#a7adb3" metal={0.9} rough={0.35} />
      {[-0.55, 0.55].map((dx) => <Blk key={dx} at={[mid[0] + dx, 1.45, mid[2] - 1.25]} size={[0.35, 0.8, 0.1]} r={0.02} color="#d4b24a" metal={1} rough={0.3} shadow={false} />)}
      <group ref={rotor} position={[mid[0], 4.5, mid[2]]}>
        <mesh>
          <cylinderGeometry args={[0.18, 0.18, 1.2, 12]} />
          <meshStandardMaterial color="#9aa1a8" metalness={0.95} roughness={0.2} />
        </mesh>
        {[0, 1, 2].map((i) => (
          <group key={i} rotation={[0, (i * Math.PI * 2) / 3, 0]}>
            <mesh position={[0, 0.55, 1.35]} rotation={[0, 0, 0.35]} castShadow>
              <boxGeometry args={[0.9, 0.14, 2.2]} />
              <meshPhysicalMaterial color="#e0392f" roughness={0.4} clearcoat={0.5} />
            </mesh>
          </group>
        ))}
      </group>
    </>
  );
}

/** Motor TT dengan gearbox kuning dan roda. */
export function GearMotorBody({ a, b, mid, voltage }: TwoLegs & { voltage: number }) {
  const wheel = useRef<Group>(null);
  useFrame((_, dt) => {
    // gearbox memperlambat putaran, dan di bawah 1,5 V motornya tidak kuat berputar
    if (wheel.current && Math.abs(voltage) > 1.5) wheel.current.rotation.z -= Math.min(dt, 0.05) * voltage * 1.1;
  });
  const [x, , z] = [mid[0], 0, mid[2] - 1.6];
  return (
    <>
      <Tube points={[a, [a[0], 2, a[2]], [x + 2.6, 3.4, z - 0.4]]} radius={0.12} color="#d6342c" />
      <Tube points={[b, [b[0], 2, b[2]], [x + 2.6, 2.4, z - 0.4]]} radius={0.12} color="#1f252b" />
      <Blk at={[x - 0.9, 2.9, z]} size={[4.6, 2.5, 2]} r={0.35} color="#f2c200" rough={0.4} />
      <Cy at={[x + 2.4, 2.9, z]} r={1.05} h={2} axis="x" seg={32} color="#c3c8cc" metal={0.9} rough={0.32} />
      <Cy at={[x + 3.5, 2.9, z]} r={0.95} h={0.25} axis="x" seg={32} color="#2a2f34" rough={0.5} />
      <Cy at={[x - 2, 2.9, z + 1.3]} r={0.32} h={0.8} axis="z" seg={16} color="#f4f4f0" rough={0.4} />
      <group ref={wheel} position={[x - 2, 2.9, z + 2.1]}>
        <mesh castShadow>
          <torusGeometry args={[2.1, 0.55, 14, 40]} />
          <meshStandardMaterial color="#1b1e21" roughness={0.85} />
        </mesh>
        <Cy at={[0, 0, 0]} r={1.65} h={0.7} axis="z" seg={36} color="#f2c200" rough={0.4} />
        {[0, 1, 2].map((i) => (
          <mesh key={i} position={[0, 0, 0.37]} rotation={[0, 0, (i * Math.PI) / 3]}>
            <boxGeometry args={[2.9, 0.3, 0.08]} />
            <meshStandardMaterial color="#a98700" roughness={0.5} />
          </mesh>
        ))}
        <Cy at={[0, 0, 0.45]} r={0.4} h={0.2} axis="z" seg={16} color="#f4f4f0" rough={0.4} />
      </group>
    </>
  );
}

/** Baterai 9V diletakkan di samping papan supaya tidak menutupi lubang. */
export function BatteryBody({ a, b, at }: { a: V3; b: V3; at: V3 }) {
  const [x, , z] = at;
  const terminal = (dx: number): V3 => [x + dx, 6.3, z];
  const lead = (from: V3, to: V3): V3[] => [from, [from[0], 8.4, from[2]], [(from[0] + to[0]) / 2, 9, (from[2] + to[2]) / 2], [to[0], 4.5, to[2]], to];
  return (
    <>
      <Blk at={[x, 2.9, z]} size={[4.8, 6, 3]} r={0.22} color="#2b3137" rough={0.4} />
      <Blk at={[x, 4.0, z]} size={[4.86, 3.4, 3.06]} r={0.2} color="#e9a400" rough={0.35} />
      <Blk at={[x, 5.78, z]} size={[4.6, 0.5, 2.8]} r={0.1} color="#c3c8cc" metal={0.9} rough={0.3} />
      <Cy at={[x - 1.2, 6.15, z]} r={0.45} h={0.5} seg={24} color="#c3c8cc" metal={0.9} rough={0.3} />
      <Cy at={[x + 1.2, 6.15, z]} r={0.68} h={0.5} seg={6} color="#c3c8cc" metal={0.9} rough={0.3} />
      <Label text="9V" position={[x, 5.92, z + 0.9]} size={1.1} color="#ffffff" />
      <Label text="+" position={[x - 2, 5.92, z - 0.6]} size={1} color="#ff8a80" />
      <Label text="−" position={[x + 2, 5.92, z - 0.6]} size={1} color="#ffffff" />
      <Tube points={lead(terminal(-1.2), a)} radius={0.16} color="#d6342c" />
      <Tube points={lead(terminal(1.2), b)} radius={0.16} color="#1f252b" />
    </>
  );
}
