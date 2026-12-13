// Geometri breadboard & Arduino. Satu satuan = jarak antar lubang (2,54 mm).
export const COLS = 30;
export const ROW_Z: Record<string, number> = {
  j: -5.5, i: -4.5, h: -3.5, g: -2.5, f: -1.5,
  e: 1.5, d: 2.5, c: 3.5, b: 4.5, a: 5.5,
};
export const RAIL_Z: Record<string, number> = { tp: -8.8, tn: -7.6, bp: 7.6, bn: 8.8 };
export const colX = (col: number) => col - (COLS + 1) / 2;

// Arduino diletakkan di belakang breadboard agar keduanya tampak besar di layar.
export const ARD = { x: -2, z: -22, w: 27, d: 21 };

export interface ArdPin { name: string; label: string; x: number; z: number; usable: boolean }

const topZ = ARD.z - 9.4;
const botZ = ARD.z + 9.4;
const right = ARD.x + ARD.w / 2;

function buildArdPins(): ArdPin[] {
  const pins: ArdPin[] = [];
  const top = (name: string, label: string, offset: number, usable = true) =>
    pins.push({ name, label, x: right - offset, z: topZ, usable });
  for (let d = 0; d <= 7; d++) top(`D${d}`, String(d), 1.5 + d * 1.2);
  for (let d = 8; d <= 13; d++) top(`D${d}`, String(d), 11.8 + (d - 8) * 1.2);
  top('GND3', 'GND', 19);
  top('AREF', 'AREF', 20.2, false);
  for (let a = 0; a <= 5; a++)
    pins.push({ name: `A${a}`, label: `A${a}`, x: right - 8.5 + a * 1.3, z: botZ, usable: true });
  const power: [string, string, boolean][] = [
    ['VIN', 'VIN', false], ['GND2', 'GND', true], ['GND1', 'GND', true], ['5V', '5V', true], ['3V3', '3V3', true], ['RST', 'RST', false],
  ];
  power.forEach(([name, label, usable], i) =>
    pins.push({ name, label, x: right - 10.8 - i * 1.3, z: botZ, usable }));
  return pins;
}
export const ARD_PINS = buildArdPins();

export const holeId = (row: string, col: number) => `b:${row}${col}`;
export const railId = (rail: string, col: number) => `r:${rail}:${col}`;

export function pinPosition(id: string): [number, number, number] {
  if (id.startsWith('b:')) return [colX(Number(id.slice(3))), 0, ROW_Z[id[2]]];
  if (id.startsWith('r:')) {
    const [, rail, col] = id.split(':');
    return [colX(Number(col)), 0, RAIL_Z[rail]];
  }
  const p = ARD_PINS.find((q) => `ard:${q.name}` === id)!;
  return [p.x, 0.6, p.z];
}

/** Kelompok lubang yang tersambung di dalam breadboard. */
export function stripKey(id: string): string {
  if (id.startsWith('b:')) {
    const half = 'abcde'.includes(id[2]) ? 'bawah' : 'atas';
    return `strip:${half}:${id.slice(3)}`;
  }
  if (id.startsWith('r:')) return `rail:${id.split(':')[1]}`;
  if (id.startsWith('ard:GND')) return 'ard:GND';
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

export function describePin(id: string): string {
  if (id.startsWith('b:')) return `Lubang ${id.slice(2)}`;
  if (id.startsWith('r:')) {
    const [, rail, col] = id.split(':');
    return `Jalur ${rail.endsWith('p') ? '+' : '−'} ${rail.startsWith('t') ? 'atas' : 'bawah'}, kolom ${col}`;
  }
  return `Arduino ${id.slice(4).replace(/GND\d/, 'GND')}`;
}
