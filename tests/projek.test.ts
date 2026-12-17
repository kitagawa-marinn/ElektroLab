import { describe, expect, it } from 'vitest';
import { LESSONS, simulate } from '../src/lessons/lessons';
import { materialsOf, PROJECTS, stateAt } from '../src/projects/projects';
import { boardOf } from '../src/projects/projects';

describe('projek', () => {
  it('id unik dan misi sumber ada', () => {
    expect(new Set(PROJECTS.map((p) => p.id)).size).toBe(PROJECTS.length);
    for (const p of PROJECTS) expect(LESSONS.some((l) => l.id === p.from), p.id).toBe(true);
  });

  for (const p of PROJECTS) {
    describe(p.title, () => {
      const lesson = LESSONS.find((l) => l.id === p.from)!;
      it('setiap komponen dipasang tepat satu kali', () => {
        const ids = p.steps.flatMap((s) => s.add ?? []);
        expect(ids.every((id) => lesson.solution.parts.some((x) => x.id === id)), 'id tidak dikenal').toBe(true);
        expect([...ids].sort()).toEqual(lesson.solution.parts.map((x) => x.id).sort());
      });
      it('ada tepat satu langkah kode, di akhir', () => {
        expect(p.steps.filter((s) => s.code).length).toBe(1);
        expect(p.steps.at(-1)!.code).toBe(true);
        expect(stateAt(p, 0).code).not.toBe(lesson.solution.code);
        expect(stateAt(p, p.steps.length - 1).code).toBe(lesson.solution.code);
      });
      it('rangkaian jadi berjalan tanpa error', () => {
        const { parts, code } = stateAt(p, p.steps.length - 1);
        const res = simulate(parts, code, 1500, 50, boardOf(p));
        expect(res.error).toBeNull();
        expect(res.burned.size).toBe(0);
      });
      it('bahan terhitung dan tidak kosong', () => {
        const m = materialsOf(p);
        expect(m.length).toBeGreaterThan(3);
        expect(m.every((x) => x.qty > 0 && x.name && x.use)).toBe(true);
        expect(p.tests.length).toBeGreaterThan(0);
      });
    });
  }
});
