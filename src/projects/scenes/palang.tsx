import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { Group } from 'three';
import { add, ard, At, Arduino3D, Box, Cable, Cyl, getProp, Plank, Ultrasonic3D, useAngle, type V3 } from '../kit.js';

const POST: V3 = [-28, 0, -9.5];
const SENSOR: V3 = [POST[0] + 3.1, 15, POST[2]]; // menghadap +x
const PIVOT: V3 = [POST[0] + 3.6, 11, POST[2] + 2.5];
const ARD: V3 = [-6, 0.9, 24];

function Car() {
  const g = useRef<Group>(null);
  useFrame(() => {
    const d = Number(getProp('ultra', 'distance') ?? 50);
    if (g.current) g.current.position.x += (SENSOR[0] + 0.6 + d + 6 - g.current.position.x) * 0.25;
  });
  return (
    <group ref={g} position={[SENSOR[0] + 56, 0.2, -2]}>
      <Box size={[12, 2.6, 6]} at={[0, 2, 0]} color="#d8453a" rough={0.35} />
      <Box size={[6, 2.2, 5.4]} at={[-0.5, 4.2, 0]} color="#9fd2ee" rough={0.2} opacity={0.85} />
      {[-3.8, 3.8].flatMap((x) => [-3, 3].map((z) => <Cyl key={`${x}${z}`} r={1.3} h={1} at={[x, 1.3, z]} rot={[Math.PI / 2, 0, 0]} color="#1c1f23" />))}
    </group>
  );
}

function Barrier() {
  const arm = useRef<Group>(null);
  const angle = useAngle('servo');
  useFrame(() => { if (arm.current) arm.current.rotation.x += (-(angle * Math.PI) / 180 - arm.current.rotation.x) * 0.2; });
  return (
    <group position={PIVOT}>
      <Cyl r={1.2} h={1} rot={[0, 0, Math.PI / 2]} color="#cfd6dc" metal={0.5} />
      <group ref={arm}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Box key={i} size={[0.9, 1.2, 4]} at={[0.6, 0, 3 + i * 4]} color={i % 2 ? '#f4f4f0' : '#d8453a'} />
        ))}
        <Box size={[1.6, 1.6, 3]} at={[0.6, 0, -0.5]} color="#2b2f35" />
      </group>
    </group>
  );
}

export function Scene_palang() {
  const ports = { vcc: add(SENSOR, [-0.6, -1, -1.8]), trig: add(SENSOR, [-0.6, -1, -0.6]), echo: add(SENSOR, [-0.6, -1, 0.6]), gnd: add(SENSOR, [-0.6, -1, 1.8]) };
  const low = (p: V3): V3 => [p[0], 0.6, p[2]];
  return (
    <>
      <Plank w={4} d={4} t={0.01} at={[0, -5, 0]} />
      <At s={0}>
        <Box size={[112, 0.4, 16]} at={[26, 0.2, -2]} color="#4a4f57" rough={0.9} />
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <Box key={i} size={[6, 0.05, 0.8]} at={[-14 + i * 14, 0.43, -2]} color="#f4f4f0" />)}
        <Box size={[6, 1, 6]} at={[POST[0], 0.5, POST[2]]} color="#6b6f76" />
        <Box size={[6, 14, 6]} at={[POST[0], 7, POST[2]]} color="#e8d9b8" rough={0.8} />
        <Car />
      </At>
      <At s={1}>
        <Box size={[2.6, 2.4, 3.2]} at={[POST[0] + 3.9, 10, POST[2] + 2.5]} color="#2a62c9" rough={0.4} />
        <Barrier />
      </At>
      <At s={2}><Ultrasonic3D at={SENSOR} rot={Math.PI / 2} /></At>
      <At s={3}>
        <Plank w={26} d={18} at={[ARD[0], 0, ARD[2]]} />
        <Arduino3D at={[ARD[0], 1.2, ARD[2]]} />
      </At>
      <At s={4}>
        <Cable from={ports.vcc} to={ard('5V', [ARD[0], 1.2, ARD[2]])} via={[low(ports.vcc), [POST[0] + 6, 0.6, POST[2] + 10], [ARD[0] - 8, 0.6, ARD[2] - 6]]} color="#d6342c" r={0.1} />
        <Cable from={ports.trig} to={ard('D6', [ARD[0], 1.2, ARD[2]])} via={[low(ports.trig), [POST[0] + 5, 0.6, POST[2] + 8], [ARD[0] - 5, 0.6, ARD[2] - 8]]} color="#e9a400" r={0.1} />
        <Cable from={ports.echo} to={ard('D7', [ARD[0], 1.2, ARD[2]])} via={[low(ports.echo), [POST[0] + 4, 0.6, POST[2] + 9], [ARD[0] - 3, 0.6, ARD[2] - 8]]} color="#1f6fd1" r={0.1} />
        <Cable from={ports.gnd} to={ard('GND3', [ARD[0], 1.2, ARD[2]])} via={[low(ports.gnd), [POST[0] + 7, 0.6, POST[2] + 10], [ARD[0] - 1, 0.6, ARD[2] - 8]]} color="#1f252b" r={0.1} />
        <Cable from={[PIVOT[0] + 0.5, 9.2, PIVOT[2] + 1.6]} to={ard('D9', [ARD[0], 1.2, ARD[2]])} via={[[POST[0] + 8, 0.6, POST[2] + 8], [ARD[0] - 4, 0.6, ARD[2] - 8]]} color="#e9a400" r={0.1} />
      </At>
      <At s={5}>
        <Cable from={add([ARD[0], 1.2, ARD[2]], [-3.8, 1.3, 0])} to={[ARD[0] - 16, 0.4, ARD[2] + 6]} via={[[ARD[0] - 8, 0.4, ARD[2] + 3]]} color="#2a2f35" r={0.2} />
      </At>
    </>
  );
}
