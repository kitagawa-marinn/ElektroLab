import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import type { Group } from 'three';
import { add, ard, At, Arduino3D, Battery3D, BATT, Box, Cable, Cyl, Ball, Plank, setProps, Ultrasonic3D, useEvery, useRunning, useVolt, useWorld, type V3 } from '../kit.js';

const HALF_X = 60, HALF_Z = 40;
const OBST: { x: number; z: number; r: number }[] = [{ x: 6, z: -6, r: 7 }, { x: 38, z: 14, r: 6 }, { x: -8, z: 20, r: 5 }];
const START = { x: -40, z: 0, phi: 0 };
const SENSOR: V3 = [15, 4.6, 0];
const ARD: V3 = [-5, 3, 0];
const PERF: V3 = [7, 3, 4.5];
const BAT: V3 = [-11, 3, -5.5];

const bot = { ...START };
let dist = 80;

function ray(ox: number, oz: number, dx: number, dz: number) {
  let t = 400;
  if (dx > 0) t = Math.min(t, (HALF_X - ox) / dx); else if (dx < 0) t = Math.min(t, (-HALF_X - ox) / dx);
  if (dz > 0) t = Math.min(t, (HALF_Z - oz) / dz); else if (dz < 0) t = Math.min(t, (-HALF_Z - oz) / dz);
  for (const o of OBST) {
    const fx = ox - o.x, fz = oz - o.z;
    const b = fx * dx + fz * dz, c = fx * fx + fz * fz - o.r * o.r;
    if (c < 0) return 0; // sensor sudah di dalam benda
    const disc = b * b - c;
    if (disc >= 0) { const s = -b - Math.sqrt(disc); if (s > 0 && s < t) t = s; }
  }
  return Math.max(0, t);
}

function clearance(x: number, z: number) {
  const fx = x + Math.cos(bot.phi) * 12, fz = z - Math.sin(bot.phi) * 12; // ujung depan robot
  let c = Math.min(HALF_X - 9 - Math.abs(x), HALF_Z - 9 - Math.abs(z), HALF_X - 2 - Math.abs(fx), HALF_Z - 2 - Math.abs(fz));
  for (const o of OBST) c = Math.min(c, Math.hypot(x - o.x, z - o.z) - o.r - 9, Math.hypot(fx - o.x, fz - o.z) - o.r - 1);
  return c;
}
/** gerak boleh bila tidak menabrak, atau setidaknya menjauh dari rintangan */
const canMove = (x: number, z: number) => clearance(x, z) >= 0 || clearance(x, z) >= clearance(bot.x, bot.z);

function Wheel({ z }: { z: number }) {
  return (
    <group position={[2, 3.2, z]}>
      <Cyl r={3.2} h={1.7} rot={[Math.PI / 2, 0, 0]} color="#1c1f23" />
      <Cyl r={1.4} h={1.9} rot={[Math.PI / 2, 0, 0]} color="#e9a400" />
    </group>
  );
}

function Robot() {
  const g = useRef<Group>(null);
  const running = useRunning();
  const kiri = useVolt('mkiri');
  const kanan = useVolt('mkanan');
  const sp = useRef({ l: 0, r: 0 });
  sp.current.l = kiri > 2 ? 1 : 0;
  sp.current.r = kanan > 2 ? 1 : 0;

  useEffect(() => {
    if (running) return;
    Object.assign(bot, START);
    dist = 80;
    setProps('ultra', { distance: 80 });
  }, [running]);

  useWorld((dt) => {
    const v = ((sp.current.l + sp.current.r) / 2) * 12;
    bot.phi += ((sp.current.r - sp.current.l) * 12 / 14) * dt;
    const nx = bot.x + Math.cos(bot.phi) * v * dt, nz = bot.z - Math.sin(bot.phi) * v * dt;
    if (canMove(nx, nz)) { bot.x = nx; bot.z = nz; return; }
    // menempel pada rintangan: geser menyusuri tepinya
    const o = [...OBST].sort((a, b) => Math.hypot(bot.x - a.x, bot.z - a.z) - Math.hypot(bot.x - b.x, bot.z - b.z))[0];
    const nxv = bot.x - o.x, nzv = bot.z - o.z, nl = Math.hypot(nxv, nzv) || 1;
    let dx = nx - bot.x, dz = nz - bot.z;
    const inward = (dx * nxv + dz * nzv) / nl;
    if (inward < 0) { dx -= (inward * nxv) / nl; dz -= (inward * nzv) / nl; }
    if (canMove(bot.x + dx, bot.z + dz)) { bot.x += dx; bot.z += dz; }
    else if (v > 0) bot.phi -= 0.9 * dt; // tersangkut: roda selip dan robot berputar pelan
  });
  useEvery(15, () => {
    const sx = bot.x + Math.cos(bot.phi) * SENSOR[0], sz = bot.z - Math.sin(bot.phi) * SENSOR[0];
    // sensor HC-SR04 melihat dalam kerucut sekitar ±15°
    const hit = Math.min(...[-0.26, 0, 0.26].map((a) => ray(sx, sz, Math.cos(bot.phi + a), -Math.sin(bot.phi + a))));
    dist = Math.min(200, Math.max(2, Math.round(hit)));
    setProps('ultra', { distance: dist });
  });
  useFrame(() => {
    if (!g.current) return;
    g.current.position.set(bot.x, 0, bot.z);
    g.current.rotation.y = bot.phi;
  });

  const ports = { vcc: add(SENSOR, [-0.6, -1, -1.8]), trig: add(SENSOR, [-0.6, -1, -0.6]), echo: add(SENSOR, [-0.6, -1, 0.6]), gnd: add(SENSOR, [-0.6, -1, 1.8]) };
  const hi = (p: V3, y: number): V3 => [p[0], y, p[2]];
  const perf = (k: number): V3 => add(PERF, [-2.5 + k * 1, 0.8, 0]);
  return (
    <group ref={g} position={[START.x, 0, START.z]}>
      <At s={1}>
        <Box size={[30, 0.8, 16]} at={[0, 1.6, 0]} color="#e7edf2" rough={0.3} opacity={0.9} />
        <Ball r={1.3} at={[-12, 1.3, 0]} color="#8b9096" metal={0.6} />
      </At>
      <At s={2}>
        <Wheel z={-9.3} /><Wheel z={9.3} />
        <Box size={[5, 3.4, 3]} at={[2, 3.6, -6.6]} color="#e9a400" rough={0.5} />
        <Box size={[5, 3.4, 3]} at={[2, 3.6, 6.6]} color="#e9a400" rough={0.5} />
      </At>
      <At s={3}><Ultrasonic3D at={SENSOR} rot={Math.PI / 2} /></At>
      <At s={4}>
        <Arduino3D at={ARD} />
        <group position={PERF}>
          <Box size={[7, 0.4, 5]} at={[0, 0.2, 0]} color="#1d7a46" />
          <Cyl r={0.5} h={1} at={[-1.5, 0.9, -1]} color="#16181c" />
          <Cyl r={0.5} h={1} at={[1, 0.9, -1]} color="#16181c" />
          <Cyl r={0.28} h={1.8} at={[-1.5, 0.8, 1.2]} rot={[0, 0, Math.PI / 2]} color="#d9b98c" />
          <Cyl r={0.28} h={1.8} at={[1, 0.8, 1.2]} rot={[0, 0, Math.PI / 2]} color="#d9b98c" />
        </group>
        <Battery3D at={BAT} rot={0.2} />
      </At>
      <At s={5}>
        {([['5V', ports.vcc, '#d6342c'], ['D6', ports.trig, '#e9a400'], ['D7', ports.echo, '#1f6fd1'], ['GND3', ports.gnd, '#1f252b']] as const).map(([p, from, c], k) => (
          <Cable key={p} from={from} to={ard(p, ARD)} color={c} r={0.1} lift={1.5} via={[hi(from, 3.2), [ARD[0] + 6 - k, 3.4, ARD[2] + 3 + k * 0.8]]} />
        ))}
        <Cable from={ard('D9', ARD)} to={perf(0)} color="#1f6fd1" r={0.1} lift={2} />
        <Cable from={ard('D10', ARD)} to={perf(1)} color="#1f6fd1" r={0.1} lift={2} />
        <Cable from={add(BAT, BATT.plus)} to={perf(2)} color="#d6342c" r={0.1} lift={3} />
        <Cable from={add(BAT, BATT.minus)} to={perf(3)} color="#1f252b" r={0.1} lift={3} />
        <Cable from={perf(0)} to={[2, 4, -6.6]} color="#d6342c" r={0.1} lift={2} />
        <Cable from={perf(1)} to={[2, 4, 6.6]} color="#d6342c" r={0.1} lift={2} />
      </At>
    </group>
  );
}

export function Scene_rover() {
  return (
    <>
      <At s={0}>
        <Plank w={128} d={88} at={[0, 0, 0]} />
        <Box size={[128, 6, 2]} at={[0, 3, -HALF_Z - 1]} color="#c9a46a" />
        <Box size={[128, 6, 2]} at={[0, 3, HALF_Z + 1]} color="#c9a46a" />
        <Box size={[2, 6, 84]} at={[-HALF_X - 1, 3, 0]} color="#c9a46a" />
        <Box size={[2, 6, 84]} at={[HALF_X + 1, 3, 0]} color="#c9a46a" />
        {OBST.map((o, i) => <Cyl key={i} r={o.r} h={7} at={[o.x, 3.5, o.z]} color={['#d8453a', '#2a62c9', '#2b8a3e'][i]} rough={0.5} />)}
      </At>
      <Robot />
    </>
  );
}
