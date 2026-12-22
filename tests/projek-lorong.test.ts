import { describe, expect, it } from 'vitest';
import { Machine } from '../src/arduino/machine';
import { PROJECTS } from '../src/projects/projects';

describe('lampu lorong', () => {
  const p = PROJECTS.find((q) => q.id === 'lampu-lorong')!;
  const lit = (motion: boolean) => {
    const m = new Machine(p.parts.map((q) => (q.id === 'pir' ? { ...q, props: { ...q.props, motion } } : q)), p.code, p.board);
    m.step(1000);
    return (m.solution().parts.get('l1')?.i ?? 0) * 1000 > 1;
  };
  it('menyala hanya saat ada gerakan', () => { expect(lit(true)).toBe(true); expect(lit(false)).toBe(false); });
});
