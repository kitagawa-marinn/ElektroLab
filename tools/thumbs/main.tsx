// Memotret model 3D tiap komponen untuk gambar di laci komponen. Lihat README.md.
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useRef, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Box3, Sphere, Vector3, type Group, type PerspectiveCamera } from 'three';
import { BOARDS, type BoardId } from '../../src/sim/boards';
import type { Part, PartType } from '../../src/sim/types';
import { ArduinoModel, Breadboard } from '../../src/three/Boards';
import { Studio } from '../../src/three/materials';
import { PartView } from '../../src/three/Parts';

const PARTS: Partial<Record<PartType, { pins: number[]; props?: Part['props']; view?: [number, number, number]; zoom?: number }>> = {
  wire: { pins: [-2, 2], props: { color: '#e9a400' } },
  resistor: { pins: [-2, 2], props: { ohms: 220 }, view: [0.15, 0.9, 1] },
  led: { pins: [-0.5, 0.5], props: { ledColor: 'merah' } },
  rgb: { pins: [-1.5, -0.5, 0.5, 1.5] },
  button: { pins: [-1.5, 1.5] },
  switch: { pins: [-1, 0, 1] },
  pot: { pins: [-1, 0, 1], props: { pos: 0.7 } },
  buzzer: { pins: [-1.5, 1.5] },
  ldr: { pins: [-1, 1], view: [0.3, 1.3, 1] },
  capacitor: { pins: [-0.5, 0.5], props: { capacitance: 1000 } },
  diode: { pins: [-2, 2], view: [0.15, 0.9, 1] },
  transistor: { pins: [-1, 0, 1], view: [0.25, 0.6, 1] },
  pnp: { pins: [-1, 0, 1], view: [0.25, 0.6, 1] },
  mosfet: { pins: [-1, 0, 1], view: [0.25, 0.4, 1] },
  inductor: { pins: [-2, 2], props: { inductance: 100 }, view: [0.15, 0.9, 1] },
  battery: { pins: [-1.5, 1.5] },
  motor: { pins: [-2, 2] },
  relay: { pins: [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5] },
  servo: { pins: [-1, 0, 1] },
  lcd: { pins: [-1.5, -0.5, 0.5, 1.5], view: [0.2, 0.8, 1] },
  oled: { pins: [-1.5, -0.5, 0.5, 1.5], view: [0.2, 0.8, 1] },
  ultrasonic: { pins: [-1.5, -0.5, 0.5, 1.5], view: [0.3, 0.6, 1] },
  dht: { pins: [-1, 0, 1] },
  pir: { pins: [-1, 0, 1] },
  gas: { pins: [-1, 0, 1] },
  soil: { pins: [-1, 0, 1], view: [0.35, 0.55, 1] },
  lm35: { pins: [-1, 0, 1], view: [0.25, 0.6, 1] },
  dht22: { pins: [-1, 0, 1], view: [0.3, 0.6, 1] },
  ir: { pins: [-1, 0, 1] },
  flame: { pins: [-1, 0, 1] },
  sound: { pins: [-1, 0, 1] },
  water: { pins: [-1, 0, 1], view: [0.35, 0.55, 1] },
  magnet: { pins: [-1, 0, 1] },
  gearmotor: { pins: [-2, 2], view: [0.25, 0.55, 1] },
  l298n: { pins: [-5.5, -4.5, -3.5, -2.5, -1.5, -0.5, 0.5, 1.5, 2.5, 3.5, 4.5, 5.5], view: [0.25, 1.1, 1] },
  irrecv: { pins: [-1, 0, 1], view: [0.3, 0.6, 1] },
  irtx: { pins: [-1, 0, 1], view: [0.55, 0.6, 1] },
  color: { pins: [-3, -2, -1, 0, 1, 2, 3], view: [0.3, 1.1, 1] },
  mpu6050: { pins: [-1.5, -0.5, 0.5, 1.5], props: { angleX: 8 }, view: [0.3, 1, 1] },
  lcd2004: { pins: [-1.5, -0.5, 0.5, 1.5], view: [0.2, 0.8, 1] },
  touch: { pins: [-1, 0, 1], view: [0.3, 0.6, 1] },
  line: { pins: [-1, 0, 1], props: { detected: true }, view: [0.6, 0.8, 1] },
  vibration: { pins: [-1, 0, 1], view: [0.3, 0.6, 1] },
  rain: { pins: [-1, 0, 1], props: { rain: 0.6 }, view: [0.35, 0.9, 1] },
  joystick: { pins: [-2, -1, 0, 1, 2], view: [0.3, 0.9, 1] },
};

/** buang tepi kosong supaya tiap komponen mengisi bingkainya sama besar */
function crop(source: HTMLCanvasElement) {
  const { width, height } = source;
  const full = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d')!;
  full.drawImage(source, 0, 0);
  const alpha = full.getImageData(0, 0, width, height).data;
  let x0 = width, y0 = height, x1 = 0, y1 = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (alpha[(y * width + x) * 4 + 3] < 40) continue;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const out = Object.assign(document.createElement('canvas'), { width: 144, height: 120 });
  const w = x1 - x0 + 1, h = y1 - y0 + 1, k = Math.min(out.width / w, out.height / h);
  const g = out.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(full.canvas, x0, y0, w, h, (out.width - w * k) / 2, (out.height - h * k) / 2, w * k, h * k);
  return out.toDataURL('image/webp', 0.9);
}

/** pasang kamera supaya seluruh model pas di bingkai, lalu ambil gambarnya */
function Shot({ view, zoom, children }: { view: [number, number, number]; zoom: number; children: ReactNode }) {
  const group = useRef<Group>(null);
  const frames = useRef(0);
  const { camera, gl } = useThree();
  useFrame(() => {
    const n = ++frames.current;
    if (n === 2) {
      const sphere = new Box3().setFromObject(group.current!).getBoundingSphere(new Sphere());
      const fov = ((camera as PerspectiveCamera).fov * Math.PI) / 180;
      const distance = (sphere.radius / Math.sin(fov / 2)) * zoom;
      camera.position.copy(sphere.center).add(new Vector3(...view).normalize().multiplyScalar(distance));
      camera.lookAt(sphere.center);
    }
    if (n === 8) document.title = crop(gl.domElement);
  });
  return <group ref={group}>{children}</group>;
}

const id = new URLSearchParams(location.search).get('id') ?? 'led';
const spec = PARTS[id as PartType];
const board = id in BOARDS ? (id as BoardId) : null;

createRoot(document.getElementById('root')!).render(
  <Canvas dpr={1} gl={{ alpha: true, antialias: true, preserveDrawingBuffer: true }} camera={{ fov: 28, near: 0.1, far: 800, position: [0, 20, 30] }}>
    <Studio intensity={1.15} />
    <hemisphereLight args={['#ffffff', '#56636d', 0.6]} />
    <directionalLight position={[8, 20, 12]} intensity={1.7} />
    <Shot view={spec?.view ?? [0.5, 0.75, 1]} zoom={spec?.zoom ?? (spec ? 0.95 : 0.8)}>
      {id === 'breadboard' ? <Breadboard /> : board ? <ArduinoModel board={board} powered /> : (
        <PartView
          part={{ id: 'gambar', type: id as PartType, pins: [], props: spec!.props ?? {} }}
          positions={spec!.pins.map((x, i) => [x, id === 'led' && i === 0 ? -2 : -1, 0])}
          powered current={id === 'led' ? 0.004 : 0}
          screen={id === 'lcd' ? { lines: ['Halo, ElektroLab', 'Suhu: 28.0 C    '], backlight: true } : undefined}
        />
      )}
    </Shot>
  </Canvas>,
);
