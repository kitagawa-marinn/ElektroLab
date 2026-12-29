// Menggambar isi layar LCD / OLED ke kanvas; dipakai model 3D dan pratinjau 2D.
import { OLED_H, OLED_W, type Screen } from '../arduino/display';
import { glyph } from '../arduino/font5x7';

export type ScreenKind = 'lcd' | 'lcd2004' | 'oled';
const GRID = { lcd: [16, 2], lcd2004: [20, 4] } as const;
export const screenSize = (kind: ScreenKind) =>
  kind === 'oled' ? { width: 512, height: 256 } : { width: GRID[kind][0] * 31 + 16, height: GRID[kind][1] * 66 + 12 };
/** berubah bila isi layar berubah (piksel OLED dibandingkan lewat array-nya) */
export const textKey = (s?: Screen) =>
  s && !s.pixels ? `${s.lines.join('\n')}|${s.backlight}|${JSON.stringify(s.cursor)}|${s.glyphs?.join(';')}` : '';

export function drawScreen(canvas: HTMLCanvasElement, kind: ScreenKind, screen: Screen | undefined, powered: boolean) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  if (kind === 'oled') {
    ctx.fillStyle = '#05080c';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const scale = canvas.width / OLED_W;
    ctx.fillStyle = '#cfeaff';
    ctx.beginPath();
    screen?.pixels?.forEach((on, i) => {
      if (on && i < OLED_W * OLED_H) ctx.rect((i % OLED_W) * scale, Math.floor(i / OLED_W) * scale, scale, scale);
    });
    ctx.fill();
    return;
  }
  const light = !!screen?.backlight;
  ctx.fillStyle = light ? '#2451d6' : powered ? '#1b2c63' : '#17203a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const [cols, rows] = GRID[kind];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      // baris yang lebih pendek dari layar (atau belum ada) digambar kosong
      const raw = screen?.lines[row]?.charCodeAt(col) ?? 32;
      const code = Number.isNaN(raw) ? 32 : raw;
      const x = 8 + col * 31, y = 11 + row * 66;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
      ctx.fillRect(x - 1, y - 1, 27, 58);
      ctx.fillStyle = light ? '#f2f6ff' : '#5b6fa8';
      const custom = code < 8 ? screen?.glyphs?.[code] : undefined;
      const columns = custom ? null : glyph(code < 8 ? 32 : code);
      const at = screen?.cursor && screen.cursor.row === row && screen.cursor.col === col ? screen.cursor : null;
      for (let i = 0; i < 5; i++) {
        for (let j = 0; j < 8; j++) {
          const on = at?.block || (at?.underline && j === 7) || (custom ? (custom[j] >> (4 - i)) & 1 : (columns![i] >> j) & 1);
          if (on) ctx.fillRect(x + i * 5, y + j * 7, 4.6, 6.4);
        }
      }
    }
  }
}
