import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { Group, Mesh, MeshStandardMaterial, PointLight } from 'three';
import { add, ard, At, Arduino3D, Ball, Box, Cable, Cyl, getProp, live, Plank, type V3 } from '../kit.js';

const LAMP: V3 = [-12, 0, 0];
const ARD: V3 = [22, 1.2, 8];
const PANEL: V3 = [10, 0, -10];

function Shade() {
  const mesh = useRef<Mesh>(null);
  const light = useRef<PointLight>(null);
  useFrame(() => {
    const ch = live().readings.get('led')?.channels ?? [0, 0, 0];
    const lv = ch.map((c) => Math.min(1, Math.sqrt(Math.max(0, c) / 0.012)));
    const glow = Math.max(...lv);
    const mat = mesh.current?.material as MeshStandardMaterial | undefined;
    if (!mat) return;
    if (glow > 0.02) {
      const rgb = lv.map((v) => v / glow);
      mat.color.setRGB(rgb[0], rgb[1], rgb[2]); mat.emissive.setRGB(rgb[0], rgb[1], rgb[2]);
      mat.emissiveIntensity = glow * 1.6;
      if (light.current) { light.current.color.setRGB(rgb[0], rgb[1], rgb[2]); light.current.intensity = glow * 700; }
    } else {
      mat.color.set('#e9edf0'); mat.emissive.set('#000000'); mat.emissiveIntensity = 0;
      if (light.current) light.current.intensity = 0;
    }
  });
  return (
    <group position={[0, 14, 0]}>
      <mesh ref={mesh} castShadow><sphereGeometry args={[7, 32, 24]} /><meshStandardMaterial color="#e9edf0" transparent opacity={0.88} roughness={0.25} toneMapped={false} /></mesh>
      <pointLight ref={light} intensity={0} distance={80} decay={1.5} />
    </group>
  );
}

function Knob({ id, color, x }: { id: string; color: string; x: number }) {
  const g = useRef<Group>(null);
  useFrame(() => { if (g.current) g.current.rotation.y = -Number(getProp(id, 'pos') ?? 0.5) * 4.7 + 2.35; });
  return (
    <group position={[x, 4.6, 0]}>
      <Cyl r={1.9} h={0.8} color="#2b2f35" />
      <group ref={g} position={[0, 1, 0]}>
        <Cyl r={1.4} h={1.6} color={color} rough={0.4} />
        <Box size={[0.3, 0.2, 1.3]} at={[0, 0.9, 0.5]} color="#fff" />
      </group>
    </group>
  );
}

export function Scene_rgb() {
  const knob = (k: number): V3 => add(PANEL, [-4 + k * 4, 4, 2]);
  return (
    <>
      <At s={0}>
        <Plank w={70} d={36} at={[6, 0, 0]} />
        <Cyl r={5} h={1.8} at={[LAMP[0], 1.8, LAMP[2]]} color="#2b2f35" />
        <Cyl r={0.9} h={5.5} at={[LAMP[0], 5.5, LAMP[2]]} color="#8b9096" metal={0.6} />
      </At>
      <At s={1}>
        <group position={LAMP}>
          <Cyl r={0.9} h={1.4} at={[0, 8.9, 0]} color="#e8ebee" />
          <Shade />
        </group>
      </At>
      <At s={2}>
        <group position={PANEL}>
          <Box size={[16, 4, 7]} at={[0, 2.8, 0]} color="#394150" />
          <Knob id="potr" color="#d6342c" x={-4} />
          <Knob id="potg" color="#2b9a47" x={0} />
          <Knob id="potb" color="#2a62c9" x={4} />
        </group>
      </At>
      <At s={3}><Arduino3D at={ARD} /></At>
      <At s={4}>
        {(['A0', 'A1', 'A2'] as const).map((p, k) => (
          <Cable key={p} from={knob(k)} to={ard(p, ARD)} color={['#d6342c', '#2b9a47', '#1f6fd1'][k]} r={0.1} lift={3}
            via={[add(knob(k), [0, -2, 3.5]), [PANEL[0] + 9, 1.5, PANEL[2] + 5 + k]]} />
        ))}
        {(['D9', 'D10', 'D11'] as const).map((p, k) => (
          <Cable key={p} from={add(LAMP, [-0.3 + k * 0.3, 9.6, 0.4])} to={ard(p, ARD)} color={['#d6342c', '#e9a400', '#1f6fd1'][k]} r={0.1} lift={2}
            via={[[LAMP[0] + 3 + k, 1.2, LAMP[2] + 3 + k], [ARD[0] - 8, 1.2, ARD[2] - 3]]} />
        ))}
        <Cable from={add(LAMP, [0.6, 9.6, 0.4])} to={ard('GND3', ARD)} color="#1f252b" r={0.1} lift={2} via={[[LAMP[0] + 6, 1.2, LAMP[2] + 4], [ARD[0] - 6, 1.2, ARD[2] - 3]]} />
        <Cable from={ard('5V', ARD)} to={add(PANEL, [6, 1.5, 3])} color="#d6342c" r={0.1} lift={3} />
      </At>
      <At s={5}>
        <Cable from={add(ARD, [-3.8, 1.3, 0])} to={[ARD[0] - 3, 0.5, ARD[2] + 14]} via={[[ARD[0] - 4, 0.5, ARD[2] + 6]]} color="#2a2f35" r={0.2} />
      </At>
    </>
  );
}
