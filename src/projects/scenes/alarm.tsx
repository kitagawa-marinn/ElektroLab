import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { Group } from 'three';
import { add, ard, At, Arduino3D, Box, Buzzer3D, Cable, Cyl, getProp, Ldr3D, Plank, type V3 } from '../kit.js';

const W = 22, H = 28, D = 14;
const CAB: V3 = [-12, 0, -2];
const ARD: V3 = [18, 1.2, 8];
const PERF: V3 = [12, 1.2, -10];
const BUZ: V3 = [26, 1.2, -8];
const LDR: V3 = [CAB[0] - 4, H - 1.4, CAB[2] + 1];

function Door() {
  const g = useRef<Group>(null);
  useFrame(() => {
    const light = Number(getProp('ldr', 'light') ?? 0.05);
    const target = -Math.max(0, light - 0.05) * 1.15 * 1.9; // rad, membuka ke arah penonton
    if (g.current) g.current.rotation.y += (target - g.current.rotation.y) * 0.18;
  });
  return (
    <group ref={g} position={[CAB[0] - W / 2, 0, CAB[2] + D / 2]}>
      <Box size={[W, H, 0.8]} at={[W / 2, H / 2 + 0.6, 0.4]} color="#8a5a2b" rough={0.7} />
      <Cyl r={0.7} h={0.6} at={[W - 2, H / 2, 1]} rot={[Math.PI / 2, 0, 0]} color="#d7b45a" metal={0.7} />
    </group>
  );
}

export function Scene_alarm() {
  const perf = (k: number): V3 => add(PERF, [-2 + k * 2, 0.7, 0.5]);
  const ldrL: V3 = add(LDR, [-0.25, 0, 0]);
  const ldrR: V3 = add(LDR, [0.25, 0, 0]);
  return (
    <>
      <At s={0}>
        <Plank w={64} d={40} at={[8, 0, 0]} />
        <Box size={[W, 1, D]} at={[CAB[0], 1.1, CAB[2]]} color="#6d4521" />
        <Box size={[W, H, 1]} at={[CAB[0], H / 2 + 0.6, CAB[2] - D / 2 + 0.5]} color="#6d4521" />
        <Box size={[1, H, D]} at={[CAB[0] - W / 2 + 0.5, H / 2 + 0.6, CAB[2]]} color="#7a4f26" />
        <Box size={[1, H, D]} at={[CAB[0] + W / 2 - 0.5, H / 2 + 0.6, CAB[2]]} color="#7a4f26" />
        <Box size={[W, 1, D]} at={[CAB[0], H + 0.6, CAB[2]]} color="#7a4f26" />
        <Box size={[W - 2, 0.6, D - 1]} at={[CAB[0], 11, CAB[2]]} color="#9a6a38" />
        <Box size={[5, 4, 4]} at={[CAB[0] + 4, 13.3, CAB[2]]} color="#d9b34a" rough={0.3} />
      </At>
      <At s={1}><Door /></At>
      <At s={2}><Ldr3D at={LDR} /></At>
      <At s={3}>
        <Arduino3D at={ARD} />
        <group position={PERF}>
          <Box size={[8, 0.4, 4]} at={[0, 0.2, 0]} color="#e3ddd0" />
          <Cyl r={0.3} h={2.2} at={[0, 0.8, 0.5]} rot={[0, 0, Math.PI / 2]} color="#d9b98c" />
        </group>
        <Buzzer3D id="z1" at={BUZ} />
      </At>
      <At s={4}>
        <Cable from={ldrL} to={ard('5V', ARD)} color="#d6342c" r={0.1} lift={3} via={[[CAB[0] + 8, H - 3, CAB[2] - 3], [CAB[0] + 12, 1.5, CAB[2] + 2]]} />
        <Cable from={ldrR} to={ard('A0', ARD)} color="#1f6fd1" r={0.1} lift={3} via={[[CAB[0] + 7, H - 3.5, CAB[2] - 3.5], [CAB[0] + 11, 1.5, CAB[2] + 4]]} />
        <Cable from={ldrR} to={perf(0)} color="#1f6fd1" r={0.1} lift={3} via={[[CAB[0] + 6, H - 3.4, CAB[2] - 4], [CAB[0] + 10, 1.5, CAB[2] - 6]]} />
        <Cable from={perf(2)} to={ard('GND1', ARD)} color="#1f252b" r={0.1} lift={3} />
        <Cable from={add(BUZ, [-0.4, 1, 0])} to={ard('D8', ARD)} color="#e9a400" r={0.1} lift={3} />
        <Cable from={add(BUZ, [0.4, 1, 0])} to={ard('GND3', ARD)} color="#1f252b" r={0.1} lift={3} />
      </At>
      <At s={5}>
        <Cable from={add(ARD, [-3.8, 1.3, 0])} to={[ARD[0] - 3, 0.5, ARD[2] + 16]} via={[[ARD[0] - 4, 0.5, ARD[2] + 8]]} color="#2a2f35" r={0.2} />
      </At>
    </>
  );
}
