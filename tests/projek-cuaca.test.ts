import { describe, expect, it } from 'vitest';
import { Machine } from '../src/arduino/machine';
import { PROJECTS } from '../src/projects/projects';

describe('stasiun cuaca', () => {
  const p = PROJECTS.find((q) => q.id === 'stasiun-cuaca')!;
  const text = (temperature: number, humidity: number) => {
    const m = new Machine(p.parts.map((q) => (q.id === 'dht' ? { ...q, props: { temperature, humidity } } : q)), p.code, p.board);
    m.step(2500);
    return [...m.screens().values()][0].lines.join('|');
  };
  it('layar menampilkan suhu dan kelembapan dari sensor', () => {
    expect(text(31, 45)).toContain('Suhu: 31.0 C');
    expect(text(31, 45)).toContain('Lembap: 45 %');
    expect(text(18, 80)).toContain('Suhu: 18.0 C');
  });
});
