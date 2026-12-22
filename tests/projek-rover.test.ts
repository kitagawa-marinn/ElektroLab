import { describe, expect, it } from 'vitest';
import { Machine } from '../src/arduino/machine';
import { PROJECTS } from '../src/projects/projects';

describe('robot penghindar', () => {
  const p = PROJECTS.find((q) => q.id === 'robot-penghindar')!;
  const volts = (distance: number) => {
    const m = new Machine(p.parts.map((q) => (q.id === 'ultra' ? { ...q, props: { ...q.props, distance } } : q)), p.code, p.board);
    m.step(1500);
    const s = m.solution();
    return [s.parts.get('mkiri')?.v ?? 0, s.parts.get('mkanan')?.v ?? 0].map(Math.abs);
  };
  it('lurus bila kosong, belok kanan bila ada rintangan', () => {
    const [l1, r1] = volts(80);
    expect(l1).toBeGreaterThan(5); expect(r1).toBeGreaterThan(5);
    const [l2, r2] = volts(10);
    expect(l2).toBeGreaterThan(5); expect(r2).toBeLessThan(0.5);
  });
});
