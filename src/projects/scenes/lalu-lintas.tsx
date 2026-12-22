import { useEffect } from 'react';
import { At, Arduino3D, Box, Cable, Cyl, Led3D, Plank, live, useRunning, useWorld, ard, type V3 } from '../kit.js';
import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { Group } from 'three';

const POLE: V3 = [9, 0, -9.5];
const ARD: V3 = [-20, 1.2, 26];
const STOP = 8; // garis berhenti (x)
const START = [34, 56];
const cars = { x: [...START] };

const lampOn = (id: string) => (live().readings.get(id)?.i ?? 0) * 1000 > 1;

function Car({ i, color }: { i: number; color: string }) {
  const g = useRef<Group>(null);
  useFrame(() => { if (g.current) g.current.position.x = cars.x[i]; });
  return (
    <group ref={g} position={[START[i], 0.3, 3.5]} rotation={[0, Math.PI, 0]}>
      <Box size={[10, 2.4, 5]} at={[0, 1.9, 0]} color={color} rough={0.35} />
      <Box size={[5, 2, 4.5]} at={[0.5, 4, 0]} color="#9fd2ee" opacity={0.85} rough={0.2} />
      {[-3.2, 3.2].flatMap((x) => [-2.6, 2.6].map((z) => <Cyl key={`${x}${z}`} r={1.2} h={0.9} at={[x, 1.2, z]} rot={[Math.PI / 2, 0, 0]} color="#1c1f23" />))}
    </group>
  );
}

function World() {
  const running = useRunning();
  useEffect(() => { if (!running) cars.x = [...START]; }, [running]);
  useWorld((dt) => {
    const green = lampOn('l3');
    cars.x = cars.x.map((x, i) => {
      const ahead = i > 0 ? cars.x[i - 1] : null; // mobil di depan (x lebih kecil)
      let next = x - 14 * dt;
      // sebelum garis berhenti, mobil menunggu bila lampu tidak hijau
      const front = x - 5;
      if (!green && front > STOP && front - 14 * dt < STOP + 0.2) next = x;
      if (ahead !== null && x - ahead < 13) next = x;
      return next < -46 ? 58 : next;
    });
  });
  return null;
}

export function Scene_lalu_lintas() {
  const poleTop = 20;
  const lamp = (y: number, id: string, color: string) => <Led3D key={id} id={id} color={color} at={[0, 0, 0]} size={1.5} />;
  void lamp;
  const face: V3 = [POLE[0] + 2.1, 0, POLE[2]];
  const lampAt = (y: number): V3 => [face[0], y, face[2]];
  return (
    <>
      <World />
      <At s={0}>
        <Plank w={90} d={64} at={[8, 0, 2]} />
        <Box size={[88, 0.3, 14]} at={[8, 1.35, 3.5]} color="#3d4249" rough={0.9} />
        <Box size={[14, 0.3, 62]} at={[8, 1.38, 2]} color="#3d4249" rough={0.9} />
        {[-28, -14, 28, 42].map((x) => <Box key={x} size={[6, 0.05, 0.7]} at={[x, 1.55, 3.5]} color="#f4f4f0" />)}
        {[-18, 24].map((z) => <Box key={z} size={[0.7, 0.05, 6]} at={[8, 1.56, z]} color="#f4f4f0" />)}
        <Box size={[1.2, 0.06, 14]} at={[STOP, 1.56, 3.5]} color="#f4f4f0" />
        {[[-26, -22], [42, -22], [42, 28]].map(([x, z]) => <Box key={`${x}${z}`} size={[32, 0.8, 18]} at={[x - 6, 1.6, z]} color="#7bb26a" rough={1} />)}
        <Car i={0} color="#d8453a" />
        <Car i={1} color="#2a62c9" />
      </At>
      <At s={1}>
        <Cyl r={0.6} h={20} at={[POLE[0], 11.2, POLE[2]]} color="#8b9096" metal={0.6} />
        <Box size={[4, 12, 4]} at={[POLE[0], poleTop + 4, POLE[2]]} color="#16181c" rough={0.5} />
        <Box size={[0.4, 12.4, 4.4]} at={[POLE[0] + 2.1, poleTop + 4, POLE[2]]} color="#0e0f12" />
      </At>
      <At s={2}>
        <group rotation={[0, 0, -Math.PI / 2]} position={[0, 0, 0]}>
          {/* grup diputar supaya LED menghadap +x; koordinat dalam grup: x' = y, y' = -x */}
          <group position={[-(poleTop + 4 + 4), POLE[0] + 2.3, POLE[2]]}>
            <Led3D id="l1" color="#ff3b30" at={[0, 0, 0]} size={2.2} />
          </group>
          <group position={[-(poleTop + 4), POLE[0] + 2.3, POLE[2]]}>
            <Led3D id="l2" color="#ffc400" at={[0, 0, 0]} size={2.2} />
          </group>
          <group position={[-(poleTop + 4 - 4), POLE[0] + 2.3, POLE[2]]}>
            <Led3D id="l3" color="#22e05a" at={[0, 0, 0]} size={2.2} />
          </group>
        </group>
        {[8, 4, 0].map((dy) => <Cyl key={dy} r={0.35} h={1.8} at={[POLE[0] - 1.2, poleTop + 4 + 4 - dy, POLE[2]]} rot={[0, 0, Math.PI / 2]} color="#d9b98c" />)}
      </At>
      <At s={3}>
        <Plank w={26} d={18} at={[ARD[0], 0, ARD[2]]} />
        <Arduino3D at={ARD} />
      </At>
      <At s={4}>
        {([['D10', 8, '#d6342c'], ['D9', 4, '#e9a400'], ['D8', 0, '#2b8a3e']] as const).map(([pin, dy, color], k) => (
          <Cable key={pin} from={[POLE[0] - 1.8, poleTop + 8 - dy, POLE[2]]} to={ard(pin, ARD)} color={color}
            via={[[POLE[0] - 2.2, 4, POLE[2] + 3 + k], [POLE[0] - 12, 1.9, POLE[2] + 20], [ARD[0] + 6, 1.9, ARD[2] - 8]]} r={0.1} />
        ))}
        <Cable from={[POLE[0] - 2.3, poleTop + 4, POLE[2]]} to={ard('GND3', ARD)} color="#1f252b"
          via={[[POLE[0] - 2.6, 4, POLE[2] + 3.5], [POLE[0] - 13, 1.9, POLE[2] + 21], [ARD[0] + 8, 1.9, ARD[2] - 8]]} r={0.1} />
      </At>
      <At s={5}>
        <Cable from={[ARD[0] - 3.8, ARD[1] + 1.3, ARD[2]]} to={[ARD[0] - 17, 1.4, ARD[2] + 6]} via={[[ARD[0] - 9, 1.4, ARD[2] + 3]]} color="#2a2f35" r={0.2} />
      </At>
    </>
  );
}
