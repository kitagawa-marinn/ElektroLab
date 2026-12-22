import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { Group } from 'three';
import { add, ard, At, Arduino3D, Box, Cable, Cyl, Ball, Led3D, Pir3D, Plank, getProp, useLevel, type V3 } from '../kit.js';

const WALL_Z = -12;
const PIR: V3 = [-14, 14, WALL_Z + 1.2];
const LAMP: V3 = [10, 22, WALL_Z + 3];
const ARD: V3 = [4, 1.2, -4];

function Person() {
  const g = useRef<Group>(null);
  useFrame((_, dt) => {
    const near = Boolean(getProp('pir', 'motion'));
    const target = near ? -4 : 46;
    if (g.current) {
      const x = g.current.position.x;
      g.current.position.x += (target - x) * Math.min(1, dt * 1.6);
      g.current.position.y = Math.abs(Math.sin(x * 0.9)) * 0.35;
    }
  });
  return (
    <group ref={g} position={[46, 0, 2]}>
      <Cyl r={1.6} h={9} at={[0, 8.5, 0]} color="#2a62c9" />
      <Ball r={1.6} at={[0, 14.2, 0]} color="#e0b48c" />
      <Cyl r={0.7} h={7.5} at={[-0.9, 3.7, 0]} color="#2b2f35" />
      <Cyl r={0.7} h={7.5} at={[0.9, 3.7, 0]} color="#2b2f35" />
    </group>
  );
}

function Glow() {
  const level = useLevel('l1');
  return <pointLight position={[LAMP[0], LAMP[1] - 1, LAMP[2] + 4]} color="#ffd36b" intensity={level * 900} distance={90} decay={1.6} />;
}

export function Scene_lorong() {
  const pins = { vcc: add(PIR, [-1.4, 0.2, 1.4]), out: add(PIR, [0, 0.2, 1.4]), gnd: add(PIR, [1.4, 0.2, 1.4]) };
  return (
    <>
      <At s={0}>
        <Plank w={96} d={34} at={[0, 0, 0]} />
        <Box size={[96, 34, 1.4]} at={[0, 17.6, WALL_Z - 0.7]} color="#e6dfd0" rough={0.9} />
        <Box size={[96, 1.6, 1.8]} at={[0, 1.4, WALL_Z + 0.2]} color="#9aa0a6" />
      </At>
      <At s={1}>
        <group position={PIR} rotation={[Math.PI / 2, 0, 0]}><Pir3D /></group>
      </At>
      <At s={2}>
        <Box size={[3.4, 2.2, 3]} at={[LAMP[0], LAMP[1], WALL_Z + 1.5]} color="#4b5563" />
        <Led3D id="l1" color="#ffd36b" at={[LAMP[0], LAMP[1] - 0.6, LAMP[2] - 0.8]} size={3} />
        <Glow />
      </At>
      <At s={3}>
        <Arduino3D at={ARD} />
        <Box size={[7, 0.5, 3.5]} at={[-12, 0.9, -3]} color="#e3ddd0" />
      </At>
      <At s={4}>
        <Cable from={pins.vcc} to={ard('5V', ARD)} color="#d6342c" r={0.1} lift={1.5} via={[[-14, 12.5, WALL_Z + 2.4], [-12, 2, -7]]} />
        <Cable from={pins.out} to={ard('D2', ARD)} color="#1f6fd1" r={0.1} lift={1.5} via={[[-12.5, 12.3, WALL_Z + 2.3], [-9, 2, -8]]} />
        <Cable from={pins.gnd} to={ard('GND1', ARD)} color="#1f252b" r={0.1} lift={1.5} via={[[-11, 12.3, WALL_Z + 2.2], [-6, 2, -8]]} />
        <Cable from={add(LAMP, [-0.3, -0.8, -0.8])} to={ard('D8', ARD)} color="#e9a400" r={0.1} lift={1.5} via={[[LAMP[0] + 1, 12, WALL_Z + 2.4], [10, 2, -8]]} />
        <Cable from={add(LAMP, [0.3, -0.8, -0.8])} to={ard('GND3', ARD)} color="#1f252b" r={0.1} lift={1.5} via={[[LAMP[0] + 2, 12, WALL_Z + 2.6], [12, 2, -8]]} />
      </At>
      <At s={5}>
        <Cable from={add(ARD, [-3.8, 1.3, 0])} to={[ARD[0] - 8, 0.5, ARD[2] + 14]} via={[[ARD[0] - 4, 0.5, ARD[2] + 6]]} color="#2a2f35" r={0.2} />
        <Person />
      </At>
    </>
  );
}
