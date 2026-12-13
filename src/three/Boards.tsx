import { RoundedBox } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { InstancedMesh, Object3D } from 'three';
import { allHoles, ARD, ARD_PINS, COLS, colX, pinPosition, RAIL_Z, ROW_Z, stripKey } from '../sim/board';
import { useStore } from '../store';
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
  const group = useMemo(() => {
    if (!hover) return [];
    const key = stripKey(hover);
    const ids = [...HOLES, ...ARD_PINS.filter((p) => p.usable).map((p) => `ard:${p.name}`)];
    return ids.filter((id) => stripKey(id) === key);
  }, [hover]);
  return (
    <>
      {group.map((id) => {
        const [x, y, z] = pinPosition(id);
        return (
          <mesh key={id} position={[x, y + 0.08, z]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
            <ringGeometry args={[0.26, id === hover ? 0.55 : 0.4, 24]} />
            <meshBasicMaterial color={id === hover ? '#f08c00' : '#12a150'} toneMapped={false} />
          </mesh>
        );
      })}
      {pending.map((id) => {
        const [x, y, z] = pinPosition(id);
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

function ArdSocket({ name, label, x, z, usable }: (typeof ARD_PINS)[number]) {
  const [over, setOver] = useState(false);
  const id = `ard:${name}`;
  const front = z > ARD.z;
  return (
    <group position={[x, 0, z - ARD.z]}>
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

export function ArduinoModel({ led13 = 0, powered = false }: { led13?: number; powered?: boolean }) {
  return (
    <group position={[0, 0, ARD.z]}>
      <RoundedBox args={[ARD.w, 0.6, ARD.d]} radius={0.25} position={[ARD.x, -0.3, 0]} receiveShadow castShadow>
        <meshStandardMaterial color="#00747c" roughness={0.45} />
      </RoundedBox>
      {/* USB, colokan daya, mikrokontroler */}
      <mesh position={[ARD.x - 12.2, 1, -4.8]} castShadow>
        <boxGeometry args={[5, 2, 4.4]} />
        <meshStandardMaterial color="#c3c8cc" metalness={0.85} roughness={0.3} />
      </mesh>
      <mesh position={[ARD.x - 11.8, 1, 5.6]} castShadow>
        <boxGeometry args={[4.6, 2, 3.4]} />
        <meshStandardMaterial color="#191c1f" roughness={0.6} />
      </mesh>
      <mesh position={[ARD.x + 4, 0.5, 2.6]} castShadow>
        <boxGeometry args={[11, 1, 2.8]} />
        <meshStandardMaterial color="#1b1e21" roughness={0.4} />
      </mesh>
      {Array.from({ length: 14 }, (_, i) =>
        [-1.6, 1.6].map((dz) => (
          <mesh key={`${i}${dz}`} position={[ARD.x - 0.9 + i * 0.75, 0.2, 2.6 + dz]}>
            <boxGeometry args={[0.3, 0.2, 0.55]} />
            <meshStandardMaterial color="#cdd2d6" metalness={0.8} roughness={0.3} />
          </mesh>
        )))}
      <mesh position={[ARD.x - 7.5, 0.7, -7]}>
        <cylinderGeometry args={[0.8, 0.8, 0.6, 20]} />
        <meshStandardMaterial color="#c22a22" />
      </mesh>
      <Label text="ARDUINO  UNO" position={[ARD.x + 1.5, 0.03, -2.4]} size={2} color="#ffffff" />
      <Label text="DIGITAL (PWM ~ 3 5 6 9 10 11)" position={[ARD.x + 4, 0.03, -6.5]} size={0.8} color="#cdeff0" />
      <Label text="POWER" position={[ARD.x + 0, 0.03, 6.6]} size={0.8} color="#cdeff0" />
      <Label text="ANALOG IN" position={[ARD.x + 8.3, 0.03, 6.6]} size={0.8} color="#cdeff0" />
      {([['L', -3.2, led13, '#ffb020'], ['ON', -1.2, powered ? 1 : 0, '#38e06a']] as const).map(([name, dx, level, color]) => (
        <group key={name} position={[ARD.x + dx - 3, 0, -5]}>
          <mesh position={[0, 0.15, 0]}>
            <boxGeometry args={[0.9, 0.3, 0.55]} />
            <meshStandardMaterial color={level ? color : '#9aa5a0'} emissive={color} emissiveIntensity={level * 2.5} toneMapped={false} />
          </mesh>
          <Label text={name} position={[0, 0.03, 0.9]} size={0.7} color="#ffffff" />
        </group>
      ))}
      {ARD_PINS.map((p) => <ArdSocket key={p.name} {...p} />)}
    </group>
  );
}
