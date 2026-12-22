import { describe, expect, it } from 'vitest';
import { Machine } from '../src/arduino/machine';
import { PROJECTS } from '../src/projects/projects';

describe('alarm lemari', () => {
  const p = PROJECTS.find((q) => q.id === 'alarm-lemari')!;
  const buzz = (light: number) => {
    const m = new Machine(p.parts.map((q) => (q.id === 'ldr' ? { ...q, props: { ...q.props, light } } : q)), p.code, p.board);
    m.step(1500);
    return Math.abs(m.solution().parts.get('z1')?.v ?? 0) > 1.5;
  };
  it('berbunyi hanya saat terang', () => {
    expect(buzz(0.05)).toBe(false);
    expect(buzz(0.9)).toBe(true);
  });
});
