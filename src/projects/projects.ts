// Daftar projek (data murni, tanpa 3D). Adegan 3D tiap projek ada di scenes.ts.
import { BOARDS, type BoardId } from '../sim/boards.js';
import type { Part } from '../sim/types.js';
import { tanaman } from './defs/tanaman.js';
import { palang } from './defs/palang.js';
import { lalu_lintas } from './defs/lalu-lintas.js';
import { cuaca } from './defs/cuaca.js';
import { kipas } from './defs/kipas.js';
import { rover } from './defs/rover.js';
import { alarm } from './defs/alarm.js';
import { lorong } from './defs/lorong.js';
import { papan_lcd } from './defs/papan-lcd.js';
import { oled } from './defs/oled.js';
import { rgb } from './defs/rgb.js';
import type { Project } from './types.js';

export type { BuildStep, Input, Material, Project } from './types.js';
export const PROJECT_PREFIX = 'proj:';
export const isProjectId = (id: string) => id.startsWith(PROJECT_PREFIX);

export const PROJECTS: Project[] = [
  tanaman,
  palang,
  lalu_lintas,
  cuaca,
  kipas,
  rover,
  alarm,
  lorong,
  papan_lcd,
  oled,
  rgb,
];

export const projectById = (id: string) => PROJECTS.find((p) => p.id === id);
export const projectOf = (lessonId: string) => (isProjectId(lessonId) ? projectById(lessonId.slice(PROJECT_PREFIX.length)) : undefined);
export const boardName = (board: BoardId) => BOARDS[board].name;

/** isi awal ruang kerja projek: rangkaian lengkap dan programnya */
export function stateOf(p: Project): { parts: Part[]; code: string; board: BoardId } {
  return { parts: structuredClone(p.parts), code: p.code, board: p.board };
}
/** pengenal rangkaian, untuk membuang simpanan lama yang bentuknya sudah berbeda */
export const signature = (p: Project) => p.parts.map((q) => q.id).join(',');
