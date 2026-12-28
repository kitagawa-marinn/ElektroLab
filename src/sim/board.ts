// Geometri breadboard & papan. Satu satuan = jarak antar lubang (2,54 mm).
import { BOARDS, type BoardId } from './boards.js';

export const COLS = 30;
export const ROW_Z: Record<string, number> = {
  j: -5.5, i: -4.5, h: -3.5, g: -2.5, f: -1.5,
  e: 1.5, d: 2.5, c: 3.5, b: 4.5, a: 5.5,
};
export const RAIL_Z: Record<string, number> = { tp: -8.8, tn: -7.6, bp: 7.6, bn: 8.8 };
export const colX = (col: number) => col - (COLS + 1) / 2;

export const holeId = (row: string, col: number) => `b:${row}${col}`;
export const railId = (rail: string, col: number) => `r:${rail}:${col}`;

export function pinPosition(id: string, board: BoardId = 'uno'): [number, number, number] {
  if (id.startsWith('b:')) return [colX(Number(id.slice(3))), 0, ROW_Z[id[2]]];
  if (id.startsWith('r:')) {
    const [, rail, col] = id.split(':');
    return [colX(Number(col)), 0, RAIL_Z[rail]];
  }
  const p = BOARDS[board].pins.find((q) => `ard:${q.name}` === id);
  return p ? [p.x, 0.6, p.z] : [0, 0, 0];
}

/** Kelompok lubang yang tersambung di dalam breadboard. */
export function stripKey(id: string): string {
  if (id.startsWith('b:')) {
    const half = 'abcde'.includes(id[2]) ? 'bawah' : 'atas';
    return `strip:${half}:${id.slice(3)}`;
  }
  if (id.startsWith('r:')) return `rail:${id.split(':')[1]}`;
  if (id.startsWith('ard:GND')) return 'ard:GND';
  if (id.startsWith('ard:3V3')) return 'ard:3V3';
  return id;
}

export function allHoles(): string[] {
  const out: string[] = [];
  for (let c = 1; c <= COLS; c++) {
    for (const row of Object.keys(ROW_Z)) out.push(holeId(row, c));
    for (const rail of Object.keys(RAIL_Z)) out.push(railId(rail, c));
  }
  return out;
}

export function describePin(id: string, board: BoardId = 'uno'): string {
  if (id.startsWith('b:')) return `Lubang ${id.slice(2)}`;
  if (id.startsWith('r:')) {
    const [, rail, col] = id.split(':');
    return `Jalur ${rail.endsWith('p') ? '+' : '−'} ${rail.startsWith('t') ? 'atas' : 'bawah'}, kolom ${col}`;
  }
  const spec = BOARDS[board];
  return `${spec.host} ${spec.pinLabel(id.slice(4))}`;
}

/** id semua kaki papan yang bisa disambung kabel */
export const boardPins = (board: BoardId) => BOARDS[board].pins.filter((p) => p.usable).map((p) => `ard:${p.name}`);
