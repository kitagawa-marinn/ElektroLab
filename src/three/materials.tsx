// Bahan dan pencahayaan realistis. Semua tekstur dibuat dengan kanvas, tanpa mengunduh apa pun.
import { Environment, Lightformer } from '@react-three/drei';
import { CanvasTexture, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three';
import { useLite } from './quality';

const cache = new Map<string, CanvasTexture>();

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function make(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, rand: () => number) => void, srgb = false) {
  let t = cache.get(key);
  if (t) return t;
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  draw(canvas.getContext('2d')!, rng(key.length * 7919 + w));
  t = new CanvasTexture(canvas);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  t.minFilter = LinearMipmapLinearFilter;
  if (srgb) t.colorSpace = SRGBColorSpace;
  cache.set(key, t);
  return t;
}

/** alas polos di bawah semua benda (meja / lantai) */
export function Floor({ color, rough, bump }: { color: string; rough: number; bump: number }) {
  return useLite()
    ? <meshLambertMaterial key="ringan" color={color} />
    : <meshStandardMaterial key="halus" color={color} roughness={rough} bumpMap={grainTex()} bumpScale={bump} />;
}

/** butiran halus untuk plastik dan karet */
export const grainTex = () => make('grain', 128, 128, (g, r) => {
  const d = g.createImageData(128, 128);
  for (let i = 0; i < d.data.length; i += 4) { const v = 118 + r() * 20; d.data.set([v, v, v, 255], i); }
  g.putImageData(d, 0, 0);
});

/** goresan memanjang untuk logam yang disikat */
export const brushedTex = () => make('brushed', 256, 128, (g, r) => {
  g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 260; i++) {
    const y = r() * 128, v = 100 + r() * 60;
    g.strokeStyle = `rgba(${v},${v},${v},0.5)`; g.lineWidth = 0.6;
    g.beginPath(); g.moveTo(0, y); g.lineTo(256, y + (r() - 0.5) * 2); g.stroke();
  }
});

/** serat kayu dengan lingkaran tahun */
export const woodTex = () => make('wood', 512, 512, (g, r) => {
  g.fillStyle = '#b98a55'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 90; i++) {
    const y = (i / 90) * 512 + r() * 4;
    const v = r();
    g.strokeStyle = v > 0.5 ? `rgba(110,70,30,${0.08 + r() * 0.16})` : `rgba(235,200,150,${0.06 + r() * 0.1})`;
    g.lineWidth = 0.8 + r() * 3.2;
    g.beginPath(); g.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) g.lineTo(x, y + Math.sin(x * 0.02 + i) * 3 + (r() - 0.5) * 1.5);
    g.stroke();
  }
  for (let i = 0; i < 6; i++) {
    const x = r() * 512, y = r() * 512;
    g.fillStyle = 'rgba(80,45,20,0.35)'; g.beginPath(); g.ellipse(x, y, 7 + r() * 6, 3 + r() * 3, 0, 0, 7); g.fill();
  }
}, true);

/** papan sirkuit hijau lengkap dengan jalur tembaga samar */
export function pcbTex(base: string, trace: string) {
  return make(`pcb${base}${trace}`, 512, 512, (g, r) => {
    g.fillStyle = base; g.fillRect(0, 0, 512, 512);
    g.strokeStyle = trace; g.fillStyle = trace; g.globalAlpha = 0.55; g.lineCap = 'round'; g.lineJoin = 'round';
    for (let i = 0; i < 70; i++) {
      let x = r() * 512, y = r() * 512;
      g.lineWidth = 1.5 + r() * 2.5; g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 4; k++) {
        if (r() > 0.5) x += (r() - 0.5) * 160; else y += (r() - 0.5) * 160;
        g.lineTo(x, y);
        if (k % 2) g.lineTo(x + 18 * (r() > 0.5 ? 1 : -1), y + 18);
      }
      g.stroke(); g.beginPath(); g.arc(x, y, 3.2 + r() * 1.5, 0, 7); g.fill();
    }
    for (let i = 0; i < 90; i++) { g.beginPath(); g.arc(r() * 512, r() * 512, 2, 0, 7); g.fill(); }
  }, true);
}

interface M { color: string; rough?: number; opacity?: number; emissive?: string; glow?: number; side?: 0 | 1 | 2 }
const common = ({ opacity = 1, emissive, glow = 0, side }: M) => ({
  transparent: opacity < 1, opacity, depthWrite: opacity >= 1, emissive: emissive ?? '#000000', emissiveIntensity: glow, side,
});

/** plastik berlapis bening (casing, tombol, kabel) */
export function Plastic(m: M) {
  return useLite()
    ? <meshStandardMaterial key="ringan" color={m.color} roughness={m.rough ?? 0.42} envMapIntensity={1} {...common(m)} />
    : <meshPhysicalMaterial key="halus" color={m.color} roughness={m.rough ?? 0.42} clearcoat={0.4} clearcoatRoughness={0.3}
        bumpMap={grainTex()} bumpScale={0.15} envMapIntensity={0.9} {...common(m)} />;
}
/** logam: kaki, selubung, konektor */
export function Metal(m: M & { metal?: number }) {
  return useLite()
    ? <meshStandardMaterial key="ringan" color={m.color} metalness={m.metal ?? 0.9} roughness={(m.rough ?? 0.28) * 0.8} envMapIntensity={1.5} {...common(m)} />
    : <meshPhysicalMaterial key="halus" color={m.color} metalness={m.metal ?? 0.9} roughness={m.rough ?? 0.28}
        roughnessMap={brushedTex()} envMapIntensity={1.6} {...common(m)} />;
}
/** solder mask papan sirkuit */
export function Pcb({ color = '#0b6b55', trace = '#3fae8f', rough = 0.38 }: { color?: string; trace?: string; rough?: number }) {
  return useLite()
    ? <meshStandardMaterial key="ringan" map={pcbTex(color, trace)} roughness={rough} />
    : <meshPhysicalMaterial key="halus" map={pcbTex(color, trace)} roughness={rough} clearcoat={0.5} clearcoatRoughness={0.22} envMapIntensity={0.9} />;
}
/** kayu */
export function Wood({ tint = '#ffffff', rough = 0.65 }: { tint?: string; rough?: number }) {
  const lite = useLite();
  return <meshStandardMaterial key={lite ? 'ringan' : 'halus'} map={woodTex()} color={tint} roughness={rough} bumpMap={lite ? null : woodTex()} bumpScale={0.4} />;
}

/** Studio foto: tiga softbox memberi pantulan alami pada plastik dan logam. */
export function Studio({ intensity = 1 }: { intensity?: number }) {
  const lite = useLite();
  return (
    <Environment resolution={lite ? 64 : 256} frames={1} environmentIntensity={intensity}>
      <color attach="background" args={['#1b222b']} />
      <Lightformer form="rect" intensity={3.2} position={[0, 9, 0]} rotation-x={Math.PI / 2} scale={[16, 16, 1]} color="#fff6ea" />
      <Lightformer form="rect" intensity={2.2} position={[-9, 4, 5]} rotation-y={Math.PI / 2} scale={[12, 6, 1]} color="#ffffff" />
      <Lightformer form="rect" intensity={1.6} position={[9, 3, -4]} rotation-y={-Math.PI / 2} scale={[12, 6, 1]} color="#cfe3ff" />
      <Lightformer form="rect" intensity={1.2} position={[0, 2, -10]} scale={[20, 5, 1]} color="#ffe2c4" />
      <Lightformer form="ring" intensity={1.4} position={[0, 6, 8]} rotation-x={-Math.PI / 3} scale={4} color="#ffffff" />
    </Environment>
  );
}
