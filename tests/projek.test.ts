import { describe, expect, it } from 'vitest';
import { Machine } from '../src/arduino/machine';
import { PIN_COUNT } from '../src/sim/types';
import { PROJECTS } from '../src/projects/projects';
import { SCENES } from '../src/projects/scenes';

describe('projek', () => {
  it('id unik dan setiap projek punya adegan 3D', () => {
    expect(new Set(PROJECTS.map((p) => p.id)).size).toBe(PROJECTS.length);
    for (const p of PROJECTS) expect(SCENES[p.id], p.id).toBeTypeOf('function');
  });

  for (const p of PROJECTS) {
    describe(p.title, () => {
      it('isi lengkap', () => {
        expect(p.steps.length).toBeGreaterThanOrEqual(4);
        expect(p.materials.length).toBeGreaterThan(3);
        expect(p.tools.length).toBeGreaterThan(0);
        expect(p.tests.length).toBeGreaterThan(0);
        expect(new Set(p.parts.map((q) => q.id)).size).toBe(p.parts.length);
        for (const q of p.parts) expect(q.pins.length, q.id).toBe(PIN_COUNT[q.type]);
      });
      it('pengatur mengarah ke komponen yang ada', () => {
        for (const i of p.inputs) expect(p.parts.some((q) => q.id === i.part), i.part).toBe(true);
      });
      it('program berjalan tanpa error, peringatan, atau komponen rusak', () => {
        const m = new Machine(structuredClone(p.parts), p.code, p.board);
        m.step(2000);
        const sol = m.solution();
        expect(m.error).toBeNull();
        expect(sol.warnings).toEqual([]);
        expect(m.burned.size).toBe(0);
      });
    });
  }
});

describe('penyiram tanaman', () => {
  const p = PROJECTS.find((q) => q.id === 'penyiram-tanaman')!;
  const run = (moisture: number) => {
    const m = new Machine(p.parts.map((q) => (q.id === 'tanah' ? { ...q, props: { moisture } } : q)), p.code, p.board);
    m.step(1500);
    return m.solution().parts.get('pompa')?.v ?? 0;
  };
  it('pompa menyala saat tanah kering dan mati saat basah', () => {
    expect(run(0.2)).toBeGreaterThan(5);
    expect(run(0.9)).toBeLessThan(0.5);
  });
});
