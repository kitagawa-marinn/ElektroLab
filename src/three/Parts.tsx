import type { Screen } from '../arduino/display';
import type { ThreeEvent } from '@react-three/fiber';
import { useMemo, type ReactNode } from 'react';
import { CatmullRomCurve3, Quaternion, TubeGeometry, Vector3 } from 'three';
import { pinPosition } from '../sim/board';
import type { BoardId } from '../sim/boards';
import { MODULE_PINS, type LedColor, type Part, type PartProps } from '../sim/types';
import { BatteryBody, CapacitorBody, DiodeBody, MotorBody } from './Extras';
import { Fadeable, ModuleBody, moduleTop } from './Modules';
import { Label } from './labels';

type V3 = [number, number, number];
export const LED_HEX: Record<LedColor, string> = { merah: '#ff3b30', kuning: '#ffc400', hijau: '#22e05a', biru: '#2f8bff' };
const BAND = ['#1b1b1b', '#7a4a21', '#d22f27', '#f08a1c', '#f2d21b', '#2e9b46', '#2463c9', '#7b3fb5', '#8a8f94', '#f5f5f2'];

export function bandColors(ohms: number): string[] {
  const exp = Math.max(0, Math.floor(Math.log10(Math.max(10, ohms))) - 1);
  const two = Math.round(ohms / 10 ** exp);
  const mult = two >= 100 ? exp + 1 : exp;
  const digits = two >= 100 ? Math.round(two / 10) : two;
  return [BAND[Math.floor(digits / 10)], BAND[digits % 10], BAND[mult], '#c9a227'];
}

export function Tube({ points, radius, color, metal = false }: { points: V3[]; radius: number; color: string; metal?: boolean }) {
  const key = points.join(';');
  const geo = useMemo(
    () => new TubeGeometry(new CatmullRomCurve3(points.map((p) => new Vector3(...p)), false, 'catmullrom', 0.25), 40, radius, 8, false),
    [key, radius], // eslint-disable-line react-hooks/exhaustive-deps
  );
  return (
    <mesh geometry={geo} castShadow>
      <meshStandardMaterial color={color} roughness={metal ? 0.35 : 0.45} metalness={metal ? 0.35 : 0} />
    </mesh>
  );
}

export const legs = (from: V3, to: V3, color = '#c5cbd0') => <Tube points={[from, [from[0], (from[1] + to[1]) / 2, from[2]], to]} radius={0.09} color={color} metal />;

function along(a: V3, b: V3) {
  const dir = new Vector3(b[0] - a[0], 0, b[2] - a[2]).normalize();
  return new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), dir);
}

export interface PartViewProps {
  part: Part;
  current?: number; // ampere
  voltage?: number;
  burned?: boolean;
  powered?: boolean;
  angle?: number;
  screen?: Screen;
  selected?: boolean;
  positions?: V3[];
  onPick?: (e: ThreeEvent<MouseEvent>) => void;
  faded?: boolean;
  onPress?: (patch: PartProps) => void;
  board?: BoardId;
  channels?: number[];
  engaged?: boolean;
  /** urutan baterai, menentukan tempatnya di samping papan */
  slot?: number;
}

export function PartView({ part, current = 0, voltage = 0, burned, powered, angle, screen, selected, positions, faded, onPick, onPress, board, channels, engaged, slot = 0 }: PartViewProps) {
  const p = positions ?? part.pins.map((id) => pinPosition(id, board));
  const [a, b] = p;
  const last = p[p.length - 1];
  const mid: V3 = [(a[0] + last[0]) / 2, 0, (a[2] + last[2]) / 2];
  const len = Math.hypot(last[0] - a[0], last[2] - a[2]);
  let body: ReactNode = null;
  let top = 2;

  if (part.type === 'wire') {
    const h = 1.6 + Math.min(len, 30) * 0.13;
    top = h;
    const color = part.props.color ?? '#2b8a3e';
    const lerp = (t: number, y: number): V3 => [a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t];
    body = (
      <>
        <Tube points={[a, lerp(0.02, a[1] + h * 0.6), lerp(0.25, h), lerp(0.75, h), lerp(0.98, b[1] + h * 0.6), b]} radius={0.17} color={color} />
        {[a, b].map((q, i) => (
          <mesh key={i} position={[q[0], q[1] + 0.35, q[2]]}>
            <cylinderGeometry args={[0.24, 0.24, 0.7, 10]} />
            <meshStandardMaterial color="#20252a" />
          </mesh>
        ))}
      </>
    );
  } else if (part.type === 'resistor') {
    top = 2;
    const bl = Math.min(2.8, Math.max(1.6, len * 0.6));
    const q = along(a, b);
    const end = (s: number): V3 => {
      const v = new Vector3(s * bl / 2, 0, 0).applyQuaternion(q);
      return [mid[0] + v.x, 1.1, mid[2] + v.z];
    };
    body = (
      <>
        <Tube points={[a, [a[0], 1.1, a[2]], end(-1)]} radius={0.09} color="#c5cbd0" metal />
        <Tube points={[b, [b[0], 1.1, b[2]], end(1)]} radius={0.09} color="#c5cbd0" metal />
        <group position={[mid[0], 1.1, mid[2]]} quaternion={q}>
          <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.46, 0.46, bl, 20]} />
            <meshStandardMaterial color="#d9b98c" roughness={0.6} />
          </mesh>
          {bandColors(part.props.ohms ?? 220).map((c, i) => (
            <mesh key={i} position={[[-0.32, -0.14, 0.04, 0.3][i] * bl, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.48, 0.48, bl * 0.08, 20]} />
              <meshStandardMaterial color={c} metalness={i === 3 ? 0.7 : 0} roughness={0.4} />
            </mesh>
          ))}
        </group>
      </>
    );
  } else if (part.type === 'led') {
    top = 3.8;
    const color = LED_HEX[part.props.ledColor ?? 'merah'];
    const glow = burned ? 0 : Math.min(1, Math.sqrt(Math.max(0, current) / 0.015));
    const base = 1.9;
    body = (
      <>
        {legs(a, [mid[0] - (b[0] - a[0]) * 0.12, base, mid[2] - (b[2] - a[2]) * 0.12])}
        {legs(b, [mid[0] + (b[0] - a[0]) * 0.12, base, mid[2] + (b[2] - a[2]) * 0.12])}
        <group position={[mid[0], base, mid[2]]}>
          <mesh position={[0, 0.1, 0]}>
            <cylinderGeometry args={[0.95, 0.95, 0.2, 28]} />
            <meshStandardMaterial color={burned ? '#333' : color} />
          </mesh>
          {[0, 1].map((i) => (
            <mesh key={i} position={[0, i ? 1.15 : 0.65, 0]} castShadow>
              {i ? <sphereGeometry args={[0.8, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2]} /> : <cylinderGeometry args={[0.8, 0.8, 1, 28]} />}
              <meshStandardMaterial color={burned ? '#24201f' : color} emissive={color} emissiveIntensity={glow * 2.2}
                transparent opacity={burned ? 0.95 : 0.55 + glow * 0.45} roughness={0.15} toneMapped={false} />
            </mesh>
          ))}
          {glow > 0.02 && (
            <>
              <pointLight position={[0, 1.6, 0]} color={color} intensity={glow * 30} distance={12} />
              <mesh position={[0, 1, 0]} raycast={() => null}>
                <sphereGeometry args={[1.5, 24, 16]} />
                <meshBasicMaterial color={color} transparent opacity={glow * 0.22} depthWrite={false} toneMapped={false} />
              </mesh>
            </>
          )}
        </group>
        {!positions && <Label text="+" position={[a[0], 0.05, a[2] + 0.75]} size={0.9} color="#c22a22" />}
      </>
    );
  } else if (part.type === 'button') {
    top = 3;
    const down = part.props.pressed;
    body = (
      <>
        {legs(a, [mid[0] + Math.sign(a[0] - b[0]) * 0.8, 1, mid[2] + Math.sign(a[2] - b[2]) * 0.8])}
        {legs(b, [mid[0] + Math.sign(b[0] - a[0]) * 0.8, 1, mid[2] + Math.sign(b[2] - a[2]) * 0.8])}
        <mesh position={[mid[0], 1.35, mid[2]]} castShadow>
          <boxGeometry args={[2.3, 1, 2.3]} />
          <meshStandardMaterial color="#24292e" />
        </mesh>
        <mesh position={[mid[0], down ? 1.95 : 2.3, mid[2]]} castShadow
          onPointerDown={(e) => { if (onPress) { e.stopPropagation(); onPress({ pressed: true }); } }}>
          <cylinderGeometry args={[0.75, 0.75, 0.9, 24]} />
          <meshStandardMaterial color={down ? '#a81f18' : '#e0392f'} />
        </mesh>
      </>
    );
  } else if (part.type === 'pot') {
    top = 4.2;
    const angle = (0.5 - (part.props.pos ?? 0.5)) * 4.7;
    const c = p[1];
    body = (
      <>
        {p.map((q, i) => <group key={i}>{legs(q, [q[0], 1.2, q[2]])}</group>)}
        <mesh position={[c[0], 1.6, c[2]]} castShadow>
          <boxGeometry args={[3.2, 1, 3]} />
          <meshStandardMaterial color="#1f5fae" />
        </mesh>
        <group position={[c[0], 2.8, c[2]]} rotation={[0, angle, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[1.15, 1.25, 1.4, 24]} />
            <meshStandardMaterial color="#e8ebee" roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.72, -0.55]}>
            <boxGeometry args={[0.24, 0.1, 1]} />
            <meshStandardMaterial color="#e0392f" />
          </mesh>
        </group>
      </>
    );
  } else if (part.type === 'buzzer') {
    top = 4;
    const on = voltage > 1.5;
    body = (
      <>
        {legs(a, [mid[0] + (a[0] - mid[0]) * 0.35, 1, mid[2] + (a[2] - mid[2]) * 0.35])}
        {legs(b, [mid[0] + (b[0] - mid[0]) * 0.35, 1, mid[2] + (b[2] - mid[2]) * 0.35])}
        <mesh position={[mid[0], 2, mid[2]]} castShadow>
          <cylinderGeometry args={[1.6, 1.6, 2, 32]} />
          <meshStandardMaterial color="#1a1d20" roughness={0.5} />
        </mesh>
        <mesh position={[mid[0], 3.02, mid[2]]}>
          <cylinderGeometry args={[0.35, 0.35, 0.05, 20]} />
          <meshStandardMaterial color="#000" />
        </mesh>
        {on && [2.1, 2.7].map((r) => (
          <mesh key={r} position={[mid[0], 3.2, mid[2]]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
            <ringGeometry args={[r, r + 0.14, 40]} />
            <meshBasicMaterial color="#ffc43d" toneMapped={false} />
          </mesh>
        ))}
        {!positions && <Label text="+" position={[a[0], 0.05, a[2] + 0.75]} size={0.9} color="#c22a22" />}
      </>
    );
  } else if (part.type === 'ldr') {
    top = 3.2;
    const zig: V3[] = Array.from({ length: 9 }, (_, i) => [mid[0] - 0.64 + i * 0.16, 2.36, mid[2] + (i % 2 ? 0.45 : -0.45)]);
    body = (
      <>
        {legs(a, [mid[0] - (b[0] - a[0]) * 0.08, 2, mid[2] - (b[2] - a[2]) * 0.08])}
        {legs(b, [mid[0] + (b[0] - a[0]) * 0.08, 2, mid[2] + (b[2] - a[2]) * 0.08])}
        <mesh position={[mid[0], 2.1, mid[2]]} castShadow>
          <cylinderGeometry args={[1, 1, 0.4, 28]} />
          <meshStandardMaterial color="#e9c46a" />
        </mesh>
        <Tube points={zig} radius={0.07} color="#9a3b1b" />
      </>
    );
  } else if (part.type === 'capacitor') {
    top = 4.4;
    body = <Fadeable faded={faded}><CapacitorBody a={a} b={b} mid={mid} plus={!positions} /></Fadeable>;
  } else if (part.type === 'diode') {
    body = <DiodeBody a={a} b={b} mid={mid} />;
  } else if (part.type === 'motor') {
    top = 5.6;
    body = <Fadeable faded={faded}><MotorBody a={a} b={b} mid={mid} voltage={voltage} /></Fadeable>;
  } else if (part.type === 'battery') {
    top = 6.4;
    const at: V3 = positions ? [mid[0], 0, mid[2] - 3] : [17, 0, -20 + slot * 6];
    body = <Fadeable faded={faded}><BatteryBody a={a} b={b} at={at} /></Fadeable>;
    // penanda pilihan diletakkan di atas baterai, bukan di tengah kabelnya
    mid[0] = at[0];
    mid[2] = at[2];
  } else if (MODULE_PINS[part.type]) {
    top = moduleTop(part.type);
    body = <ModuleBody part={part} points={p} mid={mid} powered={powered} angle={angle} screen={screen} faded={faded}
      channels={channels} burned={burned} engaged={engaged} onToggle={onPress && ((on) => onPress({ on }))} />;
  }

  return (
    <group onClick={onPick && ((e) => { if (e.delta <= 6) onPick(e); })}>
      {body}
      {selected && (
        <mesh position={[mid[0], top + 1, mid[2]]} rotation={[Math.PI, 0, 0]} raycast={() => null}>
          <coneGeometry args={[0.55, 1, 4]} />
          <meshBasicMaterial color="#f08c00" toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}
