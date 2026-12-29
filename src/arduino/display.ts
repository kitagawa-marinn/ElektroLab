// Model layar: LCD karakter 16x2 (chip HD44780) dan OLED 128x64 (SSD1306 + Adafruit_GFX).
import { glyph } from './font5x7.js';

export interface Screen {
  /** LCD: dua baris yang terlihat; OLED: kosong */
  lines: string[];
  backlight: boolean;
  /** karakter buatan sendiri (createChar): 8 karakter, tiap karakter 8 baris 5 bit */
  glyphs?: readonly number[][];
  cursor?: { col: number; row: number; underline: boolean; block: boolean } | null;
  /** OLED: 128x64 piksel, 1 = menyala */
  pixels?: Uint8Array;
}

const DDRAM = 40; // chip LCD menyimpan 40 karakter per baris, yang terlihat 16 atau 20

export class Lcd {
  address = 0x27;
  ready = false;
  private backlight = false;
  /** ukuran yang ditulis di kode: LiquidCrystal_I2C lcd(0x27, cols, rows) */
  private cols = 16;
  private rows = 2;
  private ram = [blank(), blank()];
  private col = 0;
  private row = 0;
  private shift = 0;
  private step = 1;
  private follow = false;
  private visible = true;
  private underline = false;
  private blinking = false;
  private glyphs: number[][] = Array.from({ length: 8 }, () => new Array<number>(8).fill(0));

  private clear() {
    this.ram = [blank(), blank()];
    this.col = this.row = this.shift = 0;
    this.step = 1;
  }

  private put(code: number) {
    this.ram[this.row][this.col] = code;
    this.col += this.step;
    if (this.col >= DDRAM) { this.col = 0; this.row ^= 1; }
    if (this.col < 0) { this.col = DDRAM - 1; this.row ^= 1; }
    if (this.follow) this.shift = wrap(this.shift + this.step);
  }

  command(method: string, args: number[], text: string, data?: ArrayLike<unknown>) {
    switch (method) {
      case 'config': // LiquidCrystal_I2C lcd(alamat, kolom, baris)
        this.address = Math.trunc(args[0]) || 0x27;
        this.cols = Math.max(8, Math.min(DDRAM, Math.trunc(args[1]) || 16));
        this.rows = Math.max(1, Math.min(4, Math.trunc(args[2]) || 2));
        break;
      case 'init': case 'begin': this.clear(); this.ready = true; this.visible = true; break;
      case 'clear': this.clear(); break;
      case 'home': this.col = this.row = this.shift = 0; break;
      case 'backlight': this.backlight = true; break;
      case 'noBacklight': this.backlight = false; break;
      case 'setCursor': {
        // baris 3 dan 4 adalah lanjutan baris 1 dan 2 di dalam chip
        const row = Math.max(0, Math.min(this.rows - 1, Math.trunc(args[1]) || 0));
        this.col = wrap((row >> 1) * this.cols + Math.max(0, Math.min(DDRAM - 1, Math.trunc(args[0]) || 0)));
        this.row = row & 1;
        break;
      }
      case 'print': case 'write':
        for (const ch of text.slice(0, 200)) if (ch !== '\n' && ch !== '\r') this.put(ch.charCodeAt(0));
        break;
      case 'scrollDisplayLeft': this.shift = wrap(this.shift + 1); break;
      case 'scrollDisplayRight': this.shift = wrap(this.shift - 1); break;
      case 'autoscroll': this.follow = true; break;
      case 'noAutoscroll': this.follow = false; break;
      case 'leftToRight': this.step = 1; break;
      case 'rightToLeft': this.step = -1; break;
      case 'display': this.visible = true; break;
      case 'noDisplay': this.visible = false; break;
      case 'cursor': this.underline = true; break;
      case 'noCursor': this.underline = false; break;
      case 'blink': this.blinking = true; break;
      case 'noBlink': this.blinking = false; break;
      case 'createChar': {
        const slot = (Math.trunc(args[0]) || 0) & 7;
        const rows = Array.from({ length: 8 }, (_, i) => Number(data?.[i] ?? 0) & 31);
        this.glyphs = this.glyphs.map((g, i) => (i === slot ? rows : g));
        break;
      }
    }
  }

  /** yang terlihat di kaca berukuran `width` x `height` pada waktu tertentu (mikrodetik) */
  view(time: number, width = 16, height = 2): Screen {
    const on = this.visible && this.ready;
    const lines = Array.from({ length: height }, (_, row) => {
      const start = this.shift + (row >> 1) * width;
      return on ? String.fromCharCode(...Array.from({ length: width }, (_, i) => this.ram[row & 1][wrap(start + i)])) : ' '.repeat(width);
    });
    let col = wrap(this.col - this.shift), row = this.row;
    if (height > 2 && col >= width && col < 2 * width) { col -= width; row += 2; }
    const block = this.blinking && Math.floor(time / 500_000) % 2 === 0;
    return {
      lines, backlight: this.backlight, glyphs: this.glyphs,
      cursor: on && col < width && (this.underline || block) ? { col, row, underline: this.underline, block } : null,
    };
  }
}
const blank = () => new Array<number>(DDRAM).fill(32);
const wrap = (col: number) => ((col % DDRAM) + DDRAM) % DDRAM;

export const OLED_W = 128;
export const OLED_H = 64;
const SCROLL_US = 30_000; // gulir bawaan chip: kira-kira 1 piksel tiap 30 ms
const int = (v: number) => Math.max(-32768, Math.min(32767, Math.trunc(v) || 0));

export class Oled {
  address = 0x3c;
  ready = false;
  /** sudah menggambar ke buffer / sudah memanggil display() */
  drew = false;
  shown = false;
  /** mencoba menulis teks sebelum setTextColor() */
  uncolored = false;
  private buffer = new Uint8Array(OLED_W * OLED_H);
  private front = new Uint8Array(OLED_W * OLED_H);
  private x = 0;
  private y = 0;
  private sx = 1;
  private sy = 1;
  private color: number | null = null;
  private background: number | null = null;
  private wrapText = true;
  private flipped = false;
  private inverted = false;
  private scroll: { dx: number; dy: number; from: number; to: number; at: number } | null = null;
  private version = 0;
  private cache: { key: string; pixels: Uint8Array } | null = null;
  private cost = 0;

  private pixel(x: number, y: number, color: number) {
    this.cost++; // juga untuk piksel di luar layar, supaya perulangan liar tidak membekukan halaman
    if (x < 0 || y < 0 || x >= OLED_W || y >= OLED_H) return;
    const at = this.flipped ? (OLED_H - 1 - y) * OLED_W + (OLED_W - 1 - x) : y * OLED_W + x;
    if (color === 1) this.buffer[at] = 1;
    else if (color === 0) this.buffer[at] = 0;
    else if (color === 2) this.buffer[at] ^= 1;
  }

  private rect(x: number, y: number, w: number, h: number, color: number) {
    for (let j = Math.max(0, y); j < Math.min(OLED_H, y + h); j++)
      for (let i = Math.max(0, x); i < Math.min(OLED_W, x + w); i++) this.pixel(i, j, color);
  }

  private line(x0: number, y0: number, x1: number, y1: number, color: number) {
    const steps = Math.min(2000, Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)));
    for (let i = 0; i <= steps; i++) {
      const t = steps ? i / steps : 0;
      this.pixel(Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t), color);
    }
  }

  /** lingkaran; `corners` memilih seperempat bagian, dipakai juga untuk kotak bersudut bulat */
  private circle(cx: number, cy: number, r: number, color: number, fill: boolean, corners = 15, stretchX = 0, stretchY = 0) {
    r = Math.min(Math.max(0, r), 200);
    this.cost += (r * r) >> 2;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const d = Math.sqrt(dx * dx + dy * dy);
        if (fill ? d > r + 0.4 : Math.abs(d - r) > 0.5) continue;
        const quarter = dy <= 0 ? (dx <= 0 ? 1 : 2) : dx >= 0 ? 4 : 8;
        if (corners & quarter) this.pixel(cx + dx + (dx > 0 ? stretchX : 0), cy + dy + (dy > 0 ? stretchY : 0), color);
      }
    }
  }

  private roundRect(x: number, y: number, w: number, h: number, r: number, color: number, fill: boolean) {
    if (w <= 0 || h <= 0) return;
    r = Math.max(0, Math.min(r, (Math.min(w, h) - 1) >> 1));
    if (fill) {
      for (let j = Math.max(0, y); j < Math.min(OLED_H, y + h); j++) {
        const edge = Math.max(0, y + r - j, j - (y + h - 1 - r));
        const inset = edge ? r - Math.round(Math.sqrt(Math.max(0, r * r - edge * edge))) : 0;
        this.rect(x + inset, j, w - inset * 2, 1, color);
      }
      return;
    }
    this.line(x + r, y, x + w - 1 - r, y, color);
    this.line(x + r, y + h - 1, x + w - 1 - r, y + h - 1, color);
    this.line(x, y + r, x, y + h - 1 - r, color);
    this.line(x + w - 1, y + r, x + w - 1, y + h - 1 - r, color);
    this.circle(x + r, y + r, r, color, false, 15, w - 1 - 2 * r, h - 1 - 2 * r);
  }

  private triangle(p: number[], color: number, fill: boolean) {
    const [x0, y0, x1, y1, x2, y2] = p;
    const edges = [[x0, y0, x1, y1], [x1, y1, x2, y2], [x2, y2, x0, y0]];
    if (fill) {
      for (let y = Math.max(0, Math.min(y0, y1, y2)); y <= Math.min(OLED_H - 1, Math.max(y0, y1, y2)); y++) {
        const xs = edges.filter(([, a, , b]) => a !== b && y >= Math.min(a, b) && y <= Math.max(a, b))
          .map(([ax, ay, bx, by]) => Math.round(ax + ((bx - ax) * (y - ay)) / (by - ay)));
        if (xs.length) this.rect(Math.min(...xs), y, Math.max(...xs) - Math.min(...xs) + 1, 1, color);
      }
    }
    for (const [ax, ay, bx, by] of edges) this.line(ax, ay, bx, by, color);
  }

  private char(x: number, y: number, code: number, color: number, background: number, sx: number, sy: number) {
    const columns = glyph(code);
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 8; j++) {
        const on = i < 5 && (columns[i] >> j) & 1;
        if (on) this.rect(x + i * sx, y + j * sy, sx, sy, color);
        else if (background !== color) this.rect(x + i * sx, y + j * sy, sx, sy, background);
      }
    }
  }

  private text(value: string) {
    if (this.color === null) this.uncolored = true;
    for (const ch of value.slice(0, 500)) {
      if (ch === '\r') continue;
      if (ch === '\n') { this.x = 0; this.y = int(this.y + 8 * this.sy); continue; }
      if (this.wrapText && this.x + 6 * this.sx > OLED_W) { this.x = 0; this.y = int(this.y + 8 * this.sy); }
      // di alat asli teks tanpa setTextColor() tidak tampak
      if (this.color !== null) this.char(this.x, this.y, ch.charCodeAt(0), this.color, this.background ?? this.color, this.sx, this.sy);
      this.x = int(this.x + 6 * this.sx);
    }
  }

  /** ukuran kotak teks, seperti getTextBounds() */
  bounds(value: string, x: number, y: number): [number, number, number, number] {
    let cx = int(x), rows = 1, widest = 0;
    for (const ch of value.slice(0, 500)) {
      if (ch === '\n') { cx = 0; rows++; continue; }
      if (this.wrapText && cx + 6 * this.sx > OLED_W) { cx = 0; rows++; }
      cx += 6 * this.sx;
      widest = Math.max(widest, cx - (rows > 1 ? 0 : int(x)));
    }
    return [int(x), int(y), widest, value ? rows * 8 * this.sy : 0];
  }

  /** jalankan satu perintah; `cost` = perkiraan lamanya dalam mikrodetik */
  command(method: string, args: number[], value: string, data: ArrayLike<unknown> | undefined, time: number): { value: number; cost: number } {
    const a = args.map(int);
    this.cost = 0;
    let result = 0;
    let us = 0;
    let draws = true;
    switch (method) {
      case 'begin': this.address = a[1] || 0x3c; this.ready = true; this.buffer.fill(0); result = 1; draws = false; break;
      case 'display': this.front.set(this.buffer); this.shown = true; this.version++; us = 25_000; draws = false; break;
      case 'clearDisplay': this.buffer.fill(0); this.x = this.y = 0; us = 100; break;
      case 'setTextSize': this.sx = Math.max(1, Math.min(10, a[0])); this.sy = Math.max(1, Math.min(10, a[1] ?? a[0])); draws = false; break;
      case 'setTextColor': this.color = a[0]; this.background = a.length > 1 ? a[1] : null; draws = false; break;
      case 'setCursor': this.x = a[0]; this.y = a[1]; draws = false; break;
      case 'setTextWrap': this.wrapText = !!a[0]; draws = false; break;
      case 'setRotation': this.flipped = (a[0] & 3) === 2; draws = false; break;
      case 'print': this.text(value); break;
      case 'println': this.text(value + '\n'); break;
      case 'write': this.text(value); break;
      case 'drawPixel': this.pixel(a[0], a[1], a[2]); break;
      case 'drawLine': this.line(a[0], a[1], a[2], a[3], a[4]); break;
      case 'drawFastHLine': this.rect(a[0], a[1], a[2], 1, a[3]); break;
      case 'drawFastVLine': this.rect(a[0], a[1], 1, a[2], a[3]); break;
      case 'drawRect': this.roundRect(a[0], a[1], a[2], a[3], 0, a[4], false); break;
      case 'fillRect': this.rect(a[0], a[1], a[2], a[3], a[4]); break;
      case 'fillScreen': this.rect(0, 0, OLED_W, OLED_H, a[0]); break;
      case 'drawCircle': this.circle(a[0], a[1], a[2], a[3], false); break;
      case 'fillCircle': this.circle(a[0], a[1], a[2], a[3], true); break;
      case 'drawRoundRect': this.roundRect(a[0], a[1], a[2], a[3], a[4], a[5], false); break;
      case 'fillRoundRect': this.roundRect(a[0], a[1], a[2], a[3], a[4], a[5], true); break;
      case 'drawTriangle': this.triangle(a, a[6], false); break;
      case 'fillTriangle': this.triangle(a, a[6], true); break;
      case 'drawChar': this.char(a[0], a[1], a[2] & 255, a[3], a[4], Math.max(1, Math.min(10, a[5])), Math.max(1, Math.min(10, a[6] ?? a[5]))); break;
      case 'drawBitmap': {
        const [x, y, , w, h, color] = a;
        const stride = Math.ceil(Math.max(0, w) / 8);
        this.cost += (Math.max(0, Math.min(w, 256)) * Math.max(0, Math.min(h, 256))) >> 3;
        for (let j = 0; j < Math.min(h, 256); j++) {
          for (let i = 0; i < Math.min(w, 256); i++) {
            const on = (Number(data?.[j * stride + (i >> 3)] ?? 0) >> (7 - (i & 7))) & 1;
            if (on) this.pixel(x + i, y + j, color);
            else if (a.length > 6) this.pixel(x + i, y + j, a[6]);
          }
        }
        break;
      }
      case 'startscrollright': case 'startscrollleft': case 'startscrolldiagright': case 'startscrolldiagleft':
        this.scroll = {
          dx: method.endsWith('right') ? 1 : -1, dy: method.includes('diag') ? 1 : 0,
          from: Math.max(0, Math.min(7, a[0])) * 8, to: Math.max(0, Math.min(7, a[1])) * 8 + 7, at: time,
        };
        this.version++;
        draws = false;
        break;
      case 'stopscroll': this.scroll = null; this.version++; draws = false; break;
      case 'invertDisplay': this.inverted = !!a[0]; this.version++; draws = false; break;
      case 'getPixel': result = this.buffer[a[1] * OLED_W + a[0]] ?? 0; draws = false; break;
      case 'width': result = OLED_W; draws = false; break;
      case 'height': result = OLED_H; draws = false; break;
      case 'getCursorX': result = this.x; draws = false; break;
      case 'getCursorY': result = this.y; draws = false; break;
      default: draws = false;
    }
    if (draws) this.drew = true;
    return { value: result, cost: us || Math.round(this.cost / 4) };
  }

  /** gambar yang tampak di kaca; array yang sama dikembalikan selama gambarnya tidak berubah */
  view(time: number): Screen {
    const s = this.scroll;
    const steps = s ? Math.floor((time - s.at) / SCROLL_US) : 0;
    const key = `${this.version}:${steps}`;
    if (this.cache?.key !== key) {
      const pixels = new Uint8Array(OLED_W * OLED_H);
      for (let y = 0; y < OLED_H; y++) {
        const row = s?.dy ? (y + steps) % OLED_H : y;
        const move = s && row >= s.from && row <= s.to ? (s.dx * steps) % OLED_W : 0;
        for (let x = 0; x < OLED_W; x++) pixels[y * OLED_W + x] = this.front[row * OLED_W + ((x - move + OLED_W) % OLED_W)] ^ (this.inverted ? 1 : 0);
      }
      this.cache = { key, pixels };
    }
    return { lines: [], backlight: false, pixels: this.cache.pixels };
  }
}

export const blankOled = (): Screen => ({ lines: [], backlight: false, pixels: new Uint8Array(OLED_W * OLED_H) });
