import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useParts, useStore } from '../store';

/** Menggerakkan simulasi tiap frame. */
export function useClock() {
  const running = useStore((s) => s.running);
  useEffect(() => {
    if (!running) return;
    let frame = 0, last = performance.now();
    const loop = (now: number) => {
      useStore.getState().tick(Math.min(now - last, 100));
      last = now;
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [running]);
}

export function useBuzzerSound(muted: boolean) {
  const parts = useParts();
  const readings = useStore((s) => s.live.readings);
  const running = useStore((s) => s.running);
  const audio = useRef<{ ctx: AudioContext; gain: GainNode; osc: OscillatorNode } | null>(null);
  const on = running && !muted && parts.some((p) => p.type === 'buzzer' && (readings.get(p.id)?.v ?? 0) > 1.5);
  useEffect(() => {
    if (!audio.current) {
      if (!on) return;
      const ctx = new AudioContext();
      const gain = ctx.createGain();
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.value = 2000;
      gain.gain.value = 0;
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      audio.current = { ctx, gain, osc };
    }
    void audio.current.ctx.resume();
    audio.current.gain.gain.value = on ? 0.04 : 0;
  }, [on]);
}

const NARROW = '(max-width: 860px)'; // sama dengan breakpoint di styles.css
export function useNarrow() {
  return useSyncExternalStore(
    (change) => {
      const query = matchMedia(NARROW);
      query.addEventListener('change', change);
      return () => query.removeEventListener('change', change);
    },
    () => matchMedia(NARROW).matches,
  );
}
