import { RoundedBox } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { InstancedMesh, Object3D } from 'three';
import { allHoles, boardPins, COLS, colX, pinPosition, RAIL_Z, ROW_Z, stripKey } from '../sim/board';
import { BOARDS, type ArdPin, type BoardId } from '../sim/boards';
import { useBoard, useStore } from '../store';
import { Label } from './labels';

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
  const hits = useInstances(HOLES, 0.05);
  const at = (e: ThreeEvent<PointerEvent | MouseEvent>) => HOLES[e.instanceId!];
  return (
    <group>
      <RoundedBox args={[COLS + 2.4, 1.6, 20.2]} radius={0.3} position={[0, -0.8, 0]} receiveShadow>
        <meshStandardMaterial color="#eef0ea" roughness={0.65} />
      </RoundedBox>
      <mesh position={[0, 0.006, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[COLS + 1, 1.3]} />
        <meshStandardMaterial color="#d3d8d0" />
      </mesh>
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
        <boxGeometry args={[0.36, 0.02, 0.36]} />
        <meshStandardMaterial color="#384149" />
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

function ArdSocket({ name, label, x, z, usable, center }: ArdPin & { center: number }) {
  const [over, setOver] = useState(false);
  const id = `ard:${name}`;
  const front = z > center;
  return (
    <group position={[x, 0, z - center]}>
      <mesh position={[0, 0.2, 0]}>
        <boxGeometry args={[1.14, 0.8, 1.1]} />
        <meshStandardMaterial color={over ? '#4a555f' : '#15191d'} roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.61, 0]}>
        <boxGeometry args={[0.42, 0.02, 0.42]} />
        <meshStandardMaterial color="#8d949a" metalness={0.6} />
      </mesh>
      <Label text={label} position={[0, 0.03, front ? -1.3 : 1.3]} size={label.length > 2 ? 0.62 : 0.8} color="#ffffff" />
      {usable && (
        <mesh
          position={[0, 0.7, 0]}
          onPointerMove={(e) => { e.stopPropagation(); setOver(true); useStore.getState().setHover(id); }}
          onPointerOut={() => { setOver(false); useStore.getState().setHover(null); }}
          onClick={(e) => { if (e.delta > 6) return; e.stopPropagation(); useStore.getState().clickHole(id); }}
        >
          <boxGeometry args={[1.18, 0.3, 1.9]} />
          <meshBasicMaterial visible={false} />
        </mesh>
      )}
    </group>
  );
}

function Block({ at, size, color, metal = 0 }: { at: [number, number, number]; size: [number, number, number]; color: string; metal?: number }) {
  return (
    <mesh position={at} castShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} metalness={metal} roughness={metal ? 0.3 : 0.5} />
    </mesh>
  );
}

/** lampu indikator di papan: L (pin LED_BUILTIN) dan ON */
function BoardLeds({ x, z, led, powered }: { x: number; z: number; led: number; powered: boolean }) {
  return (
    <>
      {([['L', 0, led, '#ffb020'], ['ON', 2, powered ? 1 : 0, '#38e06a']] as const).map(([name, dx, level, color]) => (
        <group key={name} position={[x + dx, 0, z]}>
          <mesh position={[0, 0.15, 0]}>
            <boxGeometry args={[0.9, 0.3, 0.55]} />
            <meshStandardMaterial color={level ? color : '#9aa5a0'} emissive={color} emissiveIntensity={level * 2.5} toneMapped={false} />
          </mesh>
          <Label text={name} position={[0, 0.03, 0.9]} size={0.7} color="#ffffff" />
        </group>
      ))}
    </>
  );
}

function UnoParts({ x }: { x: number }) {
  return (
    <>
      {/* USB, colokan daya, mikrokontroler */}
      <Block at={[x - 12.2, 1, -4.8]} size={[5, 2, 4.4]} color="#c3c8cc" metal={0.85} />
      <Block at={[x - 11.8, 1, 5.6]} size={[4.6, 2, 3.4]} color="#191c1f" />
      <Block at={[x + 4, 0.5, 2.6]} size={[11, 1, 2.8]} color="#1b1e21" />
      {Array.from({ length: 14 }, (_, i) =>
        [-1.6, 1.6].map((dz) => <Block key={`${i}${dz}`} at={[x - 0.9 + i * 0.75, 0.2, 2.6 + dz]} size={[0.3, 0.2, 0.55]} color="#cdd2d6" metal={0.8} />))}
      <mesh position={[x - 7.5, 0.7, -7]}>
        <cylinderGeometry args={[0.8, 0.8, 0.6, 20]} />
        <meshStandardMaterial color="#c22a22" />
      </mesh>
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
      <Block at={[x - 11.6, 0.7, 0]} size={[3, 1.4, 3.4]} color="#c3c8cc" metal={0.85} />
      <group position={[x + 2.6, 0.35, 0]} rotation={[0, Math.PI / 4, 0]}>
        <Block at={[0, 0, 0]} size={[3, 0.7, 3]} color="#1b1e21" />
      </group>
      <mesh position={[x + 6.4, 0.4, 0]}>
        <cylinderGeometry args={[0.55, 0.55, 0.5, 16]} />
        <meshStandardMaterial color="#e8ebee" />
      </mesh>
      <Label text="ARDUINO NANO" position={[x - 4.4, 0.03, -1.1]} size={1.2} color="#ffffff" />
    </>
  );
}

function EspParts({ x }: { x: number }) {
  return (
    <>
      <Block at={[x - 11.4, 0.5, 0]} size={[2.4, 1, 3]} color="#c3c8cc" metal={0.85} />
      {[-2, 2].map((z) => <Block key={z} at={[x - 8.6, 0.35, z]} size={[1.2, 0.6, 1.2]} color="#e8ebee" />)}
      {/* modul berselubung logam dengan antena */}
      <Block at={[x + 4.6, 0.35, 0]} size={[7, 0.7, 4.2]} color="#aab1b7" metal={0.7} />
      {[0, 1, 2, 3].map((i) => <Block key={i} at={[x + 8.7 + i * 0.55, 0.06, i % 2 ? 1.4 : -1.4]} size={[0.22, 0.08, 2.4]} color="#d8b45a" metal={0.6} />)}
      <Label text="ESP32" position={[x + 4.6, 0.72, 0]} size={1.8} color="#1b1e21" />
    </>
  );
}

export function ArduinoModel({ board = 'uno', led13 = 0, powered = false }: { board?: BoardId; led13?: number; powered?: boolean }) {
  const spec = BOARDS[board];
  const { x, z, w, d } = spec.body;
  return (
    <group position={[0, 0, z]}>
      <RoundedBox args={[w, 0.6, d]} radius={0.25} position={[x, -0.3, 0]} receiveShadow castShadow>
        <meshStandardMaterial color={board === 'uno' ? '#00747c' : board === 'nano' ? '#1b4f9c' : '#20242b'} roughness={0.45} />
      </RoundedBox>
      {board === 'uno' ? <UnoParts x={x} /> : board === 'nano' ? <NanoParts x={x} /> : <EspParts x={x} />}
      <BoardLeds x={board === 'uno' ? x - 6.2 : board === 'nano' ? x - 7 : x - 5.4} z={board === 'uno' ? -5 : 1} led={led13} powered={powered} />
      {spec.pins.map((pin) => <ArdSocket key={pin.name} {...pin} center={z} />)}
    </group>
  );
}
