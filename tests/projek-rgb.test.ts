import { describe, expect, it } from 'vitest';
import { Machine } from '../src/arduino/machine';
import { PROJECTS } from '../src/projects/projects';

describe('lampu RGB', () => {
  const p = PROJECTS.find((q) => q.id === 'lampu-rgb')!;
  const chan = (r: number, g: number, b: number) => {
    const parts = p.parts.map((q) => (q.id === 'potr' ? { ...q, props: { pos: r } } : q.id === 'potg' ? { ...q, props: { pos: g } } : q.id === 'potb' ? { ...q, props: { pos: b } } : q));
    const m = new Machine(parts, p.code, p.board);
    m.step(800);
    return m.solution().parts.get('led')?.channels ?? [0, 0, 0];
  };
  it('tiap knob mengatur satu warna', () => {
    const a = chan(1, 0, 0), b = chan(0, 1, 0), c = chan(0, 0, 1), d = chan(0.5, 0.5, 0.5), e = chan(1, 1, 1);
    expect(a[0]).toBeGreaterThan(0.005); expect(a[1] + a[2]).toBeLessThan(0.001);
    expect(b[1]).toBeGreaterThan(0.005); expect(b[0] + b[2]).toBeLessThan(0.001);
    expect(c[2]).toBeGreaterThan(0.005); expect(c[0] + c[1]).toBeLessThan(0.001);
    expect(d[0]).toBeLessThan(e[0]); expect(d[0]).toBeGreaterThan(0);
  });
});
