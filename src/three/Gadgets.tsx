// Model 3D modul tambahan: driver motor, inframerah, sensor warna, gyroscope, joystick, dan sensor lain.
import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { Group } from 'three';
import type { Part, PartType } from '../sim/types';
import { Label } from './labels';
import { Blk, Cy, PcbBlk } from './shapes';

type V3 = [number, number, number];
interface Props { part: Part; x: number; z: number; width: number; powered: boolean; engaged: boolean }

function Lamp({ at, on, color = '#38e06a' }: { at: V3; on: boolean; color?: string }) {
  return (
    <mesh position={at}>
      <boxGeometry args={[0.35, 0.22, 0.3]} />
      <meshStandardMaterial color={on ? color : '#46534a'} emissive={color} emissiveIntensity={on ? 2.2 : 0} toneMapped={false} />
    </mesh>
  );
}

/** terminal sekrup biru untuk kabel motor dan daya */
function Terminal({ at, ways }: { at: V3; ways: number }) {
  return (
    <group position={at}>
      <Blk at={[0, 0, 0]} size={[ways * 1.05, 1.3, 1.3]} r={0.08} color="#2463c9" rough={0.45} />
      {Array.from({ length: ways }, (_, i) => (
        <Cy key={i} at={[(i - (ways - 1) / 2) * 1.05, 0.68, 0]} r={0.32} h={0.12} seg={16} color="#c3c8cc" metal={0.9} rough={0.3} />
      ))}
    </group>
  );
}

function Driver({ x, z, width, powered }: Props) {
  const c = z - 4.6;
  return (
    <>
      <PcbBlk at={[x, 1.75, c]} size={[width + 1, 0.4, 8.6]} color="#b3231d" />
      {/* pendingin aluminium di atas chip */}
      <Blk at={[x, 2.4, c - 1]} size={[4.6, 0.9, 2.4]} r={0.05} color="#17191c" rough={0.5} />
      {Array.from({ length: 9 }, (_, i) => <Blk key={i} at={[x - 2 + i * 0.5, 4.1, c - 1]} size={[0.22, 2.6, 2.4]} r={0.03} color="#1d2024" metal={0.7} rough={0.4} />)}
      <Terminal at={[x - 4.4, 2.6, c - 3]} ways={2} />
      <Terminal at={[x + 4.4, 2.6, c - 3]} ways={2} />
      <Terminal at={[x - 3.4, 2.6, c + 2.4]} ways={3} />
      {[1.4, 3.2].map((dx) => <Cy key={dx} at={[x + dx, 2.8, c + 2.2]} r={0.7} h={1.7} seg={24} color="#c3c8cc" metal={0.8} rough={0.35} />)}
      <Label text="L298N" position={[x, 1.97, c + 3.6]} size={0.9} color="#ffffff" />
      <Lamp at={[x + 5, 2.05, c + 2.6]} on={powered} />
    </>
  );
}

/** papan kecil berdiri di atas deretan kaki */
function Stand({ x, z, w, h, color, powered }: { x: number; z: number; w: number; h: number; color: string; powered: boolean }) {
  const cy = 1.6 + h / 2;
  return (
    <>
      <PcbBlk at={[x, cy, z - 0.4]} size={[w, h, 0.4]} color={color} />
      {powered && <Lamp at={[x + w / 2 - 0.35, cy + h / 2 - 0.35, z - 0.1]} on />}
    </>
  );
}

function Receiver({ x, z, powered, engaged }: Props) {
  return (
    <>
      <Stand x={x} z={z} w={3.2} h={2.4} color="#17212e" powered={powered} />
      <Blk at={[x, 4.3, z - 0.3]} size={[1.6, 1.8, 0.9]} r={0.12} color="#14161a" rough={0.2} />
      <mesh position={[x, 4.5, z + 0.15]} rotation={[Math.PI / 2, 0, 0]}>
        <sphereGeometry args={[0.55, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshPhysicalMaterial color="#14161a" roughness={0.1} clearcoat={1} />
      </mesh>
      <Lamp at={[x - 1.1, 2, z - 0.1]} on={engaged} color="#ff3b30" />
    </>
  );
}

function Sender({ x, z, powered, engaged }: Props) {
  return (
    <>
      <Stand x={x} z={z} w={3.2} h={2.4} color="#17212e" powered={powered} />
      <Cy at={[x, 3, z + 0.35]} r={0.8} h={0.3} axis="z" seg={24} color="#dfe5ea" rough={0.3} />
      {/* inframerah tidak terlihat mata; di sini dibuat ungu supaya kelihatan saat mengirim */}
      <mesh position={[x, 3, z + 1]} rotation={[Math.PI / 2, 0, 0]}>
        <capsuleGeometry args={[0.65, 0.7, 6, 20]} />
        <meshStandardMaterial color={engaged ? '#c86bff' : '#dfe8ef'} emissive="#b04dff" emissiveIntensity={engaged ? 2.4 : 0}
          transparent opacity={0.85} roughness={0.1} toneMapped={false} />
      </mesh>
    </>
  );
}

function ColorSensor({ part, x, z, powered }: Props) {
  const c = z - 3;
  return (
    <>
      <PcbBlk at={[x, 1.75, c]} size={[7, 0.4, 5.4]} color="#1f2a44" />
      <Blk at={[x, 2.2, c]} size={[1.4, 0.5, 1.4]} r={0.06} color="#dfe8ef" rough={0.15} />
      <Blk at={[x, 2.47, c]} size={[0.6, 0.06, 0.6]} r={0.02} color="#3a2b52" />
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([dx, dz]) => (
        <mesh key={`${dx}${dz}`} position={[x + dx * 2.2, 2.2, c + dz * 1.6]}>
          <cylinderGeometry args={[0.45, 0.45, 0.5, 20]} />
          <meshStandardMaterial color="#f4f7fb" emissive="#ffffff" emissiveIntensity={powered ? 1.1 : 0} toneMapped={false} />
        </mesh>
      ))}
      {/* contoh benda yang sedang diperiksa sensor */}
      <Blk at={[x, 5.6, c - 1.4]} size={[3, 0.5, 3]} r={0.1} color={part.props.color ?? '#d62828'} rough={0.55} />
      <Label text="TCS3200" position={[x, 1.97, c + 2.4]} size={0.6} color="#ffffff" />
    </>
  );
}

const RAD = Math.PI / 180;
function Gyro({ part, x, z, powered }: Props) {
  const { angleX = 0, angleY = 0, angleZ = 0 } = part.props;
  return (
    <>
      <Cy at={[x, 2.75, z - 1]} r={0.3} h={2.5} seg={16} color="#c3c8cc" metal={0.8} rough={0.3} />
      {/* papannya ikut miring sesuai penggeser */}
      <group position={[x, 4, z - 1.4]} rotation={[angleX * RAD, angleZ * RAD, angleY * RAD]}>
        <PcbBlk at={[0, 0, 0]} size={[4.6, 0.35, 3.6]} color="#1f4e8c" />
        <Blk at={[0, 0.35, 0]} size={[1.2, 0.35, 1.2]} r={0.04} color="#17191c" rough={0.45} />
        <Label text="MPU6050" position={[0, 0.19, 1.3]} size={0.6} color="#ffffff" />
        <Label text="X →" position={[1.6, 0.19, -0.2]} size={0.55} color="#ffd6d2" />
        <Label text="Y ↑" position={[-1.5, 0.19, -1]} size={0.55} color="#d2f5da" />
        {powered && <Lamp at={[1.8, 0.3, -1.3]} on />}
      </group>
    </>
  );
}

function Joystick({ part, x, z, powered }: Props) {
  const { x: px = 0.5, y: py = 0.5 } = part.props;
  const c = z - 3.6;
  return (
    <>
      <PcbBlk at={[x, 1.75, c]} size={[6.4, 0.4, 6.4]} color="#17212e" />
      <Blk at={[x, 2.8, c]} size={[4.2, 1.7, 4.2]} r={0.3} color="#2a2f34" rough={0.55} />
      <group position={[x, 3.6, c]} rotation={[(py - 0.5) * 0.8, 0, -(px - 0.5) * 0.8]}>
        <Cy at={[0, 0.9, 0]} r={0.45} h={1.8} seg={20} color="#c3c8cc" metal={0.8} rough={0.3} />
        <Cy at={[0, part.props.detected ? 1.75 : 2.1, 0]} r={1.55} h={0.7} seg={36} color="#1b1e21" rough={0.6} />
      </group>
      {powered && <Lamp at={[x + 2.7, 2.05, c + 2.7]} on />}
    </>
  );
}

function Touch({ part, x, z, powered }: Props) {
  const on = !!part.props.detected;
  return (
    <>
      <Stand x={x} z={z} w={3.6} h={3.6} color="#1f5fae" powered={powered} />
      <Cy at={[x, 3.4, z - 0.15]} r={1.3} h={0.12} axis="z" seg={36} color={on && powered ? '#ffd24d' : '#d8b45a'} metal={0.8} rough={0.35} />
      {on && (
        <mesh position={[x, 3.4, z + 1.3]} rotation={[Math.PI / 2, 0, 0]} raycast={() => null}>
          <capsuleGeometry args={[0.7, 1.6, 6, 18]} />
          <meshStandardMaterial color="#e2a77f" roughness={0.7} />
        </mesh>
      )}
    </>
  );
}

function Line({ part, x, z, powered }: Props) {
  return (
    <>
      <Stand x={x} z={z} w={3.4} h={2.6} color="#1f5fae" powered={powered} />
      {/* sensornya menghadap ke bawah, ke contoh lantai: putih, atau bergaris hitam */}
      <Blk at={[x, 4.3, z + 0.7]} size={[2.4, 0.9, 1.6]} r={0.08} color="#14161a" rough={0.4} />
      <Cy at={[x - 0.5, 3.8, z + 0.9]} r={0.35} h={0.2} seg={20} color="#dfe8ef" rough={0.1} />
      <Cy at={[x + 0.5, 3.8, z + 0.9]} r={0.35} h={0.2} seg={20} color="#3a2b52" rough={0.1} />
      <Blk at={[x, 2.2, z + 1.5]} size={[3.4, 0.2, 2.8]} r={0.02} color="#f4f4f0" rough={0.8} />
      {part.props.detected && <Blk at={[x, 2.34, z + 1.5]} size={[1, 0.06, 2.8]} r={0.01} color="#14161a" rough={0.8} shadow={false} />}
    </>
  );
}

function Vibration({ part, x, z, powered }: Props) {
  const group = useRef<Group>(null);
  const shaking = !!part.props.detected;
  useFrame(({ clock }) => {
    if (group.current) group.current.position.x = shaking ? Math.sin(clock.elapsedTime * 60) * 0.12 : 0;
  });
  return (
    <group ref={group}>
      <Stand x={x} z={z} w={3.4} h={3} color="#1f5fae" powered={powered} />
      <Cy at={[x, 5, z - 0.3]} r={0.6} h={2.8} axis="x" seg={24} color="#d8b45a" metal={0.85} rough={0.35} />
      <Blk at={[x, 2.9, z - 0.05]} size={[1.1, 1.1, 0.5]} r={0.08} color="#2f7fd0" />
    </group>
  );
}

const DROPS: [number, number][] = [[-1.6, 1.4], [1.2, 2.6], [0.1, 0.4], [-0.7, 2.9], [1.8, 0.9], [-1.9, -0.4], [0.9, -0.9], [-0.2, 1.8]];
function Rain({ part, x, z, powered }: Props) {
  const wet = Math.round((part.props.rain ?? 0) * DROPS.length);
  return (
    <>
      <Stand x={x} z={z} w={3.4} h={2.2} color="#1f5fae" powered={powered} />
      <group position={[x, 4.6, z - 3.4]} rotation={[0.45, 0, 0]}>
        <PcbBlk at={[0, 0, 0]} size={[5.6, 0.3, 6.4]} color="#2b3137" />
        {Array.from({ length: 9 }, (_, i) => <Blk key={i} at={[-2.2 + i * 0.55, 0.2, i % 2 ? 0.25 : -0.25]} size={[0.24, 0.06, 5.4]} r={0.01} color="#d8dde2" metal={0.9} rough={0.3} shadow={false} />)}
        {DROPS.slice(0, wet).map(([dx, dz]) => (
          <mesh key={`${dx}${dz}`} position={[dx, 0.3, dz - 0.8]} scale={[1, 0.55, 1]} raycast={() => null}>
            <sphereGeometry args={[0.45, 16, 10]} />
            <meshStandardMaterial color="#5bbcf0" transparent opacity={0.8} roughness={0.05} />
          </mesh>
        ))}
      </group>
    </>
  );
}

const GADGETS: Partial<Record<PartType, (p: Props) => React.ReactNode>> = {
  l298n: Driver, irrecv: Receiver, irtx: Sender, color: ColorSensor, mpu6050: Gyro, joystick: Joystick,
  touch: Touch, line: Line, vibration: Vibration, rain: Rain,
};
export const gadget = (type: PartType) => GADGETS[type];
