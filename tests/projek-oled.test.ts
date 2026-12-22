import { describe, expect, it } from 'vitest';
import { Machine } from '../src/arduino/machine';
import { PROJECTS } from '../src/projects/projects';

describe('gadget OLED', () => {
  const p = PROJECTS.find((q) => q.id === 'layar-oled')!;
  it('menggambar dan bergerak', () => {
    const m = new Machine(p.parts, p.code, p.board);
    const seen = new Set<string>();
    for (let i = 0; i < 20; i++) { m.step(100); const s = m.screens().get('oled') as unknown as { pixels?: boolean[] } | undefined; if (s?.pixels) seen.add(s.pixels.map((b) => (b ? 1 : 0)).join('')); }
    expect(seen.size).toBeGreaterThan(5);
  });
});
