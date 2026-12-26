// Dua tingkat grafis: "ringan" untuk HP, "halus" untuk laptop/komputer. Bisa diganti pengguna.
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { create } from 'zustand';

const KEY = 'elektrolab-grafis';

function detectLite() {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) return saved === 'ringan';
  } catch { /* penyimpanan bisa diblokir */ }
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  return window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 700 || memory <= 4;
}

export const useQuality = create<{ lite: boolean; toggle: () => void }>((set, get) => ({
  lite: detectLite(),
  toggle: () => {
    const lite = !get().lite;
    try { localStorage.setItem(KEY, lite ? 'ringan' : 'halus'); } catch { /* abaikan */ }
    set({ lite });
  },
}));
export const useLite = () => useQuality((s) => s.lite);

/** pengaturan <Canvas> sesuai tingkat grafis */
export const canvasQuality = (lite: boolean, shadows = true) => ({
  dpr: (lite ? [1, 1.5] : [1, 2]) as [number, number],
  shadows: shadows ? (lite ? ('percentage' as const) : true) : false,
  frameloop: (lite ? 'demand' : 'always') as 'demand' | 'always',
});

/**
 * Di grafis ringan: gambar paling banyak `fps` kali per detik (memutar kamera tetap mulus),
 * dan peta bayangan hanya dihitung ulang tiap beberapa frame.
 */
export function Throttle({ fps = 30 }: { fps?: number }) {
  const lite = useLite();
  const { gl, invalidate } = useThree();
  const n = useRef(0);
  useEffect(() => {
    if (!lite) return;
    const timer = setInterval(() => invalidate(), 1000 / fps);
    return () => clearInterval(timer);
  }, [lite, fps, invalidate]);
  useEffect(() => {
    gl.shadowMap.autoUpdate = !lite;
    gl.shadowMap.needsUpdate = true;
    return () => { gl.shadowMap.autoUpdate = true; };
  }, [lite, gl]);
  useFrame(() => {
    if (lite && ++n.current % 4 === 0) gl.shadowMap.needsUpdate = true;
  });
  return null;
}
