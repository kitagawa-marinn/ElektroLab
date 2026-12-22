import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { Color, type Group, type Mesh, type MeshStandardMaterial } from 'three';
import { add, ard, At, Arduino3D, Ball, Box, Cable, Cyl, Dht3D, getProp, Lcd3D, Plank, type V3 } from '../kit.js';

const BOX: V3 = [0, 18, 0];
const ARD: V3 = [22, 1.2, 8];
const DHT: V3 = [-13.5, 11, 0];
const WHITE = new Color('#ffffff'), STORM = new Color('#7d8794');

function Sky() {
  const sun = useRef<Group>(null);
  const clouds = useRef<Group>(null);
  useFrame(() => {
    const t = Number(getProp('dht', 'temperature') ?? 28), h = Number(getProp('dht', 'humidity') ?? 60);
    sun.current?.scale.setScalar(0.5 + (t / 50) * 1.1);
    const hum = (h - 20) / 70;
    clouds.current?.children.forEach((c, i) => {
      const m = c as Mesh;
      (m.material as MeshStandardMaterial).color.copy(WHITE).lerp(STORM, hum);
      m.scale.setScalar(0.5 + hum * 0.9 + i * 0.1);
    });
  });
  return (
    <>
      <group ref={sun} position={[-22, 30, -18]}>
        <Ball r={5} color="#ffd54a" emissive="#ffb300" glow={1.4} />
      </group>
      <group ref={clouds} position={[22, 30, -18]}>
        {[[-4, 0], [0, 1.5], [4, 0]].map(([x, y]) => (
          <mesh key={x} position={[x, y, 0]} castShadow><sphereGeometry args={[3.4, 20, 14]} /><meshStandardMaterial color="#ffffff" roughness={0.9} /></mesh>
        ))}
      </group>
    </>
  );
}

export function Scene_cuaca() {
  const lcdAt: V3 = [BOX[0], BOX[1] + 0.5, BOX[2] + 4.7];
  const dhtPin = (k: number): V3 => add(DHT, [-0.5 + k * 0.5, -1.3, 0]);
  const lcdPin = (k: number): V3 => add(lcdAt, [-4.5 + k * 3, -3, 0.2]);
  return (
    <>
      <At s={0}>
        <Plank w={62} d={40} at={[4, 0, 0]} />
        <Cyl r={1.4} h={10} at={[0, 6.2, 0]} color="#8b6a43" rough={0.9} />
        <Sky />
      </At>
      <At s={1}>
        <Box size={[26, 14, 9]} at={BOX} color="#f4f4ee" rough={0.6} />
        <Box size={[27, 1, 10]} at={[BOX[0], BOX[1] + 7.4, BOX[2]]} color="#d94b3d" rough={0.6} />
        {[-6, -3, 0, 3, 6].map((x) => <Box key={x} size={[0.6, 0.12, 0.2]} at={[x + 10, BOX[1] - 4.5, BOX[2] + 4.55]} color="#cfcfc6" />)}
        <group position={lcdAt} scale={1.75}><Lcd3D id="lcd" /></group>
      </At>
      <At s={2}>
        <Box size={[8, 0.5, 8]} at={[DHT[0], DHT[1] + 3.4, DHT[2]]} color="#d94b3d" />
        <Box size={[0.4, 3, 0.4]} at={[DHT[0] + 3.4, DHT[1] + 1.9, DHT[2]]} color="#d94b3d" />
        <Dht3D at={[DHT[0], DHT[1] - 0.6, DHT[2]]} />
      </At>
      <At s={3}><Arduino3D at={ARD} /></At>
      <At s={4}>
        {(['5V', 'D2', 'GND1'] as const).map((p, k) => (
          <Cable key={p} from={dhtPin(k)} to={ard(p, ARD)} color={['#d6342c', '#e9a400', '#1f252b'][k]} r={0.1} lift={2.5}
            via={[add(dhtPin(k), [0, -2, 2 + k * 0.5]), [DHT[0] + 5, 2, 8 + k], [ARD[0] - 6, 2, 12]]} />
        ))}
        {(['GND2', '5V', 'A4', 'A5'] as const).map((p, k) => (
          <Cable key={p + k} from={lcdPin(k)} to={ard(p === '5V' ? '5V' : p, ARD)} color={['#1f252b', '#d6342c', '#1f6fd1', '#2b8a3e'][k]} r={0.1} lift={3}
            via={[add(lcdPin(k), [0, -1, 1.5]), [BOX[0] + 12, 8, 7], [ARD[0] - 4, 3, 12]]} />
        ))}
      </At>
      <At s={5}>
        <Cable from={add(ARD, [-3.8, 1.3, 0])} to={[ARD[0] - 14, 1.4, ARD[2] + 14]} via={[[ARD[0] - 8, 1.4, ARD[2] + 5]]} color="#2a2f35" r={0.2} />
      </At>
    </>
  );
}
