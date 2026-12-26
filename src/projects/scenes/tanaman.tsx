import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { Color, type Group, type Mesh, type MeshStandardMaterial } from 'three';
import { grainTex } from '../../three/materials.js';
import { add, ard, At, useRunning, Arduino3D, Ball, Battery3D, BATT, Box, Cable, Cyl, getProp, Hose, Plank, Pump3D, PUMP, Relay3D, RELAY, SOIL, SoilProbe3D, setProps, useEvery, useVolt, useWorld, type V3 } from '../kit.js';

const TOP = 1.2; // permukaan papan dasar
const POT: V3 = [-14, TOP, 6];
const TANK: V3 = [-26, TOP, -12];
const PUMP_AT: V3 = [-5, TOP, -9];
const ARD: V3 = [14, TOP, 8];
const REL: V3 = [8, TOP, -10];
const BAT: V3 = [22, TOP, -11];
const PROBE: V3 = [POT[0] - 3.5, POT[1] + 11.4, POT[2] + 2.5];

/** keadaan dunia: tanah makin kering sendiri, pompa membasahi tanah dan menguras botol */
const world = { tank: 0.8, flow: 0 };
const DRY = new Color('#9a7a52'), WET = new Color('#3a281a');

function Plant() {
  const soil = useRef<Mesh>(null);
  const leaves = useRef<(Group | null)[]>([]);
  useFrame(() => {
    const m = getProp('tanah', 'moisture') ?? 0.5;
    (soil.current?.material as MeshStandardMaterial | undefined)?.color.copy(DRY).lerp(WET, m);
    const droop = Math.max(0, 0.55 - m) * 2.2; // layu bila kering
    leaves.current.forEach((g, i) => {
      if (!g) return;
      g.rotation.z = 0.45 - droop * 1.25 - (i % 2) * 0.1;
    });
  });
  return (
    <group position={POT}>
      <Cyl r={5.2} rTop={7.2} h={11} at={[0, 5.5, 0]} color="#c8693a" rough={0.85} seg={48} />
      <Cyl r={7.6} h={1.6} at={[0, 11, 0]} color="#bb5f35" rough={0.8} seg={48} />
      <Cyl r={5.4} h={0.5} at={[0, 0.25, 0]} color="#9c4b27" rough={0.9} seg={48} />
      <Cyl r={7.9} h={0.4} at={[0, 10.1, 0]} color="#a9532c" rough={0.85} seg={48} />
      <mesh ref={soil} position={[0, 11.5, 0]} receiveShadow>
        <cylinderGeometry args={[6.4, 6.4, 0.5, 28]} />
        <meshStandardMaterial color="#9a7a52" roughness={1} bumpMap={grainTex()} bumpScale={2} />
      </mesh>
      {[[2, 0.2], [-3, 1.5], [1, -3.2], [-1.5, -1.2], [3.4, -1.4], [-3.6, -2]].map(([x, z], i) => (
        <Ball key={i} r={0.45} at={[x, 11.85, z]} scale={[1, 0.6, 1]} color="#6e5a42" rough={1} />
      ))}
      <Cyl r={0.4} rTop={0.28} h={13} at={[0, 18, 0]} color="#4f8a3a" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <group key={i} position={[0, 14 + i * 2.2, 0]} rotation={[0, i * 1.05, 0]}>
          <group ref={(el) => { leaves.current[i] = el; }}>
            <Cyl r={0.12} h={1.4} at={[0.7, 0, 0]} rot={[0, 0, Math.PI / 2]} color="#4f8a3a" rough={0.6} />
            <Ball r={3} at={[3.2, 0, 0]} scale={[1, 0.12, 0.55]} color={i % 2 ? '#3f9a43' : '#35893c'} rough={0.5} />
            <Box size={[5, 0.06, 0.1]} at={[3.2, 0.3, 0]} color="#7fc46a" rough={0.5} />
          </group>
        </group>
      ))}
    </group>
  );
}

function Tank() {
  const water = useRef<Mesh>(null);
  useFrame(() => {
    if (!water.current) return;
    const h = Math.max(0.05, world.tank * 19);
    water.current.scale.y = h / 19;
    water.current.position.y = 1 + h / 2;
  });
  return (
    <group position={TANK}>
      <Cyl r={4.5} h={22} at={[0, 11, 0]} color="#dff1fb" opacity={0.26} rough={0.05} seg={40} />
      <Cyl r={4.6} h={0.6} at={[0, 0.3, 0]} color="#bcd6e4" opacity={0.5} rough={0.1} seg={40} />
      <mesh ref={water} position={[0, 10, 0]}>
        <cylinderGeometry args={[4.3, 4.3, 19, 24]} />
        <meshStandardMaterial color="#3f9bdc" transparent opacity={0.6} roughness={0.1} />
      </mesh>
      <Cyl r={4.5} rTop={1.6} h={4} at={[0, 24, 0]} color="#dff1fb" opacity={0.26} rough={0.05} seg={40} />
      <Cyl r={1.8} h={1.6} at={[0, 26.6, 0]} color="#d8453a" rough={0.4} />
      {[0, 1, 2, 3, 4].map((i) => <Box key={i} size={[0.25, 1.2, 0.25]} at={[Math.cos(i * 1.256) * 1.85, 26.6, Math.sin(i * 1.256) * 1.85]} color="#b83a30" />)}
    </group>
  );
}

const OUT = add(PUMP_AT, PUMP.outlet);
const IN = add(PUMP_AT, PUMP.inlet);
const NOZZLE: V3 = [POT[0] + 1, POT[1] + 17, POT[2] + 4];

function Drips() {
  const balls = useRef<(Mesh | null)[]>([]);
  useFrame((s) => {
    const on = world.flow > 0.5;
    balls.current.forEach((b, i) => {
      if (!b) return;
      b.visible = on;
      if (!on) return;
      const k = (s.clock.elapsedTime * 1.6 + i / 4) % 1;
      b.position.set(NOZZLE[0], NOZZLE[1] - 0.6 - k * k * 3.2, NOZZLE[2]);
    });
  });
  return (
    <>
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} ref={(el) => { balls.current[i] = el; }} visible={false}>
          <sphereGeometry args={[0.28, 12, 10]} />
          <meshStandardMaterial color="#5cb8f0" transparent opacity={0.8} />
        </mesh>
      ))}
    </>
  );
}

function World() {
  const pump = useVolt('pompa');
  const running = useRunning();
  // saat program berhenti, dunia kembali ke keadaan awal
  useEffect(() => {
    if (running) return;
    world.tank = 0.8;
    world.flow = 0;
    setProps('tanah', { moisture: 0.2 });
  }, [running]);
  world.flow = pump > 1 && world.tank > 0.02 ? 1 : 0;
  useWorld((dt) => { if (world.flow) world.tank = Math.max(0, world.tank - 0.012 * dt); });
  useEvery(10, (dt) => {
    const m = getProp('tanah', 'moisture') ?? 0.5;
    const next = Math.min(1, Math.max(0, m + (world.flow ? 0.05 : -0.006) * dt));
    if (Math.abs(next - m) > 0.002) setProps('tanah', { moisture: Math.round(next * 1000) / 1000 });
  });
  return null;
}

export function TanamanScene() {
  const probeHead = add(PROBE, [0, 0, 0]);
  const pin = (k: 'vcc' | 'gnd' | 'ao') => add(probeHead, SOIL.pins[k]);
  const rel = (k: string, group: 'pins' | 'term') => add(REL, RELAY[group][k]);
  const wiresPump = PUMP.wires.map((w) => add(PUMP_AT, w));
  return (
    <>
      <World />
      <Plank w={70} d={46} at={[-2, 0, -2]} />
      <At s={0}>
        <Plant />
        <Tank />
      </At>
      <At s={1}>
        <Arduino3D at={ARD} />
        <Relay3D id="relay" at={REL} />
        <Battery3D at={BAT} />
      </At>
      <At s={2}>
        <Pump3D id="pompa" at={PUMP_AT} />
        <Hose pts={[[TANK[0] + 0.5, TANK[1] + 3, TANK[2] + 1], [TANK[0] + 0.5, TANK[1] + 27, TANK[2] + 1], [TANK[0] + 4, TANK[1] + 28, TANK[2] + 3], [IN[0] - 5, 14, IN[2]], [IN[0], IN[1], IN[2]]]} />
        <Hose pts={[OUT, [OUT[0] + 2, 8, OUT[2] + 4], [NOZZLE[0] + 6, NOZZLE[1] + 3, NOZZLE[2] - 3], [NOZZLE[0], NOZZLE[1] + 1.2, NOZZLE[2]], [NOZZLE[0], NOZZLE[1], NOZZLE[2]]]} />
        <Drips />
      </At>
      <At s={3}>
        <SoilProbe3D at={PROBE} />
        <Cable from={pin('vcc')} to={ard('5V', ARD)} color="#d6342c" lift={5} />
        <Cable from={pin('gnd')} to={ard('GND1', ARD)} color="#1f252b" lift={6} />
        <Cable from={pin('ao')} to={ard('A0', ARD)} color="#1f6fd1" lift={7} />
      </At>
      <At s={4}>
        <Cable from={rel('vcc', 'pins')} to={ard('5V', ARD)} color="#d6342c" lift={3} />
        <Cable from={rel('gnd', 'pins')} to={ard('GND2', ARD)} color="#1f252b" lift={3} />
        <Cable from={rel('in', 'pins')} to={ard('D7', ARD)} color="#e9a400" lift={4} />
        <Cable from={add(BAT, BATT.plus)} to={rel('com', 'term')} color="#d6342c" lift={3} />
        <Cable from={rel('no', 'term')} to={wiresPump[0]} color="#e9a400" lift={4} />
        <Cable from={wiresPump[1]} to={add(BAT, BATT.minus)} color="#1f252b" lift={5} via={[[-2, 1.5, -16], [14, 1.5, -16]]} />
      </At>
      <At s={5}>
        <Cable from={add(ARD, [-3.8, 1.3, 0])} to={[ARD[0] - 14, TOP + 0.2, ARD[2] + 12]} lift={0.5} color="#2a2f35" r={0.2} via={[[ARD[0] - 8, TOP + 0.2, ARD[2] + 4]]} />
        <Box size={[1.4, 0.6, 1.6]} at={[ARD[0] - 14.7, TOP + 0.3, ARD[2] + 12]} color="#2a2f35" />
      </At>
    </>
  );
}
