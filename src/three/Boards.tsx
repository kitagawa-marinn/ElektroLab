import type { ThreeEvent } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { InstancedMesh, Object3D } from 'three';
import { allHoles, boardPins, COLS, colX, pinPosition, RAIL_Z, ROW_Z, stripKey } from '../sim/board';
import { BOARDS, type ArdPin, type BoardId } from '../sim/boards';
import { useBoard, useStore } from '../store';
import { Baked } from './Baked';
import { boxGeo } from './geometry';
import { Label } from './labels';
import { Pcb, Plastic } from './materials';
import { useLite } from './quality';
import { Blk, Cy } from './shapes';

const HOLES = allHoles();

function useInstances(ids: string[], y: number) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current!;
    const o = new Object3D();
    ids.forEach((id, i) => {
      const [x, , z] = pinPosition(id);
      o.position.set(x, y, z);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [ids, y]);
  return ref;
}

export function Breadboard() {
  const sockets = useInstances(HOLES, 0.012);
  const contacts = useInstances(HOLES, 0.026);
  const hits = useInstances(HOLES, 0.05);
  const at = (e: ThreeEvent<PointerEvent | MouseEvent>) => HOLES[e.instanceId!];
  return (
    <group>
      <mesh geometry={boxGeo(COLS + 2.4, 1.6, 20.2, 0.35)} position={[0, -0.8, 0]} receiveShadow castShadow>
        <Plastic color="#ece8dc" rough={0.5} />
      </mesh>
      {/* alur tengah pemisah dua sisi breadboard */}
      <mesh position={[0, 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[COLS + 1, 1.0]} />
        <meshStandardMaterial color="#b9bdb4" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.007, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[COLS + 1, 0.35]} />
        <meshStandardMaterial color="#6f756f" roughness={0.9} />
      </mesh>
      {/* garis tepi di sekeliling area lubang */}
      {[-6.15, 6.15].map((z) => <mesh key={z} position={[0, 0.005, z]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[COLS + 1, 0.06]} /><meshStandardMaterial color="#c9ccc2" /></mesh>)}
      {Object.entries(RAIL_Z).map(([rail, z]) => (
        <group key={rail}>
          <mesh position={[0, 0.008, z + (z < 0 ? (rail === 'tp' ? -0.6 : 0.6) : rail === 'bp' ? -0.6 : 0.6)]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[COLS, 0.1]} />
            <meshBasicMaterial color={rail.endsWith('p') ? '#d6342c' : '#1f6fd1'} />
          </mesh>
          {[-1, 1].map((side) => (
            <Label key={side} text={rail.endsWith('p') ? '+' : '−'} position={[side * 15.6, 0.02, z]} size={1.1}
              color={rail.endsWith('p') ? '#c22a22' : '#1a5cb0'} />
          ))}
        </group>
      ))}
      {Array.from({ length: COLS }, (_, i) => i + 1).filter((c) => c === 1 || c % 5 === 0).map((c) => (
        <group key={c}>
          <Label text={String(c)} position={[colX(c), 0.02, -6.55]} size={0.7} color="#6b756f" />
          <Label text={String(c)} position={[colX(c), 0.02, 6.55]} size={0.7} color="#6b756f" />
        </group>
      ))}
      {Object.entries(ROW_Z).map(([row, z]) => (
        <group key={row}>
          <Label text={row} position={[-15.6, 0.02, z]} size={0.75} color="#6b756f" />
          <Label text={row} position={[15.6, 0.02, z]} size={0.75} color="#6b756f" />
        </group>
      ))}
      <instancedMesh ref={sockets} args={[undefined, undefined, HOLES.length]} raycast={() => null}>
        <boxGeometry args={[0.42, 0.03, 0.42]} />
        <meshStandardMaterial color="#1c2227" roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={contacts} args={[undefined, undefined, HOLES.length]} raycast={() => null}>
        <boxGeometry args={[0.22, 0.02, 0.22]} />
        <meshStandardMaterial color="#c8ccd0" metalness={0.95} roughness={0.25} />
      </instancedMesh>
      <instancedMesh
        ref={hits}
        args={[undefined, undefined, HOLES.length]}
        onPointerMove={(e) => { e.stopPropagation(); useStore.getState().setHover(at(e)); }}
        onPointerOut={() => useStore.getState().setHover(null)}
        onClick={(e) => { if (e.delta > 6) return; e.stopPropagation(); useStore.getState().clickHole(at(e)); }}
      >
        <boxGeometry args={[0.92, 0.1, 0.92]} />
        <meshBasicMaterial visible={false} />
      </instancedMesh>
    </group>
  );
}

/** Sorot semua lubang yang tersambung dengan lubang di bawah kursor. */
export function Highlights() {
  const hover = useStore((s) => s.hover);
  const pending = useStore((s) => s.pending);
  const board = useBoard();
  const group = useMemo(() => {
    if (!hover) return [];
    const key = stripKey(hover);
    return [...HOLES, ...boardPins(board)].filter((id) => stripKey(id) === key);
  }, [hover, board]);
  return (
    <>
      {group.map((id) => {
        const [x, y, z] = pinPosition(id, board);
        return (
          <mesh key={id} position={[x, y + 0.08, z]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
            <ringGeometry args={[0.26, id === hover ? 0.55 : 0.4, 24]} />
            <meshBasicMaterial color={id === hover ? '#f08c00' : '#12a150'} toneMapped={false} />
          </mesh>
        );
      })}
      {pending.map((id) => {
        const [x, y, z] = pinPosition(id, board);
        return (
          <mesh key={id} position={[x, y + 0.55, z]} raycast={() => null}>
            <sphereGeometry args={[0.32, 20, 20]} />
            <meshBasicMaterial color="#f08c00" toneMapped={false} />
          </mesh>
        );
      })}
    </>
  );
}

function ArdSocket({ name, label, x, z, usable, labelSide, center }: ArdPin & { center: number }) {
  const [over, setOver] = useState(false);
  const id = `ard:${name}`;
  const front = z > center;
  return (
    <group position={[x, 0, z - center]}>
      <Blk at={[0, 0.2, 0]} size={[1.14, 0.8, 1.1]} r={0.06} color="#16191d" rough={0.55} shadow={false} />
      {over && (
        <mesh position={[0, 0.63, 0]} userData={{ live: true }} raycast={() => null}>
          <boxGeometry args={[1.16, 0.04, 1.12]} />
          <meshBasicMaterial color="#8fa0ae" transparent opacity={0.55} />
        </mesh>
      )}
      <mesh position={[0, 0.605, 0]}>
        <boxGeometry args={[0.5, 0.02, 0.5]} />
        <meshStandardMaterial color="#05070a" />
      </mesh>
      <mesh position={[0, 0.62, 0]}>
        <boxGeometry args={[0.3, 0.02, 0.3]} />
        <meshStandardMaterial color="#d4b24a" metalness={1} roughness={0.25} />
      </mesh>
      <Label text={label} position={labelSide ? [labelSide === 'left' ? -1.05 : 1.05, 0.03, 0] : [0, 0.03, front ? -1.3 : 1.3]} size={label.length > 2 ? 0.62 : 0.8} color="#ffffff" />
      {usable && (
        <mesh
          position={[0, 0.7, 0]}
          onPointerMove={(e) => { e.stopPropagation(); setOver(true); useStore.getState().setHover(id); }}
          onPointerOut={() => { setOver(false); useStore.getState().setHover(null); }}
          onClick={(e) => { if (e.delta > 6) return; e.stopPropagation(); useStore.getState().clickHole(id); }}
        >
          <boxGeometry args={[1.18, 0.3, labelSide ? 1.18 : 1.9]} />
          <meshBasicMaterial visible={false} />
        </mesh>
      )}
    </group>
  );
}

/** lampu indikator di papan: L (pin LED_BUILTIN) dan ON */
function BoardLeds({ x, z, led, powered }: { x: number; z: number; led: number; powered: boolean }) {
  const lite = useLite();
  return (
    <>
      {([['L', 0, led, '#ffb020'], ['ON', 2, powered ? 1 : 0, '#38e06a']] as const).map(([name, dx, level, color]) => (
        <group key={name} position={[x + dx, 0, z]}>
          <mesh position={[0, 0.14, 0]} userData={{ live: true }}>
            <boxGeometry args={[0.9, 0.28, 0.5]} />
            <meshStandardMaterial color={level ? color : '#c8c4a8'} emissive={color} emissiveIntensity={level * 2.5} roughness={0.35} toneMapped={false} />
          </mesh>
          {level > 0 && !lite && <pointLight position={[0, 0.8, 0]} color={color} intensity={2.2} distance={5} />}
          <Label text={name} position={[0, 0.03, 0.9]} size={0.7} color="#ffffff" />
        </group>
      ))}
    </>
  );
}

/** komponen SMD kecil (resistor, kapasitor) */
function Smd({ at, tan = true, rot = 0 }: { at: [number, number, number]; tan?: boolean; rot?: number }) {
  return (
    <group position={at} rotation={[0, rot, 0]}>
      <Blk at={[0, 0.14, 0]} size={[0.7, 0.28, 0.4]} r={0.03} color={tan ? '#b69b6a' : '#17191c'} rough={0.55} shadow={false} />
      {[-0.28, 0.28].map((dx) => <Blk key={dx} at={[dx, 0.14, 0]} size={[0.14, 0.3, 0.42]} r={0.02} color="#cfd3d6" metal={0.9} shadow={false} />)}
    </group>
  );
}

/** chip DIP: badan hitam bertuliskan, kaki logam di kedua sisi */
function Dip({ at, pins, len, label }: { at: [number, number, number]; pins: number; len: number; label: string }) {
  return (
    <group position={at}>
      <Blk at={[0, 0.45, 0]} size={[len, 0.9, 2.4]} r={0.08} color="#16181b" rough={0.45} />
      <mesh position={[-len / 2 + 0.55, 0.91, -0.7]}><cylinderGeometry args={[0.16, 0.16, 0.02, 16]} /><meshStandardMaterial color="#2a2d31" /></mesh>
      {Array.from({ length: pins }, (_, i) => [-1, 1].map((side) => (
        <Blk key={`${i}${side}`} at={[-len / 2 + 0.55 + i * ((len - 1.1) / (pins - 1)), 0.2, side * 1.35]} size={[0.28, 0.2, 0.55]} r={0.03} color="#cfd3d6" metal={0.9} shadow={false} />
      )))}
      <Label text={label} position={[0.2, 0.93, 0]} size={0.62} color="#bfc4c9" />
    </group>
  );
}

function MountHole({ at }: { at: [number, number, number] }) {
  return (
    <group position={at} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh><ringGeometry args={[0.5, 0.95, 24]} /><meshStandardMaterial color="#d8d3c4" metalness={0.9} roughness={0.3} /></mesh>
      <mesh position={[0, 0, -0.01]}><circleGeometry args={[0.5, 24]} /><meshBasicMaterial color="#0a0f14" /></mesh>
    </group>
  );
}

function PinHeader({ at, cols, rows = 2 }: { at: [number, number, number]; cols: number; rows?: number }) {
  return (
    <group position={at}>
      <Blk at={[0, 0.4, 0]} size={[cols * 0.9 + 0.2, 0.8, rows * 0.9 + 0.2]} r={0.05} color="#17191c" shadow={false} />
      {Array.from({ length: cols }, (_, c) => Array.from({ length: rows }, (_, r) => (
        <Cy key={`${c}${r}`} at={[(c - (cols - 1) / 2) * 0.9, 1.05, (r - (rows - 1) / 2) * 0.9]} r={0.12} h={0.9} seg={8} color="#d4b24a" metal={1} rough={0.25} shadow={false} />
      )))}
    </group>
  );
}

function UnoParts({ x }: { x: number }) {
  return (
    <>
      {/* colokan USB-B bersungkup logam */}
      <group position={[x - 11.6, 0, -4.8]}>
        <Blk at={[0, 1.2, 0]} size={[5.6, 2.4, 4.6]} r={0.1} color="#b9bec3" metal={0.9} rough={0.3} />
        <Blk at={[-2.82, 1.2, 0]} size={[0.1, 1.7, 3.6]} r={0.03} color="#0a0c0e" shadow={false} />
        <Blk at={[-2.8, 1.0, 0]} size={[0.1, 0.35, 3.0]} r={0.02} color="#2a2d31" shadow={false} />
      </group>
      {/* colokan daya DC */}
      <group position={[x - 11.9, 0, 5.8]}>
        <Blk at={[0, 1.1, 0]} size={[5.2, 2.2, 3.6]} r={0.12} color="#16181b" rough={0.5} />
        <Cy at={[-2.62, 1.2, 0]} r={0.9} h={0.12} axis="x" color="#050607" />
        <Cy at={[-2.55, 1.2, 0]} r={0.3} h={0.3} axis="x" color="#c8ccd0" metal={0.9} />
      </group>
      {/* regulator tegangan dan kapasitor elektrolit */}
      <Blk at={[x - 6.2, 0.6, 5.6]} size={[2.2, 1.2, 1.4]} r={0.06} color="#16181b" />
      <Blk at={[x - 6.2, 1.12, 5.6]} size={[2.1, 0.12, 1.2]} r={0.02} color="#bfc4c9" metal={0.9} shadow={false} />
      {[x - 8.2, x - 6.2].map((cx) => (
        <group key={cx} position={[cx, 0, 2.2]}>
          <Cy at={[0, 0.8, 0]} r={0.95} h={1.6} color="#b9bec3" metal={0.85} rough={0.35} />
          <Cy at={[0, 1.62, 0]} r={0.88} h={0.06} color="#aab0b6" metal={0.8} shadow={false} />
          <Cy at={[0.3, 0.8, 0]} r={0.97} h={1.62} seg={12} color="#101215" shadow={false} />
        </group>
      ))}
      {/* mikrokontroler ATmega328P dan chip USB */}
      <Dip at={[x + 4.6, 0, 2.6]} pins={14} len={8.4} label="ATMEGA328P" />
      <Blk at={[x - 3.6, 0.3, -4.2]} size={[2.6, 0.6, 2.6]} r={0.05} color="#16181b" />
      {Array.from({ length: 8 }, (_, i) => [-1, 1].map((sd) => (
        <group key={`${i}${sd}`}>
          <Blk at={[x - 3.6 - 1.0 + i * 0.29, 0.14, -4.2 + sd * 1.42]} size={[0.15, 0.1, 0.4]} r={0.01} color="#cfd3d6" metal={0.9} shadow={false} />
          <Blk at={[x - 3.6 + sd * 1.42, 0.14, -4.2 - 1.0 + i * 0.29]} size={[0.4, 0.1, 0.15]} r={0.01} color="#cfd3d6" metal={0.9} shadow={false} />
        </group>
      )))}
      {/* kristal 16 MHz */}
      <Blk at={[x - 3.4, 0.45, 0.4]} size={[3.2, 0.9, 1.4]} r={0.4} color="#c7ccd1" metal={0.9} rough={0.25} />
      {/* tombol reset */}
      <group position={[x - 7.6, 0, -7.1]}>
        <Blk at={[0, 0.35, 0]} size={[2.1, 0.7, 2.1]} r={0.1} color="#bfc4c9" metal={0.85} />
        <Cy at={[0, 0.9, 0]} r={0.62} h={0.5} color="#c22a22" rough={0.35} />
      </group>
      {/* header ICSP dan SMD */}
      <PinHeader at={[x + 11.6, 0, 0.6]} cols={3} />
      <PinHeader at={[x - 6.6, 0, -9]} cols={3} />
      {[[-1, -2.5], [-1.9, -2.6], [x + 1.5 - x, 0.9], [-0.4, 5.6], [-4, -7.4], [3.6, -3.8], [3.6, -4.8]].map(([dx, dz], i) => <Smd key={i} at={[x + dx, 0, dz]} tan={i % 2 === 0} rot={i % 3 ? 0 : Math.PI / 2} />)}
      {[[-12, -9], [-10.5, 7.5], [8.5, -7.2], [11.8, 7.3]].map(([dx, dz]) => <MountHole key={`${dx}${dz}`} at={[x + dx, 0.03, dz]} />)}
      <Label text="ARDUINO  UNO" position={[x + 1.5, 0.03, -2.4]} size={2} color="#ffffff" />
      <Label text="DIGITAL (PWM ~ 3 5 6 9 10 11)" position={[x + 4, 0.03, -6.5]} size={0.8} color="#cdeff0" />
      <Label text="POWER" position={[x, 0.03, 6.6]} size={0.8} color="#cdeff0" />
      <Label text="ANALOG IN" position={[x + 8.3, 0.03, 6.6]} size={0.8} color="#cdeff0" />
    </>
  );
}

function NanoParts({ x }: { x: number }) {
  return (
    <>
      <group position={[x - 11.2, 0, 0]}>
        <Blk at={[0, 0.8, 0]} size={[3.4, 1.6, 3.8]} r={0.08} color="#b9bec3" metal={0.9} rough={0.3} />
        <Blk at={[-1.72, 0.8, 0]} size={[0.1, 0.9, 2.6]} r={0.02} color="#0a0c0e" shadow={false} />
      </group>
      <group position={[x + 2.6, 0, 0]} rotation={[0, Math.PI / 4, 0]}>
        <Blk at={[0, 0.3, 0]} size={[3.1, 0.6, 3.1]} r={0.05} color="#16181b" />
        {Array.from({ length: 8 }, (_, i) => [0, 1, 2, 3].map((side) => (
          <group key={`${i}${side}`} rotation={[0, (side * Math.PI) / 2, 0]}>
            <Blk at={[-1.05 + i * 0.3, 0.12, 1.65]} size={[0.14, 0.1, 0.4]} r={0.01} color="#cfd3d6" metal={0.9} shadow={false} />
          </group>
        )))}
      </group>
      <Blk at={[x + 7.2, 0.4, 0]} size={[1.8, 0.8, 1.4]} r={0.3} color="#c7ccd1" metal={0.9} rough={0.25} />
      <group position={[x - 7, 0, 0.5]}>
        <Blk at={[0, 0.35, 0]} size={[1.6, 0.7, 1.6]} r={0.1} color="#bfc4c9" metal={0.85} />
        <Cy at={[0, 0.8, 0]} r={0.45} h={0.4} color="#e8ebee" rough={0.35} />
      </group>
      {[[-4, -3], [0.6, 3.4], [5.4, -3], [8.4, 3]].map(([dx, dz], i) => <Smd key={i} at={[x + dx, 0, dz]} tan={i % 2 === 0} />)}
      <Label text="ARDUINO NANO" position={[x - 4.4, 0.03, -1.1]} size={1.2} color="#ffffff" />
    </>
  );
}

function EspParts({ x }: { x: number }) {
  return (
    <>
      <group position={[x - 11, 0, 0]}>
        <Blk at={[0, 0.55, 0]} size={[2.8, 1.1, 3.2]} r={0.08} color="#b9bec3" metal={0.9} rough={0.3} />
        <Blk at={[-1.42, 0.55, 0]} size={[0.1, 0.6, 2.2]} r={0.02} color="#0a0c0e" shadow={false} />
      </group>
      {[-2.4, 2.4].map((z) => (
        <group key={z} position={[x - 8, 0, z]}>
          <Blk at={[0, 0.35, 0]} size={[1.5, 0.7, 1.5]} r={0.08} color="#bfc4c9" metal={0.85} />
          <Cy at={[0, 0.8, 0]} r={0.42} h={0.36} color="#e8ebee" rough={0.35} />
        </group>
      ))}
      {/* modul ESP32-WROOM berselubung logam dengan antena jalur */}
      <Blk at={[x + 4.6, 0.45, 0]} size={[7, 0.9, 4.6]} r={0.08} color="#b4bbc1" metal={0.9} rough={0.35} />
      <Label text="ESP32" position={[x + 3.6, 0.93, 0]} size={1.4} color="#33383d" />
      <mesh position={[x + 8.6, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[1.8, 4.6]} /><meshStandardMaterial color="#17191c" roughness={0.4} /></mesh>
      {[0, 1, 2, 3, 4].map((i) => <Blk key={i} at={[x + 8.6 + (i % 2 ? 0.2 : -0.1), 0.1, -1.8 + i * 0.9]} size={[1.4, 0.06, 0.25]} r={0.01} color="#d6b25a" metal={1} rough={0.3} shadow={false} />)}
      {[[-5.5, 3.6], [-3, -3.8], [0.4, 3.8]].map(([dx, dz], i) => <Smd key={i} at={[x + dx, 0, dz]} tan={i !== 1} />)}
    </>
  );
}

function MegaParts({ x }: { x: number }) {
  return (
    <>
      <group position={[x - 17.1, 0, -2.8]}>
        <Blk at={[0, 1.2, 0]} size={[5.6, 2.4, 4.6]} r={0.1} color="#b9bec3" metal={0.9} rough={0.3} />
        <Blk at={[-2.82, 1.2, 0]} size={[0.1, 1.7, 3.6]} r={0.03} color="#0a0c0e" shadow={false} />
      </group>
      <group position={[x - 17.4, 0, 5.8]}>
        <Blk at={[0, 1.1, 0]} size={[5.2, 2.2, 3.6]} r={0.12} color="#16181b" rough={0.5} />
        <Cy at={[-2.62, 1.2, 0]} r={0.9} h={0.12} axis="x" color="#050607" />
      </group>
      {[x - 12.6, x - 10.4].map((cx) => (
        <group key={cx} position={[cx, 0, 2.6]}>
          <Cy at={[0, 0.8, 0]} r={0.95} h={1.6} color="#b9bec3" metal={0.85} rough={0.35} />
          <Cy at={[0.3, 0.8, 0]} r={0.97} h={1.62} seg={12} color="#101215" shadow={false} />
        </group>
      ))}
      {/* ATmega2560 (QFP 100 kaki), chip USB, kristal */}
      <group position={[x + 2.6, 0, 1.4]} rotation={[0, Math.PI / 4, 0]}>
        <Blk at={[0, 0.35, 0]} size={[4.8, 0.7, 4.8]} r={0.06} color="#16181b" />
        {Array.from({ length: 14 }, (_, i) => [0, 1, 2, 3].map((side) => (
          <group key={`${i}${side}`} rotation={[0, (side * Math.PI) / 2, 0]}>
            <Blk at={[-1.95 + i * 0.3, 0.12, 2.52]} size={[0.14, 0.1, 0.42]} r={0.01} color="#cfd3d6" metal={0.9} shadow={false} />
          </group>
        )))}
      </group>
      <Blk at={[x - 7.6, 0.3, -3.6]} size={[2.4, 0.6, 2.4]} r={0.05} color="#16181b" />
      <Blk at={[x - 6.8, 0.45, 2.4]} size={[3.2, 0.9, 1.4]} r={0.4} color="#c7ccd1" metal={0.9} rough={0.25} />
      <group position={[x - 11.6, 0, -4.2]}>
        <Blk at={[0, 0.35, 0]} size={[2.1, 0.7, 2.1]} r={0.1} color="#bfc4c9" metal={0.85} />
        <Cy at={[0, 0.9, 0]} r={0.62} h={0.5} color="#c22a22" rough={0.35} />
      </group>
      <PinHeader at={[x + 10.4, 0, 1.4]} cols={3} />
      {[[-4, -5.4], [-3, 5.4], [6.8, 4.6], [8, -4.6], [-1.4, -2.6]].map(([dx, dz], i) => <Smd key={i} at={[x + dx, 0, dz]} tan={i % 2 === 0} />)}
      {[[-17.6, -9.2], [-17.6, 9.2], [12.6, -7], [12.6, 7]].map(([dx, dz]) => <MountHole key={`${dx}${dz}`} at={[x + dx, 0.03, dz]} />)}
      <Label text="ARDUINO MEGA 2560" position={[x + 3.6, 0.03, -3.6]} size={1.7} color="#ffffff" />
      <Label text="PWM 2–13" position={[x - 8, 0.03, -6.6]} size={0.8} color="#cdeff0" />
      <Label text="SDA 20  SCL 21" position={[x + 9, 0.03, -6.6]} size={0.8} color="#cdeff0" />
      <Label text="POWER" position={[x - 9, 0.03, 6.6]} size={0.8} color="#cdeff0" />
      <Label text="ANALOG IN" position={[x + 5, 0.03, 6.6]} size={0.8} color="#cdeff0" />
    </>
  );
}

/** colokan USB kecil di ujung kiri papan */
function MicroUsb({ x, h = 1.1 }: { x: number; h?: number }) {
  return (
    <group position={[x, 0, 0]}>
      <Blk at={[0, h / 2, 0]} size={[2.6, h, 3]} r={0.25} color="#b9bec3" metal={0.9} rough={0.3} />
      <Blk at={[-1.32, h / 2, 0]} size={[0.1, h * 0.55, 2.1]} r={0.02} color="#0a0c0e" shadow={false} />
    </group>
  );
}

function PushButton({ at, cap = '#e8ebee' }: { at: [number, number, number]; cap?: string }) {
  return (
    <group position={at}>
      <Blk at={[0, 0.35, 0]} size={[1.5, 0.7, 1.5]} r={0.08} color="#bfc4c9" metal={0.85} />
      <Cy at={[0, 0.8, 0]} r={0.42} h={0.36} color={cap} rough={0.35} />
    </group>
  );
}

function NodeParts({ x }: { x: number }) {
  return (
    <>
      <MicroUsb x={x - 11} />
      {[-1.2, 1.2].map((z) => <PushButton key={z} at={[x - 8.4, 0, z]} />)}
      <Blk at={[x - 5, 0.3, 0]} size={[2.2, 0.6, 2.2]} r={0.05} color="#16181b" />
      {/* modul ESP-12E berselubung logam dengan antena jalur */}
      <Blk at={[x + 5.4, 0.2, 0]} size={[9, 0.3, 3.8]} r={0.05} color="#1d3a6b" rough={0.45} />
      <Blk at={[x + 4, 0.75, 0]} size={[5.4, 0.9, 3.4]} r={0.08} color="#b4bbc1" metal={0.9} rough={0.35} />
      <Label text="ESP8266" position={[x + 4, 1.23, 0]} size={1.1} color="#33383d" />
      {[0, 1, 2, 3, 4].map((i) => <Blk key={i} at={[x + 8.4 + (i % 2 ? 0.25 : -0.2), 0.4, -1.2 + i * 0.6]} size={[1.6, 0.06, 0.25]} r={0.01} color="#d6b25a" metal={1} rough={0.3} shadow={false} />)}
      <Label text="NodeMCU" position={[x - 2, 0.03, -1.7]} size={0.95} color="#ffffff" />
    </>
  );
}

function C3Parts({ x }: { x: number }) {
  return (
    <>
      <MicroUsb x={x - 6.4} h={1} />
      {[-1.15, 1.15].map((z) => <PushButton key={z} at={[x - 3.8, 0, z]} />)}
      <Blk at={[x - 0.6, 0.3, 0]} size={[2.6, 0.6, 2.6]} r={0.05} color="#16181b" />
      <Label text="C3" position={[x - 0.6, 0.62, 0]} size={0.8} color="#bfc4c9" />
      <Blk at={[x + 6, 0.35, 0]} size={[1.1, 0.7, 2.6]} r={0.08} color="#b3231d" rough={0.4} />
      <Label text="ESP32-C3" position={[x + 2.9, 0.03, -1.5]} size={0.8} color="#ffffff" />
    </>
  );
}

function PicoParts({ x }: { x: number }) {
  return (
    <>
      <MicroUsb x={x - 12.4} />
      <PushButton at={[x - 7.6, 0, -0.6]} />
      <Blk at={[x - 3.8, 0.25, 0]} size={[1.8, 0.5, 1.6]} r={0.04} color="#16181b" />
      {/* chip RP2040 */}
      <Blk at={[x - 0.2, 0.3, 0]} size={[3, 0.6, 3]} r={0.05} color="#16181b" />
      <Label text="RP2040" position={[x - 0.2, 0.62, 0]} size={0.6} color="#bfc4c9" />
      <Blk at={[x + 2.8, 0.35, 0]} size={[1.4, 0.7, 1.1]} r={0.2} color="#c7ccd1" metal={0.9} rough={0.25} />
      {[-1.2, 0, 1.2].map((z) => <Cy key={z} at={[x + 11.6, 0.08, z]} r={0.36} h={0.14} color="#d4b24a" metal={1} rough={0.3} shadow={false} />)}
      {[[-5.8, -2.4], [-5.8, 2.2], [4.6, -2.2], [-2.2, 2.6]].map(([dx, dz], i) => <Smd key={i} at={[x + dx, 0, dz]} tan={i % 2 === 0} />)}
      <Label text="Raspberry Pi Pico" position={[x + 7.4, 0.03, 0]} size={0.95} color="#ffffff" />
    </>
  );
}

function LeonardoParts({ x }: { x: number }) {
  return (
    <>
      <group position={[x - 12.2, 0, -4.8]}><MicroUsb x={0} h={1.2} /></group>
      <group position={[x - 11.9, 0, 5.8]}>
        <Blk at={[0, 1.1, 0]} size={[5.2, 2.2, 3.6]} r={0.12} color="#16181b" rough={0.5} />
        <Cy at={[-2.62, 1.2, 0]} r={0.9} h={0.12} axis="x" color="#050607" />
      </group>
      {[x - 8.2, x - 6.2].map((cx) => (
        <group key={cx} position={[cx, 0, 2.2]}>
          <Cy at={[0, 0.8, 0]} r={0.95} h={1.6} color="#b9bec3" metal={0.85} rough={0.35} />
          <Cy at={[0.3, 0.8, 0]} r={0.97} h={1.62} seg={12} color="#101215" shadow={false} />
        </group>
      ))}
      {/* ATmega32U4 (QFP) dan kristal */}
      <group position={[x + 2.6, 0, 1.6]} rotation={[0, Math.PI / 4, 0]}>
        <Blk at={[0, 0.35, 0]} size={[3.6, 0.7, 3.6]} r={0.05} color="#16181b" />
        {Array.from({ length: 11 }, (_, i) => [0, 1, 2, 3].map((side) => (
          <group key={`${i}${side}`} rotation={[0, (side * Math.PI) / 2, 0]}>
            <Blk at={[-1.5 + i * 0.3, 0.12, 1.92]} size={[0.14, 0.1, 0.42]} r={0.01} color="#cfd3d6" metal={0.9} shadow={false} />
          </group>
        )))}
      </group>
      <Blk at={[x - 3.4, 0.45, 2.4]} size={[3.2, 0.9, 1.4]} r={0.4} color="#c7ccd1" metal={0.9} rough={0.25} />
      <PushButton at={[x - 7.6, 0, -4.8]} cap="#c22a22" />
      <PinHeader at={[x + 9.4, 0, 1.4]} cols={3} />
      {[[-4, -5.4], [-3, 5.4], [6.8, 4.6], [8, -4.6], [-1.4, -5]].map(([dx, dz], i) => <Smd key={i} at={[x + dx, 0, dz]} tan={i % 2 === 0} />)}
      {[[-12, -9], [-10.5, 7.5], [8.5, -7.2], [11.8, 7.3]].map(([dx, dz]) => <MountHole key={`${dx}${dz}`} at={[x + dx, 0.03, dz]} />)}
      <Label text="ARDUINO LEONARDO" position={[x + 2.4, 0.03, -2.8]} size={1.5} color="#ffffff" />
      <Label text="SDA 2  SCL 3" position={[x + 3.6, 0.03, -6.5]} size={0.8} color="#cdeff0" />
      <Label text="POWER" position={[x, 0.03, 6.6]} size={0.8} color="#cdeff0" />
      <Label text="ANALOG IN" position={[x + 8.3, 0.03, 6.6]} size={0.8} color="#cdeff0" />
    </>
  );
}

function TinyParts({ x }: { x: number }) {
  return (
    <>
      <MicroUsb x={x - 4.4} h={1} />
      {/* ATtiny85 SOIC 8 kaki */}
      <Dip at={[x + 3.1, 0, 0]} pins={4} len={2.8} label="T85" />
      <Label text="Digispark" position={[x - 0.2, 0.03, -1.8]} size={0.75} color="#ffffff" />
    </>
  );
}

function D1MiniParts({ x }: { x: number }) {
  return (
    <>
      <MicroUsb x={x - 6.4} h={1} />
      <PushButton at={[x - 4, 0, 1.2]} />
      <Blk at={[x + 3.9, 0.2, 0]} size={[6.8, 0.3, 3.8]} r={0.05} color="#1d3a6b" rough={0.45} />
      <Blk at={[x + 3.1, 0.75, 0]} size={[4.6, 0.9, 3.4]} r={0.08} color="#b4bbc1" metal={0.9} rough={0.35} />
      <Label text="ESP8266" position={[x + 3.1, 1.23, 0]} size={0.95} color="#33383d" />
      {[0, 1, 2, 3, 4].map((i) => <Blk key={i} at={[x + 6.3 + (i % 2 ? 0.2 : -0.15), 0.4, -1.2 + i * 0.6]} size={[1.2, 0.06, 0.22]} r={0.01} color="#d6b25a" metal={1} rough={0.3} shadow={false} />)}
      <Label text="D1 mini" position={[x - 3.6, 0.03, -1.4]} size={0.8} color="#ffffff" />
    </>
  );
}

function BluePillParts({ x }: { x: number }) {
  return (
    <>
      <MicroUsb x={x - 12.4} />
      <PushButton at={[x - 8.6, 0, -1]} cap="#c22a22" />
      {/* STM32F103 (QFP 48 kaki) */}
      <group position={[x - 0.6, 0, 0]} rotation={[0, Math.PI / 4, 0]}>
        <Blk at={[0, 0.3, 0]} size={[2.8, 0.6, 2.8]} r={0.05} color="#16181b" />
        {Array.from({ length: 8 }, (_, i) => [0, 1, 2, 3].map((side) => (
          <group key={`${i}${side}`} rotation={[0, (side * Math.PI) / 2, 0]}>
            <Blk at={[-1.05 + i * 0.3, 0.12, 1.5]} size={[0.14, 0.1, 0.4]} r={0.01} color="#cfd3d6" metal={0.9} shadow={false} />
          </group>
        )))}
      </group>
      <Blk at={[x + 3.6, 0.4, 0]} size={[2.4, 0.8, 1.2]} r={0.35} color="#c7ccd1" metal={0.9} rough={0.25} />
      {/* jumper BOOT */}
      {[-0.9, 0.9].map((dz) => <Blk key={dz} at={[x - 5.6, 0.7, dz]} size={[2, 1.2, 0.9]} r={0.08} color="#e8b512" rough={0.45} />)}
      <PinHeader at={[x + 11.4, 0, 0]} cols={1} rows={3} />
      <Label text="STM32F103" position={[x + 7.4, 0.03, 0]} size={0.95} color="#ffffff" />
    </>
  );
}

/** tampilan tiap papan: warna solder mask, isi, dan letak LED (geser x dari tengah, z) */
const LOOKS: Record<BoardId, { color: string; rough?: number; Parts: (p: { x: number }) => ReactNode; led: [number, number] }> = {
  uno: { color: '#04646e', Parts: UnoParts, led: [-6.2, -5] },
  nano: { color: '#154c9a', Parts: NanoParts, led: [-7, 1] },
  mega: { color: '#04646e', Parts: MegaParts, led: [-6, -1.4] },
  esp32: { color: '#15181d', rough: 0.4, Parts: EspParts, led: [-5.4, 1] },
  esp32c3: { color: '#14161a', rough: 0.4, Parts: C3Parts, led: [2, 1.1] },
  nodemcu: { color: '#17212e', rough: 0.42, Parts: NodeParts, led: [-2.8, 1.2] },
  pico: { color: '#0d6b3d', Parts: PicoParts, led: [-10, 1.4] },
  leonardo: { color: '#04646e', Parts: LeonardoParts, led: [-6.4, -2.6] },
  attiny85: { color: '#14161a', rough: 0.4, Parts: TinyParts, led: [-2, 1.5] },
  d1mini: { color: '#154c9a', Parts: D1MiniParts, led: [-2.6, 1.3] },
  bluepill: { color: '#154c9a', Parts: BluePillParts, led: [6.4, 1.6] },
};

export function ArduinoModel({ board = 'uno', led13 = 0, powered = false }: { board?: BoardId; led13?: number; powered?: boolean }) {
  const spec = BOARDS[board];
  const look = LOOKS[board];
  const { x, z, w, d } = spec.body;
  const lite = useLite();
  return (
    <group position={[0, 0, z]}>
      {/* digabung ulang bila papan atau tingkat grafis berganti */}
      <Baked key={`${board}${lite}`}>
      <mesh geometry={boxGeo(w, 0.6, d, 0.25)} position={[x, -0.3, 0]} receiveShadow castShadow>
        <Pcb color={look.color} rough={look.rough} />
      </mesh>
      <look.Parts x={x} />
      <BoardLeds x={x + look.led[0]} z={look.led[1]} led={led13} powered={powered} />
      {spec.pins.map((pin) => <ArdSocket key={pin.name} {...pin} center={z} />)}
      </Baked>
    </group>
  );
}
