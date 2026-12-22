import { describe, expect, it } from 'vitest';
import { Machine } from '../src/arduino/machine';
import { PROJECTS } from '../src/projects/projects';

describe('palang parkir', () => {
  const p = PROJECTS.find((q) => q.id === 'palang-parkir')!;
  const angle = (distance: number) => {
    const m = new Machine(p.parts.map((q) => (q.id === 'ultra' ? { ...q, props: { distance } } : q)), p.code, p.board);
    m.step(1500);
    return m.angles.get('servo');
  };
  it('palang naik saat mobil dekat dan turun saat jauh', () => {
    expect(angle(10)).toBe(90);
    expect(angle(60)).toBe(0);
  });
});
