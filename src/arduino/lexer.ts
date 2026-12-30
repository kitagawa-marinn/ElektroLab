export class SketchError extends Error {
  line: number;
  constructor(message: string, line: number) {
    super(message);
    this.line = line;
  }
}

export interface Token { t: 'num' | 'str' | 'char' | 'id' | 'op' | 'eof'; v: string; line: number }

const OPS = [
  '<<=', '>>=', '->', '++', '--', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '==', '!=', '<=', '>=', '&&', '||', '<<', '>>',
  '+', '-', '*', '/', '%', '=', '<', '>', '!', '&', '|', '^', '~', '?', ':', ';', ',', '.', '(', ')', '{', '}', '[', ']',
];
const ESC: Record<string, string> = { n: '\n', t: '\t', r: '\r', '0': '\0' };

function scan(src: string, firstLine: number): Token[] {
  const out: Token[] = [];
  let i = 0, line = firstLine;
  while (i < src.length) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (src.startsWith('//', i)) { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (src.startsWith('/*', i)) {
      const end = src.indexOf('*/', i + 2);
      if (end < 0) throw new SketchError('Komentar /* belum ditutup dengan */', line);
      line += src.slice(i, end).split('\n').length - 1;
      i = end + 2;
      continue;
    }
    const rest = src.slice(i);
    let m: RegExpMatchArray | null;
    if ((m = rest.match(/^(0x[0-9a-fA-F]+|0b[01]+|\d+\.?\d*([eE][+-]?\d+)?|\.\d+)[uUlLfF]*/))) {
      out.push({ t: 'num', v: m[0], line });
    } else if ((m = rest.match(/^[A-Za-z_]\w*/))) {
      out.push({ t: 'id', v: m[0], line });
    } else if (c === '"' || c === "'") {
      let j = i + 1, s = '';
      while (j < src.length && src[j] !== c && src[j] !== '\n') {
        if (src[j] === '\\') { s += ESC[src[j + 1]] ?? src[j + 1]; j += 2; } else s += src[j++];
      }
      if (src[j] !== c) throw new SketchError(`Tanda kutip ${c} belum ditutup`, line);
      out.push({ t: c === '"' ? 'str' : 'char', v: s, line });
      i = j + 1;
      continue;
    } else {
      const op = OPS.find((o) => src.startsWith(o, i));
      if (!op) throw new SketchError(`Karakter "${c}" tidak dikenali`, line);
      out.push({ t: 'op', v: op, line });
      i += op.length;
      continue;
    }
    i += m[0].length;
  }
  return out;
}

const MAX_EXPANDED = 40_000;
export const LIBRARIES = ['Arduino.h', 'Wire.h', 'SPI.h', 'Servo.h', 'ESP32Servo.h', 'LiquidCrystal_I2C.h', 'DHT.h', 'Adafruit_GFX.h', 'Adafruit_SSD1306.h', 'IRremote.h', 'IRremote.hpp', 'MPU6050_light.h',
  'BluetoothSerial.h', 'WiFi.h', 'ESP8266WiFi.h', 'WebServer.h', 'ESP8266WebServer.h'];

/** Tokenisasi + #define sederhana (tanpa argumen). `includes` diisi library yang dipakai. */
export function lex(source: string, includes: Set<string> = new Set()): Token[] {
  const macros = new Map<string, Token[]>();
  const lines = source.split('\n');
  const code = lines.map((text, n) => {
    const d = text.match(/^\s*#\s*(\w+)\s*(.*)$/);
    if (!d) return text;
    const [, directive, rest] = d;
    if (directive === 'define') {
      const m = rest.match(/^([A-Za-z_]\w*)(\(?)\s*(.*)$/);
      if (!m || m[2]) throw new SketchError('Simulator hanya mendukung #define NAMA nilai', n + 1);
      macros.set(m[1], scan(m[3], n + 1));
    } else if (directive === 'include') {
      const name = rest.match(/^[<"]([\w.]+)[>"]/)?.[1];
      if (/^BLE/.test(name ?? '')) throw new SketchError('BLE belum disimulasikan. Pakai BluetoothSerial (ESP32) atau WiFi.', n + 1);
      if (!name || !LIBRARIES.includes(name)) throw new SketchError(`Library ${name ?? ''} belum tersedia di simulator`, n + 1);
      includes.add(name);
    } else {
      throw new SketchError(`#${directive} belum didukung simulator`, n + 1);
    }
    return '';
  }).join('\n');

  let expanded = 0;
  const expand = (tokens: Token[], depth: number): Token[] =>
    tokens.flatMap((tk) => {
      const body = tk.t === 'id' ? macros.get(tk.v) : undefined;
      if (!body || depth > 8) return [tk];
      // #define yang saling memakai bisa mengembang berlipat ganda
      if ((expanded += body.length + 1) > MAX_EXPANDED) throw new SketchError('Kode menjadi terlalu besar setelah #define', tk.line);
      return expand(body.map((b) => ({ ...b, line: tk.line })), depth + 1);
    });

  const out = expand(scan(code, 1), 0)
    .filter((tk) => !(tk.t === 'id' && ['PROGMEM', 'IRAM_ATTR', 'ICACHE_RAM_ATTR'].includes(tk.v)))
    // tulisan biner gaya Arduino: B00100
    .map((tk): Token => (tk.t === 'id' && /^B[01]{1,8}$/.test(tk.v) ? { ...tk, t: 'num', v: `0b${tk.v.slice(1)}` } : tk));
  out.push({ t: 'eof', v: '', line: out.length ? out[out.length - 1].line : 1 });
  return out;
}
