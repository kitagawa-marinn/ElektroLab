import { describe, expect, it } from 'vitest';
import { Machine } from '../src/arduino/machine';
import { PROJECTS } from '../src/projects/projects';

describe('papan nama LCD', () => {
  const p = PROJECTS.find((q) => q.id === 'papan-lcd')!;
  it('teks berjalan ke kiri', () => {
    const m = new Machine(p.parts, p.code, p.board);
    m.step(600);
    const a = [...m.screens().values()][0].lines[0];
    m.step(900);
    const b = [...m.screens().values()][0].lines[0];
    expect(a).toContain('amat');
    expect(b).not.toBe(a);
    expect(b.length).toBe(16);
  });
});
