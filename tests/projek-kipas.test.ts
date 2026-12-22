import { describe, expect, it } from 'vitest';
import { Machine } from '../src/arduino/machine';
import { PROJECTS } from '../src/projects/projects';

describe('kipas otomatis', () => {
  const p = PROJECTS.find((q) => q.id === 'kipas-otomatis')!;
  const volts = (temperature: number) => {
    const m = new Machine(p.parts.map((q) => (q.id === 'dht' ? { ...q, props: { ...q.props, temperature } } : q)), p.code, p.board);
    m.step(2000);
    return m.solution().parts.get('motor')?.v ?? 0;
  };
  it('motor menyala di atas 30 derajat dan mati di bawahnya', () => {
    expect(volts(35)).toBeGreaterThan(5);
    expect(volts(22)).toBeLessThan(0.5);
  });
});
