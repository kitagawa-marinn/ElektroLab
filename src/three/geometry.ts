// Geometri hemat yang dipakai bersama: ukuran sama = satu geometri saja di memori.
import { BoxGeometry, type BufferGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const cache = new Map<string, BufferGeometry>();

/** kotak bersudut halus (±100 segitiga); benda sangat kecil cukup kotak biasa (12 segitiga) */
export function boxGeo(w: number, h: number, d: number, radius: number) {
  const plain = Math.max(w, h, d) < 0.8 || radius < 0.035;
  const key = `${w},${h},${d},${plain ? 0 : radius}`;
  let g = cache.get(key);
  if (!g) {
    g = plain ? new BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 1, radius);
    cache.set(key, g);
  }
  return g;
}
