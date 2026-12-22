import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import type { Group } from 'three';
import { add, ard, At, Arduino3D, Battery3D, BATT, Box, Cable, Cyl, Dht3D, getProp, Plank, setProps, useEvery, useRunning, useVolt, type V3 } from '../kit.js';

const FAN: V3 = [-16, 1.2, -2];
const HEAD: V3 = [FAN[0], 17, FAN[2] + 1];
const ARD: V3 = [16, 1.2, 8];
const PERF: V3 = [4, 1.2, -9];
const BAT: V3 = [28, 1.2, -8];
const DHT: V3 = [-2, 1.5, 9];
const START_TEMP = 33;

function Blades() {
  const g = useRef<Group>(null);
  const volts = useVolt('motor');
  const speed = useRef(0);
  useFrame((_, dt) => {
    speed.current += ((volts > 2 ? 24 : 0) - speed.current) * Math.min(1, dt * 3);
    if (g.current) g.current.rotation.z -= speed.current * dt;
  });
  return (
    <group ref={g} position={[0, 0, 3.3]}>
      <Cyl r={1.1} h={1.2} rot={[Math.PI / 2, 0, 0]} color="#2b2f35" />
      {[0, 1, 2, 3].map((i) => (
        <group key={i} rotation={[0, 0, (i * Math.PI) / 2]}>
          <Box size={[0.9, 6, 0.25]} at={[0, 3.8, 0]} rot={[0.5, 0, 0]} color="#4aa3df" rough={0.4} />
        </group>
      ))}
    </group>
  );
}

function Guard() {
  return (
    <group position={[0, 0, 3.3]}>
      <mesh castShadow><torusGeometry args={[7.6, 0.18, 8, 48]} /><meshStandardMaterial color="#8b9096" metalness={0.7} roughness={0.35} /></mesh>
      {[0, 1, 2, 3, 4, 5].map((i) => <Box key={i} size={[15.2, 0.14, 0.14]} rot={[0, 0, (i * Math.PI) / 6]} color="#8b9096" metal={0.7} />)}
    </group>
  );
}

function World() {
  const running = useRunning();
  useEffect(() => { if (!running) setProps('dht', { temperature: START_TEMP }); }, [running]);
  // suhu turun pelan saat kipas berputar dan naik pelan saat mati
  const volts = useVolt('motor');
  useEvery(0.4, () => {
    const t = Number(getProp('dht', 'temperature') ?? START_TEMP);
    const next = volts > 2 ? Math.max(24, t - 1) : Math.min(34, t + 0.5);
    if (next !== t) setProps('dht', { temperature: next });
  });
  return null;
}

export function Scene_kipas() {
  const dhtPin = (k: number): V3 => add(DHT, [-0.5 + k * 0.5, -0.4, 0]);
  const perf = (k: number): V3 => add(PERF, [-3 + k * 1.5, 0.9, 1.2]);
  return (
    <>
      <World />
      <At s={0}>
        <Plank w={74} d={44} at={[6, 0, -1]} />
        <Cyl r={5} h={1.4} at={[FAN[0], 1.9, FAN[2]]} color="#4b5563" />
        <Cyl r={0.9} h={14} at={[FAN[0], 8.9, FAN[2]]} color="#8b9096" metal={0.6} />
      </At>
      <At s={1}>
        <group position={HEAD}>
          <Cyl r={2.6} h={5} at={[0, 0, 0]} rot={[Math.PI / 2, 0, 0]} color="#3b4a5a" metal={0.4} />
          <Blades />
          <Guard />
        </group>
      </At>
      <At s={2}><Dht3D at={DHT} /></At>
      <At s={3}>
        <Arduino3D at={ARD} />
        <group position={PERF}>
          <Box size={[9, 0.4, 5.5]} at={[0, 0.2, 0]} color="#1d7a46" />
          <Cyl r={0.7} h={1.2} at={[-2.4, 0.9, 0]} color="#16181c" />
          <Cyl r={0.35} h={2.2} at={[0.4, 0.8, 0.8]} rot={[0, 0, Math.PI / 2]} color="#d9b98c" />
          <Cyl r={0.3} h={1.8} at={[2.6, 0.8, -0.6]} rot={[0, 0, Math.PI / 2]} color="#16181c" />
        </group>
        <Battery3D at={BAT} rot={0.3} />
      </At>
      <At s={4}>
        {(['5V', 'D2', 'GND1'] as const).map((p, k) => (
          <Cable key={p} from={dhtPin(k)} to={ard(p, ARD)} color={['#d6342c', '#e9a400', '#1f252b'][k]} r={0.1} lift={2} via={[add(dhtPin(k), [0, -0.6, 1 + k * 0.5]), [ARD[0] - 8, 1.5, ARD[2] + 5]]} />
        ))}
        <Cable from={ard('D9', ARD)} to={perf(0)} color="#1f6fd1" r={0.1} lift={4} />
        <Cable from={ard('GND3', ARD)} to={perf(1)} color="#1f252b" r={0.1} lift={4} />
        <Cable from={add(BAT, BATT.plus)} to={perf(2)} color="#d6342c" r={0.1} lift={3} />
        <Cable from={add(BAT, BATT.minus)} to={perf(1)} color="#1f252b" r={0.1} lift={5} />
        <Cable from={perf(0)} to={[HEAD[0] - 0.8, HEAD[1] - 1, HEAD[2] - 3]} color="#d6342c" r={0.12} lift={1}
          via={[[PERF[0] - 8, 1.5, PERF[2]], [FAN[0] - 1.5, 2, FAN[2] - 2], [FAN[0] - 1.5, 15, FAN[2] - 2.5]]} />
        <Cable from={perf(2)} to={[HEAD[0] + 0.8, HEAD[1] - 1, HEAD[2] - 3]} color="#1f252b" r={0.12} lift={1}
          via={[[PERF[0] - 7, 1.5, PERF[2] - 1], [FAN[0] + 1.5, 2, FAN[2] - 2.5], [FAN[0] + 1.5, 15, FAN[2] - 2.5]]} />
      </At>
      <At s={5}>
        <Cable from={add(ARD, [-3.8, 1.3, 0])} to={[ARD[0] - 14, 1.4, ARD[2] + 14]} via={[[ARD[0] - 8, 1.4, ARD[2] + 5]]} color="#2a2f35" r={0.2} />
      </At>
    </>
  );
}
