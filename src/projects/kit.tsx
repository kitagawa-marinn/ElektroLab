// Perkakas adegan 3D projek. Satuan: 1 = 1 cm. Sumbu y ke atas, +z menghadap kamera.
import { useFrame } from '@react-three/fiber';
import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { Box3, BoxGeometry, EdgesGeometry, MathUtils, Vector3, type Group, type LineSegments } from 'three';
import { BOARDS, type BoardId } from '../sim/boards.js';
import type { PartProps } from '../sim/types.js';
import { useStore } from '../store.js';
import { ArduinoModel } from '../three/Boards.js';
import { boxGeo } from '../three/geometry.js';
import { Floor, Metal, Plastic, Wood } from '../three/materials.js';
import { useLite } from '../three/quality.js';
import { Blk, PcbBlk } from '../three/shapes.js';
import { Display, } from '../three/Modules.js';
import { Tube } from '../three/Parts.js';

export type V3 = [number, number, number];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/* ---------- langkah perakitan ---------- */
export const StepCtx = createContext({ step: 99, focus: false });

const easeOutBack = (t: number) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2;

/** Bagian yang baru muncul di langkah `s`. Muncul dengan gerakan membesar, dan dibingkai kuning saat langkah itu sedang dibaca. */
export function At({ s, at = [0, 0, 0], children }: { s: number; at?: V3; children: ReactNode }) {
  const { step, focus } = useContext(StepCtx);
  if (step < s) return null;
  return <Appear at={at} focus={focus && step === s}>{children}</Appear>;
}

function Appear({ at, focus, children }: { at: V3; focus: boolean; children: ReactNode }) {
  const root = useRef<Group>(null);
  const inner = useRef<Group>(null);
  const frame = useRef<LineSegments>(null);
  const age = useRef(0);
  const [box, setBox] = useState<{ c: V3; size: V3 } | null>(null);
  useFrame((state, dt) => {
    age.current = Math.min(1, age.current + dt * 2.8);
    root.current?.scale.setScalar(Math.max(0.001, easeOutBack(age.current)));
    if (focus && !box && age.current >= 1 && inner.current && root.current) {
      const b = new Box3().setFromObject(inner.current);
      if (!b.isEmpty()) {
        const size = b.getSize(new Vector3());
        const c = root.current.worldToLocal(b.getCenter(new Vector3()));
        setBox({ c: [c.x, c.y, c.z], size: [size.x + 0.8, size.y + 0.8, size.z + 0.8] });
      }
    }
    if (frame.current) frame.current.scale.setScalar(1 + Math.sin(state.clock.elapsedTime * 5) * 0.025);
  });
  return (
    <group ref={root} position={at}>
      <group ref={inner}>{children}</group>
      {focus && box && (
        <lineSegments ref={frame} position={box.c} raycast={() => null}>
          <edgesGeometry args={[new EdgesGeometry(new BoxGeometry(...box.size))]} />
          <lineBasicMaterial color="#ffb400" />
        </lineSegments>
      )}
    </group>
  );
}

/* ---------- bentuk dasar ---------- */
interface Look { color: string; rough?: number; metal?: number; opacity?: number; emissive?: string; glow?: number }
/** logam bila `metal` > 0,4, selain itu plastik berlapis bening */
function Mat(look: Look) {
  const lite = useLite();
  const glass = (look.opacity ?? 1) < 1 && (look.metal ?? 0) <= 0.4;
  return glass && lite
    ? <meshStandardMaterial color={look.color} transparent opacity={look.opacity} depthWrite={false} roughness={look.rough ?? 0.1}
        emissive={look.emissive ?? '#000000'} emissiveIntensity={look.glow ?? 0} toneMapped={!look.emissive} />
    : glass ? <meshPhysicalMaterial color={look.color} transparent opacity={look.opacity} depthWrite={false} roughness={look.rough ?? 0.08} clearcoat={1} clearcoatRoughness={0.05}
      envMapIntensity={1.6} emissive={look.emissive ?? '#000000'} emissiveIntensity={look.glow ?? 0} toneMapped={!look.emissive} />
  : (look.metal ?? 0) > 0.4
    ? <Metal color={look.color} rough={look.rough ?? 0.3} metal={look.metal} opacity={look.opacity} emissive={look.emissive} glow={look.glow} />
    : <Plastic color={look.color} rough={look.rough ?? 0.5} opacity={look.opacity} emissive={look.emissive} glow={look.glow} />;
}
interface Place { at?: V3; rot?: V3 }

export function Box({ size, at = [0, 0, 0], rot = [0, 0, 0], ...look }: { size: V3 } & Place & Look) {
  const radius = Math.min(0.14, Math.min(...size) / 2.6);
  return <mesh geometry={boxGeo(...size, radius)} position={at} rotation={rot} castShadow receiveShadow><Mat {...look} /></mesh>;
}
export function Cyl({ r, h, rTop, at = [0, 0, 0], rot = [0, 0, 0], seg = 28, ...look }: { r: number; h: number; rTop?: number; seg?: number } & Place & Look) {
  const sides = useLite() ? Math.min(seg, r < 0.4 ? 8 : 20) : seg + 8;
  return <mesh position={at} rotation={rot} castShadow receiveShadow><cylinderGeometry args={[rTop ?? r, r, h, sides]} /><Mat {...look} /></mesh>;
}
export function Ball({ r, at = [0, 0, 0], scale = [1, 1, 1], ...look }: { r: number; scale?: V3 } & Place & Look) {
  return <mesh position={at} scale={scale} castShadow><sphereGeometry args={[r, 32, 20]} /><Mat {...look} /></mesh>;
}

/** Kabel melengkung dari a ke b. `lift` = tinggi lengkungan di tengah. */
export function Cable({ from, to, via = [], lift = 2, color = '#d6342c', r = 0.12 }: { from: V3; to: V3; via?: V3[]; lift?: number; color?: string; r?: number }) {
  const mid: V3 = [(from[0] + to[0]) / 2, Math.max(from[1], to[1]) + lift, (from[2] + to[2]) / 2];
  return <Tube points={[from, ...(via.length ? via : [mid]), to]} radius={r} color={color} />;
}

/** Selang air: lebih tebal dan agak bening. */
export function Hose({ pts, r = 0.38 }: { pts: V3[]; r?: number }) {
  return <Tube points={pts} radius={r} color="#9fc9e8" />;
}

/* ---------- membaca keadaan simulasi ---------- */
export const useRunning = () => useStore((s) => s.running);
export const useProp = <K extends keyof PartProps>(id: string, key: K): PartProps[K] | undefined =>
  useStore((s) => s.work[s.lessonId]?.parts.find((p) => p.id === id)?.props[key]);
/** 0..1 dari arus LED; `full` = arus (mA) yang dianggap paling terang */
export const useLevel = (id: string, full = 8) =>
  useStore((s) => Math.round(Math.min(1, Math.abs((s.live.readings.get(id)?.i ?? 0) * 1000) / full) * 10) / 10);
/** tegangan di komponen (volt), dibulatkan 0,5 V */
export const useVolt = (id: string) => useStore((s) => Math.round(Math.abs(s.live.readings.get(id)?.v ?? 0) * 2) / 2);
export const useAngle = (id: string) => useStore((s) => Math.round(s.live.angles.get(id) ?? 0));
export const useScreen = (id: string) => useStore((s) => s.live.screens.get(id));
export const useEngaged = (id: string) => useStore((s) => s.live.engaged.has(id));
export const useBuzzing = (id: string) => useStore((s) => (s.live.readings.get(id)?.v ?? 0) > 1.5);
export const setProps = (id: string, props: PartProps) => useStore.getState().patchPart(id, props);
export const getProp = <K extends keyof PartProps>(id: string, key: K): PartProps[K] | undefined => {
  const s = useStore.getState();
  return s.work[s.lessonId]?.parts.find((p) => p.id === id)?.props[key];
};
/** keadaan sesaat tanpa memicu render ulang */
export const live = () => useStore.getState().live;

/** Menjalankan `tick(detik)` tiap frame selama program berjalan. */
export function useWorld(tick: (dt: number) => void) {
  useFrame((_, dt) => {
    if (useStore.getState().running) tick(Math.min(dt, 0.1));
  });
}
/** Memanggil `fn` paling sering `hz` kali per detik (untuk menulis ke simulasi). */
export function useEvery(hz: number, fn: (dt: number) => void) {
  const acc = useRef(0);
  useWorld((dt) => {
    acc.current += dt;
    if (acc.current < 1 / hz) return;
    fn(acc.current);
    acc.current = 0;
  });
}
export const clamp = MathUtils.clamp;

/* ---------- meja dan alas ---------- */
export function Table({ size = 400 }: { size?: number }) {
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <planeGeometry args={[size, size]} />
        <Floor color="#d6ccb9" rough={0.82} bump={0.3} />
      </mesh>
    </>
  );
}
/** papan dasar dari kayu; permukaan atasnya di y = tebal */
export function Plank({ w, d, t = 1.2, at = [0, 0, 0] }: { w: number; d: number; t?: number; at?: V3 }) {
  return (
    <mesh geometry={boxGeo(w, t, d, 0.18)} position={[at[0], at[1] + t / 2, at[2]]} castShadow receiveShadow>
      <Wood tint="#d2a877" />
    </mesh>
  );
}

/* ---------- modul elektronik ---------- */
export function Arduino3D({ at = [0, 0, 0], rot = 0, board = 'uno' }: { at?: V3; rot?: number; board?: BoardId }) {
  const led13 = useStore((s) => s.live.led13);
  const running = useRunning();
  const b = BOARDS[board].body;
  return (
    <group position={at} rotation={[0, rot, 0]} scale={0.255}>
      <group position={[-b.x, 0.6, -b.z]}><ArduinoModel board={board} led13={led13} powered={running} /></group>
    </group>
  );
}

/** Posisi dunia lubang header Arduino (contoh 'A0', 'D7', '5V', 'GND1') bila papan dipasang di `at` dengan putaran `rot`. */
export function ard(name: string, at: V3, rot = 0, board: BoardId = 'uno'): V3 {
  const spec = BOARDS[board];
  const pin = spec.pins.find((q) => q.name === name);
  if (!pin) throw new Error(`pin ${name} tidak ada`);
  const lx = (pin.x - spec.body.x) * 0.255, lz = (pin.z - spec.body.z) * 0.255;
  return [at[0] + lx * Math.cos(rot) + lz * Math.sin(rot), at[1] + 1.25, at[2] - lx * Math.sin(rot) + lz * Math.cos(rot)];
}

/** Modul relay. Pin kontrol di tepi belakang (−z), terminal beban di tepi depan (+z). */
export const RELAY = {
  pins: { vcc: [-1.5, 0.6, -1.6], gnd: [-0.75, 0.6, -1.6], in: [0, 0.6, -1.6] } as Record<string, V3>,
  term: { com: [-1.3, 1.1, 1.5], no: [0, 1.1, 1.5], nc: [1.3, 1.1, 1.5] } as Record<string, V3>,
};
export function Relay3D({ id, at = [0, 0, 0], rot = 0 }: { id: string; at?: V3; rot?: number }) {
  const on = useEngaged(id);
  return (
    <group position={at} rotation={[0, rot, 0]}>
      <PcbBlk size={[5, 0.2, 3.6]} at={[0, 0.1, 0]} color="#1f5fa6" />
      <Box size={[2.2, 1.7, 1.8]} at={[-0.6, 1.05, -0.2]} color="#2a62c9" rough={0.35} />
      <Box size={[0.6, 0.2, 0.4]} at={[1.6, 0.3, -0.9]} color="#222" />
      <Ball r={0.18} at={[1.6, 0.4, -0.2]} color={on ? '#2cf05a' : '#1d3d2a'} emissive="#2cf05a" glow={on ? 2 : 0} />
      {[-1.3, 0, 1.3].map((x) => (
        <group key={x}>
          <Box size={[1.1, 1.1, 0.9]} at={[x, 0.75, 1.5]} color="#2e9b46" />
          <Cyl r={0.3} h={0.12} at={[x, 1.33, 1.5]} color="#c9cdd1" metal={0.9} />
          <Box size={[0.5, 0.04, 0.08]} at={[x, 1.4, 1.5]} color="#4b5057" metal={0.6} />
        </group>
      ))}
      {[-1.5, -0.75, 0].map((x) => <Cyl key={x} r={0.12} h={1} at={[x, 0.7, -1.6]} color="#c9a227" metal={0.8} />)}
    </group>
  );
}

/** Sensor tanah: titik (0,0,0) = permukaan tanah. Bilah masuk ke bawah, kepala di atas. */
export const SOIL = { pins: { vcc: [-0.5, 4.3, 0], gnd: [0, 4.3, 0], ao: [0.5, 4.3, 0] } as Record<string, V3> };
export function SoilProbe3D({ at = [0, 0, 0] }: { at?: V3 }) {
  return (
    <group position={at}>
      <PcbBlk size={[1.9, 5.8, 0.18]} at={[0, -2.1, 0]} color="#2a2824" />
      <Box size={[1.3, 4.8, 0.2]} at={[0, -2.5, 0]} color="#c9a227" metal={0.8} rough={0.35} />
      <PcbBlk size={[2.4, 2.4, 0.5]} at={[0, 2.3, 0]} color="#1f5fa6" />
      <Box size={[0.8, 0.5, 0.3]} at={[0.3, 2.6, 0.35]} color="#111" />
      {[-0.5, 0, 0.5].map((x) => <Cyl key={x} r={0.1} h={1.2} at={[x, 3.6, 0]} color="#c9a227" metal={0.8} />)}
    </group>
  );
}

/** Baterai 9V berdiri. Kutub di atas: + di x = −0.4, − di x = +0.4. */
export const BATT = { plus: [-0.45, 5.3, 0] as V3, minus: [0.45, 5.3, 0] as V3 };
export function Battery3D({ at = [0, 0, 0], rot = 0 }: { at?: V3; rot?: number }) {
  return (
    <group position={at} rotation={[0, rot, 0]}>
      <Box size={[2.6, 4.8, 1.7]} at={[0, 2.4, 0]} color="#16181c" rough={0.4} />
      <Box size={[2.62, 3.2, 1.72]} at={[0, 2.2, 0]} color="#2c6fd8" rough={0.4} />
      <Cyl r={0.35} h={0.4} at={[-0.45, 4.95, 0]} color="#b9bec4" metal={0.9} />
      <Cyl r={0.35} h={0.4} at={[0.45, 4.95, 0]} color="#b9bec4" metal={0.9} />
    </group>
  );
}

/** Pompa air mini. Lubang masuk di −x, keluar di +x, kabel di belakang (−z). */
export const PUMP = { inlet: [-2.6, 1.3, 0] as V3, outlet: [2.6, 1.3, 0] as V3, wires: [[-0.5, 0.8, -1.8], [0.5, 0.8, -1.8]] as V3[] };
export function Pump3D({ id, at = [0, 0, 0] }: { id: string; at?: V3 }) {
  const volts = useVolt(id);
  const g = useRef<Group>(null);
  useFrame((s) => { if (g.current) g.current.position.x = volts > 1 ? Math.sin(s.clock.elapsedTime * 60) * 0.03 : 0; });
  return (
    <group position={at}>
      <group ref={g}>
        <Cyl r={1.4} h={3.2} at={[0, 1.4, 0]} rot={[0, 0, Math.PI / 2]} color="#3b4a5a" metal={0.4} rough={0.4} />
        <Cyl r={1.5} h={1.4} at={[1.4, 1.4, 0]} rot={[0, 0, Math.PI / 2]} color={volts > 1 ? '#3fa5ff' : '#2d7fd0'} rough={0.3} />
        <Cyl r={0.45} h={1.2} at={[-2.0, 1.3, 0]} rot={[0, 0, Math.PI / 2]} color="#cfd6dc" metal={0.5} />
        <Cyl r={0.45} h={1.2} at={[2.0, 1.3, 0]} rot={[0, 0, Math.PI / 2]} color="#cfd6dc" metal={0.5} />
      </group>
    </group>
  );
}

/** Sensor ultrasonik menghadap +z. Titik (0,0,0) di tengah papannya. */
export function Ultrasonic3D({ at = [0, 0, 0], rot = 0 }: { at?: V3; rot?: number }) {
  return (
    <group position={at} rotation={[0, rot, 0]}>
      <PcbBlk size={[4.5, 2.1, 0.2]} at={[0, 0, 0]} color="#1f5fa6" />
      {[-1.15, 1.15].map((x) => (
        <group key={x} position={[x, 0, 0.1]}>
          <Cyl r={0.8} h={1.1} at={[0, 0, 0.5]} rot={[Math.PI / 2, 0, 0]} color="#c4cad0" metal={0.8} rough={0.35} />
          <Cyl r={0.55} h={0.1} at={[0, 0, 1.08]} rot={[Math.PI / 2, 0, 0]} color="#1d2024" rough={0.8} />
          <Cyl r={0.82} h={0.16} at={[0, 0, 0.98]} rot={[Math.PI / 2, 0, 0]} color="#8d949a" metal={0.9} rough={0.4} />
        </group>
      ))}
      <Cyl r={0.22} h={0.6} at={[0, 0.2, 0.2]} rot={[0, 0, Math.PI / 2]} color="#c7ccd1" metal={0.9} rough={0.25} />
      {[-0.75, -0.25, 0.25, 0.75].map((x) => <Cyl key={x} r={0.1} h={1} at={[x, -1.1, -0.1]} color="#d4b24a" metal={1} rough={0.25} />)}
    </group>
  );
}

/** Motor servo. Poros ke atas (+y); `angle` derajat memutar tuas di sekitar poros. */
export function Servo3D({ id, at = [0, 0, 0], rot = [0, 0, 0] }: { id: string; at?: V3; rot?: V3 }) {
  const angle = useAngle(id);
  return (
    <group position={at} rotation={rot}>
      <Box size={[2.3, 2.2, 1.2]} at={[0, 1.1, 0]} color="#2a62c9" rough={0.4} />
      <Box size={[3.2, 0.2, 1.1]} at={[0, 1.5, 0]} color="#2a62c9" rough={0.4} />
      <Cyl r={0.55} h={0.5} at={[-0.4, 2.4, 0]} color="#2a62c9" />
      <Cyl r={0.28} h={0.7} at={[-0.4, 2.55, 0]} color="#c7ccd1" metal={0.9} rough={0.3} />
      {[-1.15, 1.15].map((x) => <Cyl key={x} r={0.12} h={0.25} at={[x * 1.28, 1.58, 0]} color="#0e1012" />)}
      <group position={[-0.4, 2.8, 0]} rotation={[0, -(angle * Math.PI) / 180, 0]}>
        <Cyl r={0.45} h={0.3} color="#f2f2ee" />
        <Box size={[3.2, 0.2, 0.6]} at={[1.2, 0, 0]} color="#f2f2ee" />
      </group>
    </group>
  );
}

/** LED 5 mm menyala sesuai arus rangkaian. */
export function Led3D({ id, color, at = [0, 0, 0], size = 1 }: { id: string; color: string; at?: V3; size?: number }) {
  const lite = useLite();
  const level = useLevel(id);
  return (
    <group position={at} scale={size}>
      <Cyl r={0.4} h={0.1} at={[0, 0.05, 0]} color={color} opacity={0.85} />
      <Cyl r={0.34} h={0.6} at={[0, 0.35, 0]} color={color} opacity={0.62} emissive={color} glow={level * 3} />
      <Ball r={0.34} at={[0, 0.65, 0]} color={color} opacity={0.62} emissive={color} glow={level * 3} />
      <Box size={[0.06, 0.5, 0.2]} at={[-0.1, 0.35, 0]} color="#c7ccd0" metal={0.95} />
      {level > 0.2 && !lite && <pointLight position={[0, 0.8, 0.3]} color={color} intensity={level * 14} distance={10} decay={2} />}
    </group>
  );
}

/** Sensor suhu DHT11: kotak biru berlubang. */
export function Dht3D({ at = [0, 0, 0] }: { at?: V3 }) {
  return (
    <group position={at}>
      <Box size={[1.6, 2.4, 0.8]} at={[0, 1.2, 0]} color="#2b8fd6" rough={0.6} />
      {[0, 1, 2, 3, 4].map((i) => <Box key={i} size={[1.2, 0.06, 0.1]} at={[0, 0.6 + i * 0.35, 0.42]} color="#1a5f93" />)}
      {[-0.5, 0, 0.5].map((x) => <Cyl key={x} r={0.08} h={1} at={[x, -0.3, 0]} color="#c9a227" metal={0.8} />)}
    </group>
  );
}

/** Sensor gerak PIR: kubah putih di papan hijau. */
export function Pir3D({ at = [0, 0, 0], rot = 0 }: { at?: V3; rot?: number }) {
  return (
    <group position={at} rotation={[0, rot, 0]}>
      <PcbBlk size={[3.2, 0.2, 2.4]} at={[0, 0.1, 0]} color="#1d7a46" />
      <Ball r={1.1} at={[0, 0.6, 0]} scale={[1, 0.95, 1]} color="#f4f4ee" opacity={0.94} rough={0.3} />
      <Cyl r={0.9} h={0.3} at={[0, 0.35, 0]} color="#d8d8d0" />
    </group>
  );
}

/** Sensor cahaya LDR di papan kecil. */
export function Ldr3D({ at = [0, 0, 0] }: { at?: V3 }) {
  return (
    <group position={at}>
      <Cyl r={0.55} h={0.3} at={[0, 0.5, 0]} color="#b86f2c" rough={0.3} />
      <Box size={[0.7, 0.05, 0.06]} at={[0, 0.67, 0]} color="#5b3512" />
      {[-0.25, 0.25].map((x) => <Cyl key={x} r={0.05} h={1} at={[x, 0, 0]} color="#c5cbd0" metal={0.8} />)}
    </group>
  );
}

/** Buzzer: silinder hitam; gelombang muncul saat berbunyi. */
export function Buzzer3D({ id, at = [0, 0, 0] }: { id: string; at?: V3 }) {
  const on = useBuzzing(id);
  const ring = useRef<Group>(null);
  useFrame((s) => { if (ring.current) { const k = (s.clock.elapsedTime * 2) % 1; ring.current.scale.setScalar(1 + k * 2.5); ring.current.visible = on; } });
  return (
    <group position={at}>
      <Cyl r={0.95} h={1} at={[0, 0.5, 0]} color="#17191c" rough={0.4} />
      <Cyl r={0.2} h={0.05} at={[0, 1.02, 0]} color="#000" />
      <group ref={ring} position={[0, 1.1, 0]} visible={false}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.9, 1, 32]} /><meshBasicMaterial color="#ff8a00" transparent opacity={0.6} /></mesh>
      </group>
    </group>
  );
}

/** LCD 16x2 I2C: layar menghadap +z dan sedikit miring ke atas. */
export function Lcd3D({ id, at = [0, 0, 0], rot = [0, 0, 0] }: { id: string; at?: V3; rot?: V3 }) {
  const screen = useScreen(id);
  const running = useRunning();
  return (
    <group position={at} rotation={rot}>
      <PcbBlk size={[8, 3.6, 0.3]} at={[0, 0, 0]} color="#1d7a46" />
      <Box size={[7.2, 2.6, 0.5]} at={[0, 0.1, 0.35]} color="#14181d" />
      <group position={[0, 0.1, 0.62]} scale={[0.22, 0.22, 0.22]}><Display kind="lcd" screen={screen} powered={running} size={[30, 8]} /></group>
    </group>
  );
}
/** OLED 128x64. */
export function Oled3D({ id, at = [0, 0, 0], rot = [0, 0, 0] }: { id: string; at?: V3; rot?: V3 }) {
  const screen = useScreen(id);
  const running = useRunning();
  return (
    <group position={at} rotation={rot}>
      <PcbBlk size={[4.4, 3.4, 0.25]} at={[0, 0, 0]} color="#1b3d8f" />
      <Box size={[3.6, 2.0, 0.3]} at={[0, 0.2, 0.2]} color="#05080c" />
      <group position={[0, 0.2, 0.42]} scale={[0.09, 0.09, 0.09]}><Display kind="oled" screen={screen} powered={running} size={[36, 18]} /></group>
    </group>
  );
}
