// Ekspor/impor rangkaian. File dari luar tidak dipercaya, jadi semua isinya diperiksa.
import { allHoles, boardPins, COLS } from './board.js';
import { asBoard, BOARD_IDS, BOARDS, type BoardId } from './boards.js';
import { MODULE_PINS, PIN_COUNT, type LedColor, type Part, type PartProps, type PartType } from './types.js';

// papan hanya punya 420 lubang, jadi 250 komponen sudah lebih dari yang muat
export const MAX_PARTS = 250;
export const MAX_CODE = 50_000;
const VALID = Object.fromEntries(BOARD_IDS.map((b) => [b, new Set([...allHoles(), ...boardPins(b)])])) as Record<BoardId, Set<string>>;
const RANGES: [keyof PartProps, number, number][] = [
  ['ohms', 1, 10_000_000], ['pos', 0, 1], ['light', 0, 1], ['distance', 2, 500], ['temperature', -10, 100],
  ['humidity', 0, 100], ['gas', 0, 1], ['moisture', 0, 1], ['capacitance', 1, 10_000], ['inductance', 0.1, 10_000], ['sound', 0, 1], ['level', 0, 1],
  ['angleX', -90, 90], ['angleY', -90, 90], ['angleZ', -180, 180], ['x', 0, 1], ['y', 0, 1], ['rain', 0, 1], ['address', 8, 119],
];
const LED_COLORS: LedColor[] = ['merah', 'kuning', 'hijau', 'biru'];

function cleanProps(raw: unknown): PartProps {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, min, max] of RANGES) {
    const v = src[key];
    if (typeof v === 'number' && Number.isFinite(v)) out[key] = Math.min(max, Math.max(min, v));
  }
  if (typeof src.color === 'string' && /^#[0-9a-f]{6}$/i.test(src.color)) out.color = src.color;
  if (LED_COLORS.includes(src.ledColor as LedColor)) out.ledColor = src.ledColor;
  if (typeof src.motion === 'boolean') out.motion = src.motion;
  if (typeof src.detected === 'boolean') out.detected = src.detected;
  if (typeof src.on === 'boolean') out.on = src.on;
  return out as PartProps; // "pressed" sengaja dibuang
}

export function cleanParts(raw: unknown, board: BoardId = 'uno'): Part[] {
  if (!Array.isArray(raw)) throw new Error('Daftar komponen tidak ditemukan.');
  if (raw.length > MAX_PARTS) throw new Error(`Terlalu banyak komponen (maksimal ${MAX_PARTS}).`);
  const used = new Set<string>();
  return raw.map((item, i): Part => {
    const type = item?.type as PartType;
    if (!Object.hasOwn(PIN_COUNT, type)) throw new Error(`Komponen ke-${i + 1} tidak dikenal.`);
    const pins = item.pins as unknown;
    if (!Array.isArray(pins) || pins.length !== PIN_COUNT[type] || !pins.every((p) => typeof p === 'string' && VALID[board].has(p)))
      throw new Error(`Kaki komponen ke-${i + 1} tidak valid untuk ${BOARDS[board].name}.`);
    for (const p of pins as string[]) {
      if (used.has(p)) throw new Error('Ada dua kaki di satu lubang.');
      used.add(p);
    }
    if (MODULE_PINS[type]) {
      const first = /^b:([a-j])(\d+)$/.exec(pins[0]);
      const col = Number(first?.[2]);
      if (!first || col + pins.length - 1 > COLS || pins.some((p, k) => p !== `b:${first[1]}${col + k}`))
        throw new Error(`Modul ke-${i + 1} harus di kolom berurutan.`);
    }
    return { id: `p${i + 1}`, type, pins: [...(pins as string[])], props: cleanProps(item.props) };
  });
}

export interface Project { lessonId: string; parts: Part[]; code: string; board?: BoardId }

export function exportProject(project: Project): string {
  return JSON.stringify({ app: 'elektrolab', version: 1, ...project }, null, 2);
}

export function importProject(text: string): Project {
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('File bukan JSON yang benar.');
  }
  if (data?.app !== 'elektrolab' || data.version !== 1) throw new Error('Ini bukan file rangkaian ElektroLab.');
  if (typeof data.code !== 'string' || data.code.length > MAX_CODE) throw new Error('Kode di dalam file terlalu panjang atau tidak ada.');
  const board = asBoard(data.board); // file lama tidak menyebut papan: Uno
  return { lessonId: typeof data.lessonId === 'string' ? data.lessonId : 'bebas', board, parts: cleanParts(data.parts, board), code: data.code };
}
