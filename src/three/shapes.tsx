// Bentuk dasar bersudut halus (bevel) dengan bahan realistis, dipakai semua model komponen.
import { boxGeo } from './geometry';
import { Metal, Pcb, Plastic } from './materials';
import { useLite } from './quality';

export type V3 = [number, number, number];
interface Look { color: string; metal?: number; rough?: number; opacity?: number; emissive?: string; glow?: number }

const Surface = ({ color, metal = 0, rough, opacity, emissive, glow }: Look) => (metal > 0.4
  ? <Metal color={color} metal={metal} rough={rough} opacity={opacity} emissive={emissive} glow={glow} />
  : <Plastic color={color} rough={rough} opacity={opacity} emissive={emissive} glow={glow} />);

/** kotak dengan sudut membulat */
export function Blk({ at, size, rot, r, shadow = true, ...look }: { at: V3; size: V3; rot?: V3; r?: number; shadow?: boolean } & Look) {
  const radius = r ?? Math.min(0.12, Math.min(...size) / 2.6);
  return (
    <mesh geometry={boxGeo(...size, radius)} position={at} rotation={rot} castShadow={shadow} receiveShadow>
      <Surface {...look} />
    </mesh>
  );
}

/** silinder; `axis` menentukan arah porosnya */
export function Cy({ at, r, h, rTop, axis = 'y', seg = 32, shadow = true, ...look }: { at: V3; r: number; h: number; rTop?: number; axis?: 'x' | 'y' | 'z'; seg?: number; shadow?: boolean } & Look) {
  const rot: V3 = axis === 'x' ? [0, 0, Math.PI / 2] : axis === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, 0];
  const sides = useLite() ? Math.min(seg, r < 0.4 ? 8 : 18) : seg;
  return (
    <mesh position={at} rotation={rot} castShadow={shadow} receiveShadow>
      <cylinderGeometry args={[rTop ?? r, r, h, sides]} />
      <Surface {...look} />
    </mesh>
  );
}

const lighten = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * k));
  return `#${ch.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
};

/** papan sirkuit modul: warna solder mask dengan jalur tembaga samar */
export function PcbBlk({ at, size, rot, color }: { at: V3; size: V3; rot?: V3; color: string }) {
  return (
    <mesh geometry={boxGeo(...size, Math.min(0.12, Math.min(...size) / 2.6))} position={at} rotation={rot} castShadow receiveShadow>
      <Pcb color={color} trace={lighten(color, 0.32)} />
    </mesh>
  );
}
