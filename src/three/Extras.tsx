// Model 3D komponen elektronika tambahan: kapasitor, dioda, motor DC, dan baterai.
import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { Quaternion, Vector3, type Group } from 'three';
import { Label } from './labels';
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
        <mesh castShadow>
          <cylinderGeometry args={[1.05, 1.05, 2.8, 28]} />
          <meshStandardMaterial color="#25436f" roughness={0.45} />
        </mesh>
        <mesh>
          <cylinderGeometry args={[1.07, 1.07, 2.82, 12, 1, true, -0.4, 0.8]} />
          <meshStandardMaterial color="#e8ebee" />
        </mesh>
        <mesh position={[0, 1.41, 0]}>
          <cylinderGeometry args={[0.95, 0.95, 0.05, 28]} />
          <meshStandardMaterial color="#c3c8cc" metalness={0.8} roughness={0.3} />
        </mesh>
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
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.42, 0.42, bl, 20]} />
          <meshStandardMaterial color="#1b1e21" roughness={0.5} />
        </mesh>
        <mesh position={[bl * 0.3, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.44, 0.44, bl * 0.14, 20]} />
          <meshStandardMaterial color="#d8dde1" />
        </mesh>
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
      <mesh position={[mid[0], 2.7, mid[2]]} castShadow>
        <cylinderGeometry args={[1.4, 1.4, 2.6, 28]} />
        <meshStandardMaterial color="#c3c8cc" metalness={0.7} roughness={0.35} />
      </mesh>
      <mesh position={[mid[0], 1.55, mid[2]]}>
        <cylinderGeometry args={[1.45, 1.45, 0.5, 28]} />
        <meshStandardMaterial color="#e9a400" />
      </mesh>
      <group ref={rotor} position={[mid[0], 4.5, mid[2]]}>
        <mesh>
          <cylinderGeometry args={[0.18, 0.18, 1.2, 12]} />
          <meshStandardMaterial color="#8d949a" metalness={0.8} />
        </mesh>
        {[0, 1, 2].map((i) => (
          <group key={i} rotation={[0, (i * Math.PI * 2) / 3, 0]}>
            <mesh position={[0, 0.55, 1.35]} rotation={[0, 0, 0.35]} castShadow>
              <boxGeometry args={[0.9, 0.14, 2.2]} />
              <meshStandardMaterial color="#e0392f" />
            </mesh>
          </group>
        ))}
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
      <mesh position={[x, 2.9, z]} castShadow>
        <boxGeometry args={[4.8, 6, 3]} />
        <meshStandardMaterial color="#2b3137" roughness={0.45} />
      </mesh>
      <mesh position={[x, 4.4, z]}>
        <boxGeometry args={[4.86, 2.2, 3.06]} />
        <meshStandardMaterial color="#e9a400" roughness={0.45} />
      </mesh>
      {[-1.2, 1.2].map((dx) => (
        <mesh key={dx} position={[x + dx, 6.15, z]}>
          <cylinderGeometry args={[dx < 0 ? 0.45 : 0.65, dx < 0 ? 0.45 : 0.65, 0.5, dx < 0 ? 20 : 6]} />
          <meshStandardMaterial color="#c3c8cc" metalness={0.85} roughness={0.3} />
        </mesh>
      ))}
      <Label text="9V" position={[x, 5.92, z + 0.9]} size={1.1} color="#ffffff" />
      <Label text="+" position={[x - 2, 5.92, z - 0.6]} size={1} color="#ff8a80" />
      <Label text="−" position={[x + 2, 5.92, z - 0.6]} size={1} color="#ffffff" />
      <Tube points={lead(terminal(-1.2), a)} radius={0.16} color="#d6342c" />
      <Tube points={lead(terminal(1.2), b)} radius={0.16} color="#1f252b" />
    </>
  );
}
