import { addressOf, commandOf, necFrame, reverseBits } from './ir.js';
import { SketchError } from './lexer.js';
import { OBJECT_TYPES, parse, type Expr, type Func, type Program, type Stmt, type Type } from './parser.js';

const MAX_ARRAY = 4096;

export interface Host {
  /** konstanta yang nilainya bergantung papan */
  constants?: Record<string, number>;
  wideInt?: boolean;
  pinMode(pin: number, mode: number): void;
  digitalWrite(pin: number, value: number): void;
  digitalRead(pin: number): number;
  analogRead(pin: number): number;
  analogWrite(pin: number, value: number): void;
  tone(pin: number, freq: number, durationMs?: number): void;
  noTone(pin: number): void;
  micros(): number;
  print(text: string): void;
  /** lama pulsa HIGH dalam mikrodetik, 0 bila tidak ada */
  pulseIn(pin: number): number;
  dht(pin: number): { temperature: number; humidity: number } | null;
  servoCreate(): number;
  servoAttach(servo: number, pin: number | null): void;
  servoWrite(servo: number, angle: number): void;
  servoRead(servo: number): { angle: number; attached: boolean };
  /** tiap objek layar di kode punya pegangan sendiri, jadi isinya terpisah */
  lcdCreate(address: number, cols: number, rows: number): number;
  lcd(screen: number, method: string, args: number[], text: string, data?: readonly unknown[]): void;
  oledCreate(): number;
  oled(screen: number, method: string, args: number[], text: string, data?: readonly unknown[]): { value: number; cost: number };
  textBounds(screen: number, text: string, x: number, y: number): [number, number, number, number];
  /** perintah Wire mentah (bus I2C) */
  wire(method: string, args: number[]): number;
  /** penerima atau pemancar IR mulai dipakai; `pin` null = pin bawaan library (3) */
  irBegin(role: 'receive' | 'send', pin: number | null): void;
  irDecode(): boolean;
  /** data terakhir yang diterima, susunan decodedRawData */
  irData(): number;
  irResume(): void;
  irSend(raw: number): void;
  mpu(method: string): number;
}

/** yang dikeluarkan program saat berjalan: jeda (mikrodetik) atau 0 = satu langkah */
export type Run<T = void> = Generator<number, T, void>;

type Value = number | string | Value[];
interface Slot { type: Type; value: Value; isConst: boolean }

/** isi array char sampai karakter nol */
const cstr = (v: readonly Value[]) => {
  const end = v.indexOf(0);
  return String.fromCharCode(...v.slice(0, end < 0 ? v.length : end).slice(0, 1000).map((c) => Number(c) & 255));
};
const chars = (s: string): number[] => [...s.split('').map((c) => c.charCodeAt(0)), 0];

const CONSTANTS: Record<string, [number, Type]> = {
  HIGH: [1, 'int'], LOW: [0, 'int'], INPUT: [0, 'int'], OUTPUT: [1, 'int'], INPUT_PULLUP: [2, 'int'],
  true: [1, 'bool'], false: [0, 'bool'], LED_BUILTIN: [13, 'int'], PI: [Math.PI, 'float'],
  A0: [14, 'int'], A1: [15, 'int'], A2: [16, 'int'], A3: [17, 'int'], A4: [18, 'int'], A5: [19, 'int'], A6: [20, 'int'], A7: [21, 'int'],
  DEC: [10, 'int'], HEX: [16, 'int'], BIN: [2, 'int'], DHT11: [11, 'int'], DHT22: [22, 'int'],
  TWO_PI: [Math.PI * 2, 'float'], HALF_PI: [Math.PI / 2, 'float'], Wire: [0, 'int'],
  WHITE: [1, 'int'], BLACK: [0, 'int'], INVERSE: [2, 'int'], SSD1306_WHITE: [1, 'int'], SSD1306_BLACK: [0, 'int'], SSD1306_INVERSE: [2, 'int'],
  SSD1306_SWITCHCAPVCC: [2, 'int'], SSD1306_EXTERNALVCC: [1, 'int'],
  ENABLE_LED_FEEDBACK: [1, 'bool'], DISABLE_LED_FEEDBACK: [0, 'bool'], IRDATA_FLAGS_IS_REPEAT: [1, 'int'],
};

// nilai yang bisa dibaca dari IrReceiver.decodedIRData
const IR_FIELDS: Record<string, Type> = {
  'IrReceiver.decodedIRData.command': 'uint', 'IrReceiver.decodedIRData.address': 'uint',
  'IrReceiver.decodedIRData.decodedRawData': 'ulong', 'IrReceiver.decodedIRData.flags': 'byte',
};

// nama -> [jumlah argumen min, maks, tipe hasil]
const BUILTINS: Record<string, [number, number, Type]> = {
  pinMode: [2, 2, 'void'], digitalWrite: [2, 2, 'void'], digitalRead: [1, 1, 'int'], analogRead: [1, 1, 'int'],
  analogWrite: [2, 2, 'void'], delay: [1, 1, 'void'], delayMicroseconds: [1, 1, 'void'], millis: [0, 0, 'ulong'],
  micros: [0, 0, 'ulong'], tone: [2, 3, 'void'], noTone: [1, 1, 'void'], map: [5, 5, 'long'], constrain: [3, 3, 'int'],
  min: [2, 2, 'int'], max: [2, 2, 'int'], abs: [1, 1, 'int'], random: [1, 2, 'long'], randomSeed: [1, 1, 'void'],
  sqrt: [1, 1, 'float'], pow: [2, 2, 'float'], round: [1, 1, 'long'],
  isnan: [1, 1, 'bool'], pulseIn: [2, 3, 'long'], F: [1, 1, 'String'],
  'Serial.begin': [1, 1, 'void'], 'Serial.print': [1, 2, 'void'], 'Serial.println': [0, 2, 'void'],
  'Wire.begin': [0, 3, 'void'], 'Wire.setClock': [1, 1, 'void'], 'Wire.beginTransmission': [1, 1, 'void'],
  'Wire.write': [1, 2, 'int'], 'Wire.endTransmission': [0, 1, 'byte'], 'Wire.requestFrom': [2, 3, 'byte'],
  'Wire.available': [0, 0, 'int'], 'Wire.read': [0, 0, 'int'],
  sin: [1, 1, 'float'], cos: [1, 1, 'float'], tan: [1, 1, 'float'], atan2: [2, 2, 'float'], floor: [1, 1, 'long'], ceil: [1, 1, 'long'],
  radians: [1, 1, 'float'], degrees: [1, 1, 'float'], sizeof: [1, 1, 'int'], strlen: [1, 1, 'int'],
  sprintf: [2, 12, 'int'], snprintf: [3, 13, 'int'], dtostrf: [4, 4, 'String'],
  'IrReceiver.begin': [1, 3, 'void'], 'IrReceiver.enableIRIn': [0, 0, 'void'], 'IrReceiver.decode': [0, 0, 'bool'],
  'IrReceiver.resume': [0, 0, 'void'], 'IrReceiver.printIRResultShort': [1, 1, 'void'],
  'IrSender.begin': [0, 3, 'void'], 'IrSender.sendNEC': [2, 3, 'void'],
};

// perintah String: [jumlah argumen min, maks, tipe hasil]
const STRING_METHODS: Record<string, [number, number, Type]> = {
  length: [0, 0, 'int'], charAt: [1, 1, 'char'], substring: [1, 2, 'String'], indexOf: [1, 2, 'int'], lastIndexOf: [1, 1, 'int'],
  equals: [1, 1, 'bool'], equalsIgnoreCase: [1, 1, 'bool'], startsWith: [1, 1, 'bool'], endsWith: [1, 1, 'bool'],
  toInt: [0, 0, 'long'], toFloat: [0, 0, 'float'], c_str: [0, 0, 'String'],
  // yang berikut mengubah String-nya sendiri
  concat: [1, 1, 'void'], toUpperCase: [0, 0, 'void'], toLowerCase: [0, 0, 'void'], trim: [0, 0, 'void'], replace: [2, 2, 'void'],
};

const METHODS: Record<string, Record<string, [number, number, Type]>> = {
  Servo: { attach: [1, 3, 'void'], write: [1, 1, 'void'], read: [0, 0, 'int'], detach: [0, 0, 'void'], attached: [0, 0, 'bool'] },
  LCD: {
    init: [0, 0, 'void'], begin: [0, 2, 'void'], backlight: [0, 0, 'void'], noBacklight: [0, 0, 'void'], clear: [0, 0, 'void'],
    home: [0, 0, 'void'], setCursor: [2, 2, 'void'], print: [1, 2, 'void'], write: [1, 1, 'void'], createChar: [2, 2, 'void'],
    scrollDisplayLeft: [0, 0, 'void'], scrollDisplayRight: [0, 0, 'void'], autoscroll: [0, 0, 'void'], noAutoscroll: [0, 0, 'void'],
    leftToRight: [0, 0, 'void'], rightToLeft: [0, 0, 'void'], display: [0, 0, 'void'], noDisplay: [0, 0, 'void'],
    cursor: [0, 0, 'void'], noCursor: [0, 0, 'void'], blink: [0, 0, 'void'], noBlink: [0, 0, 'void'],
  },
  OLED: {
    begin: [0, 4, 'bool'], display: [0, 0, 'void'], clearDisplay: [0, 0, 'void'], setTextSize: [1, 2, 'void'], setTextColor: [1, 2, 'void'],
    setCursor: [2, 2, 'void'], print: [1, 2, 'void'], println: [0, 2, 'void'], write: [1, 1, 'void'], setTextWrap: [1, 1, 'void'],
    cp437: [0, 1, 'void'], setRotation: [1, 1, 'void'], drawPixel: [3, 3, 'void'], drawLine: [5, 5, 'void'],
    drawFastHLine: [4, 4, 'void'], drawFastVLine: [4, 4, 'void'], drawRect: [5, 5, 'void'], fillRect: [5, 5, 'void'], fillScreen: [1, 1, 'void'],
    drawCircle: [4, 4, 'void'], fillCircle: [4, 4, 'void'], drawRoundRect: [6, 6, 'void'], fillRoundRect: [6, 6, 'void'],
    drawTriangle: [7, 7, 'void'], fillTriangle: [7, 7, 'void'], drawBitmap: [6, 7, 'void'], drawChar: [6, 7, 'void'],
    startscrollright: [2, 2, 'void'], startscrollleft: [2, 2, 'void'], startscrolldiagright: [2, 2, 'void'], startscrolldiagleft: [2, 2, 'void'],
    stopscroll: [0, 0, 'void'], invertDisplay: [1, 1, 'void'], dim: [1, 1, 'void'], ssd1306_command: [1, 1, 'void'],
    getPixel: [2, 2, 'bool'], width: [0, 0, 'int'], height: [0, 0, 'int'], getCursorX: [0, 0, 'int'], getCursorY: [0, 0, 'int'],
    getTextBounds: [7, 7, 'void'],
  },
  DHT: { begin: [0, 1, 'void'], readTemperature: [0, 1, 'float'], readHumidity: [0, 0, 'float'] },
  IRrecv: { enableIRIn: [0, 0, 'void'], decode: [0, 1, 'bool'], resume: [0, 0, 'void'], blink13: [0, 1, 'void'] },
  IRsend: { begin: [0, 2, 'void'], sendNEC: [2, 3, 'void'] },
  IRResults: {},
  MPU: {
    begin: [0, 2, 'byte'], calcOffsets: [0, 2, 'void'], calcGyroOffsets: [0, 1, 'void'], calcAccOffsets: [0, 0, 'void'], update: [0, 0, 'void'],
    getAngleX: [0, 0, 'float'], getAngleY: [0, 0, 'float'], getAngleZ: [0, 0, 'float'], getTemp: [0, 0, 'float'],
    getAccX: [0, 0, 'float'], getAccY: [0, 0, 'float'], getAccZ: [0, 0, 'float'],
    getGyroX: [0, 0, 'float'], getGyroY: [0, 0, 'float'], getGyroZ: [0, 0, 'float'],
  },
};
// tipe objek -> [library yang dibutuhkan, jumlah nilai konstruktor min, maks]
const LIBRARY: Record<string, [string[], number, number]> = {
  Servo: [['Servo.h', 'ESP32Servo.h'], 0, 0], LCD: [['LiquidCrystal_I2C.h'], 3, 3], DHT: [['DHT.h'], 2, 2], OLED: [['Adafruit_SSD1306.h'], 2, 4],
  IRrecv: [['IRremote.h', 'IRremote.hpp'], 1, 1], IRsend: [['IRremote.h', 'IRremote.hpp'], 0, 1],
  IRResults: [['IRremote.h', 'IRremote.hpp'], 0, 0], MPU: [['MPU6050_light.h'], 1, 1],
};

function wrap(type: Type, v: number): number {
  switch (type) {
    case 'int': case 'short': return (Math.trunc(v) << 16) >> 16;
    case 'uint': case 'ushort': return Math.trunc(v) & 0xffff;
    case 'long': return Math.trunc(v) | 0;
    case 'ulong': return Math.trunc(v) >>> 0;
    case 'byte': return Math.trunc(v) & 0xff;
    case 'char': return (Math.trunc(v) << 24) >> 24;
    case 'bool': return v ? 1 : 0;
    default: return v;
  }
}

const RANK: Record<Type, number> = { Servo: 0, LCD: 0, DHT: 0, OLED: 0, IRrecv: 0, IRsend: 0, IRResults: 0, MPU: 0, void: 0, bool: 1, char: 2, byte: 3, short: 3.5, ushort: 3.6, int: 4, uint: 5, long: 6, ulong: 7, float: 8, String: 9 };
const wider = (a: Type, b: Type): Type => {
  const t = RANK[a] >= RANK[b] ? a : b;
  return RANK[t] < RANK.int ? 'int' : t;
};
const COMPARE = ['==', '!=', '<', '>', '<=', '>=', '&&', '||'];

/** Pemeriksaan sebelum jalan: nama yang belum dideklarasikan + tipe tiap ekspresi. */
/** `board`: nama tambahan milik papan (contoh D1 di NodeMCU) */
function check(program: Program, board: Record<string, number>) {
  const scopes: Map<string, { type: Type; array: boolean; isConst: boolean; grid?: boolean }>[] = [new Map()];
  const lookup = (name: string) => {
    for (let i = scopes.length - 1; i >= 0; i--) {
      const s = scopes[i].get(name);
      if (s) return s;
    }
    return undefined;
  };
  const fail = (msg: string, line: number): never => { throw new SketchError(msg, line); };
  const needIr = (line: number) => {
    if (!LIBRARY.IRrecv[0].some((h) => program.includes.has(h))) fail('Tambahkan #include <IRremote.hpp> di baris paling atas', line);
  };

  function expr(e: Expr): Type {
    const t = ((): Type => {
      switch (e.k) {
        case 'num': return e.type!;
        case 'str': return 'String';
        case 'id': {
          if (Object.hasOwn(IR_FIELDS, e.name)) { needIr(e.line); return IR_FIELDS[e.name]; }
          const [owner, field] = e.name.split('.');
          if (field && lookup(owner)?.type === 'IRResults') {
            if (field !== 'value') fail(`Hanya ${owner}.value yang didukung simulator`, e.line);
            return 'ulong';
          }
          const s = lookup(e.name);
          if (s && OBJECT_TYPES.includes(s.type)) fail(`"${e.name}" adalah objek, panggil perintahnya seperti ${e.name}.begin()`, e.line);
          if (s) return s.type;
          if (e.name in CONSTANTS) return CONSTANTS[e.name][1];
          if (Object.hasOwn(board, e.name)) return 'int';
          if (e.name === 'Serial') return 'bool';
          return fail(`"${e.name}" belum dideklarasikan (periksa ejaan dan huruf besar/kecil)`, e.line);
        }
        case 'index': {
          const s = lookup(e.name);
          if (!s) fail(`Array "${e.name}" belum dideklarasikan`, e.line);
          expr(e.i);
          if (e.j) expr(e.j);
          if (s!.type === 'String' && !s!.array) return 'char';
          if (!s!.array) fail(`"${e.name}" bukan array`, e.line);
          if (e.j && !s!.grid) fail(`"${e.name}" bukan array dua dimensi`, e.line);
          return s!.type;
        }
        case 'ref': return e.e.k === 'id' && lookup(e.e.name)?.type === 'IRResults' ? (e.e.type = 'IRResults') : expr(e.e);
        case 'un': { const x = expr(e.e); return e.op === '!' ? 'bool' : wider(x, 'int'); }
        case 'incdec': case 'assign': {
          const target = e.k === 'incdec' ? e.e : e.l;
          if (target.k !== 'id' && target.k !== 'index') fail('Hanya variabel yang bisa diubah nilainya', e.line);
          const type = expr(target);
          const s = lookup((target as { name: string }).name);
          if (!s || s.isConst) fail(`"${(target as { name: string }).name}" adalah konstanta, nilainya tidak bisa diubah`, e.line);
          if (e.k === 'assign') expr(e.r);
          return type;
        }
        case 'bin': {
          const l = expr(e.l), r = expr(e.r);
          if (COMPARE.includes(e.op)) return 'bool';
          return wider(l, r);
        }
        case 'cond': { expr(e.c); return wider(expr(e.a), expr(e.b)); }
        case 'cast': expr(e.e); if (e.extra) expr(e.extra); return e.to;
        case 'list': e.items.forEach(expr); return 'int';
        case 'call': {
          e.args.forEach(expr);
          const user = program.funcs.get(e.name);
          if (user) {
            if (user.params.length !== e.args.length) fail(`Fungsi ${e.name} butuh ${user.params.length} argumen`, e.line);
            return user.ret;
          }
          const [base, method] = e.name.split('.');
          const object = !e.target && method ? lookup(base) : undefined;
          if (e.target || (object?.type === 'String' && !object.array)) {
            if (e.target && expr(e.target) !== 'String') fail(`Perintah ${method}() hanya untuk String`, e.line);
            const m = STRING_METHODS[method];
            if (!m) fail(`String tidak punya perintah ${method}() di simulator`, e.line);
            if (e.args.length < m[0] || e.args.length > m[1]) fail(`Jumlah argumen ${method}() tidak sesuai`, e.line);
            return m[2];
          }
          if (object && OBJECT_TYPES.includes(object.type)) {
            const m = METHODS[object.type][method];
            if (!m) fail(`"${base}" tidak punya perintah ${method}()`, e.line);
            if (e.args.length < m[0] || e.args.length > m[1]) fail(`Jumlah argumen ${e.name}() tidak sesuai`, e.line);
            return m[2];
          }
          if (base === 'IrReceiver' || base === 'IrSender') needIr(e.line);
          const b = BUILTINS[e.name];
          if (!b) fail(`Fungsi "${e.name}" tidak dikenal atau belum didukung simulator`, e.line);
          if (e.args.length < b[0] || e.args.length > b[1]) fail(`Jumlah argumen ${e.name}() tidak sesuai`, e.line);
          if (e.name === 'F') return e.args[0].type!;
          if (['min', 'max', 'abs', 'constrain'].includes(e.name)) return e.args.map((a) => a.type!).reduce(wider);
          return b[2];
        }
      }
    })();
    e.type = t;
    return t;
  }

  function stmt(s: Stmt) {
    switch (s.k) {
      case 'decl':
        for (const v of s.vars) {
          if (OBJECT_TYPES.includes(s.type)) {
            const [headers, min, max] = LIBRARY[s.type];
            if (!headers.some((h) => program.includes.has(h))) fail(`Tambahkan #include <${headers[0]}> di baris paling atas`, v.line);
            if (v.size !== undefined || v.init) fail(`"${v.name}" tidak bisa berupa array atau diberi nilai "="`, v.line);
            const argc = v.args?.length ?? 0;
            if (argc < min || argc > max) fail(`"${v.name}" butuh ${min} nilai di dalam kurung`, v.line);
            v.args?.forEach(expr);
          }
          if (v.size) expr(v.size);
          if (v.size2) expr(v.size2);
          if (v.init) expr(v.init);
          const scope = scopes[scopes.length - 1];
          if (scope.has(v.name)) fail(`"${v.name}" dideklarasikan dua kali`, v.line);
          scope.set(v.name, { type: s.type, array: v.size !== undefined || s.pointer, isConst: s.isConst, grid: v.size2 !== undefined || s.pointer });
        }
        break;
      case 'expr': expr(s.e); break;
      case 'block': scoped(() => s.body.forEach(stmt)); break;
      case 'if': expr(s.c); scoped(() => stmt(s.a)); if (s.b) scoped(() => stmt(s.b!)); break;
      case 'for': scoped(() => { if (s.init) stmt(s.init); if (s.c) expr(s.c); if (s.step) expr(s.step); scoped(() => stmt(s.body)); }); break;
      case 'while': case 'do': expr(s.c); scoped(() => stmt(s.body)); break;
      case 'switch': expr(s.e); scoped(() => s.cases.forEach((c) => { if (c.test) expr(c.test); c.body.forEach(stmt); })); break;
      case 'return': if (s.e) expr(s.e); break;
    }
  }
  function scoped(fn: () => void) {
    scopes.push(new Map());
    fn();
    scopes.pop();
  }

  program.globals.forEach(stmt);
  for (const f of program.funcs.values()) {
    scoped(() => {
      for (const p of f.params) scopes[scopes.length - 1].set(p.name, { type: p.type, array: p.array, isConst: false, grid: p.array });
      f.body.forEach(stmt);
    });
  }
  for (const name of ['setup', 'loop'])
    if (!program.funcs.has(name)) fail(`Fungsi void ${name}() wajib ada`, 1);
}

export function compile(source: string, constants: Record<string, number> = {}): Program {
  const program = parse(source);
  check(program, constants);
  return program;
}

type Signal = { s: 'break' } | { s: 'continue' } | { s: 'return'; v: Value } | undefined;
type Env = { vars: Map<string, Slot>; up: Env | null };

export function* execute(program: Program, host: Host): Run {
  // di ESP32 int berukuran 32 bit
  const sized = (t: Type): Type => (!host.wideInt ? t : t === 'int' ? 'long' : t === 'uint' ? 'ulong' : t);
  const globals: Env = { vars: new Map(), up: null };
  const statics = new Map<object, Slot>();
  const screens = new Map<object, number>();
  let depth = 0;
  let seed = 1;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  const find = (env: Env, name: string): Slot | undefined => {
    for (let e: Env | null = env; e; e = e.up) {
      const s = e.vars.get(name);
      if (s) return s;
    }
    return undefined;
  };

  const format = (v: Value, type: Type, extra?: number): string => {
    if (Array.isArray(v)) return type === 'char' ? cstr(v) : '';
    if (type === 'String') return String(v);
    if (type === 'char') return String.fromCharCode(Number(v));
    if (type === 'float') return Number(v).toFixed(Math.max(0, Math.min(10, extra ?? 2)));
    return Number(v).toString(extra ?? 10).toUpperCase();
  };

  function* evaluate(e: Expr, env: Env): Run<Value> {
    switch (e.k) {
      case 'num': return e.v;
      case 'str': return e.v;
      case 'id': {
        if (e.name.includes('.')) return property(env, e.name);
        return find(env, e.name)?.value ?? host.constants?.[e.name] ?? CONSTANTS[e.name]?.[0] ?? 1;
      }
      case 'index': {
        const slot = find(env, e.name)!;
        const i = Math.trunc(Number(yield* evaluate(e.i, env)));
        if (typeof slot.value === 'string') return slot.value.charCodeAt(i) || 0;
        const item = element(slot.value, i, e.name, e.line);
        if (!e.j) return item;
        const j = Math.trunc(Number(yield* evaluate(e.j, env)));
        if (typeof item === 'string') return item.charCodeAt(j) || 0;
        return element(item, j, e.name, e.line);
      }
      case 'ref': return yield* evaluate(e.e, env);
      case 'un': {
        const v = Number(yield* evaluate(e.e, env));
        return e.op === '!' ? (v ? 0 : 1) : e.op === '-' ? -v : e.op === '~' ? ~v : v;
      }
      case 'incdec': {
        const ref = yield* lvalue(e.e, env);
        const old = Number(ref.get());
        const now = ref.set(old + (e.op === '++' ? 1 : -1));
        return e.prefix ? now : old;
      }
      case 'assign': {
        const ref = yield* lvalue(e.l, env);
        let v = yield* evaluate(e.r, env);
        if (e.op !== '=') v = binop(e.op.slice(0, -1), ref.get(), v, e.l.type!, e.r.type!, e.line);
        else if (e.l.type === 'String') v = format(v, e.r.type!);
        return ref.set(v);
      }
      case 'bin': {
        const l = yield* evaluate(e.l, env);
        if (e.op === '&&') return l && (yield* evaluate(e.r, env)) ? 1 : 0;
        if (e.op === '||') return l || (yield* evaluate(e.r, env)) ? 1 : 0;
        return binop(e.op, l, yield* evaluate(e.r, env), e.l.type!, e.r.type!, e.line);
      }
      case 'cond': return yield* evaluate((yield* evaluate(e.c, env)) ? e.a : e.b, env);
      case 'cast': {
        const v = yield* evaluate(e.e, env);
        const extra = e.extra ? Number(yield* evaluate(e.extra, env)) : undefined;
        return e.to === 'String' ? format(v, e.e.type!, extra) : wrap(sized(e.to), Number(v));
      }
      case 'list': {
        const out: Value[] = [];
        for (const item of e.items) out.push(yield* evaluate(item, env));
        return out;
      }
      case 'call': return yield* call(e, env);
    }
  }

  /** results.value dan IrReceiver.decodedIRData.* */
  function property(env: Env, name: string): number {
    if (name.startsWith('IrReceiver.')) {
      const raw = host.irData();
      const field = name.slice(name.lastIndexOf('.') + 1);
      return field === 'command' ? commandOf(raw) : field === 'address' ? addressOf(raw) : field === 'flags' ? 0 : raw;
    }
    return Number(find(env, name.split('.')[0])!.value);
  }

  function binop(op: string, l: Value, r: Value, lt: Type, rt: Type, line: number): Value {
    if (lt === 'String' || rt === 'String') {
      const a = format(l, lt), b = format(r, rt);
      if (op === '+') {
        if (a.length + b.length > 5000) throw new SketchError('String terlalu panjang', line);
        return a + b;
      }
      if (op === '==') return a === b ? 1 : 0;
      if (op === '!=') return a !== b ? 1 : 0;
      throw new SketchError(`Operator "${op}" tidak bisa dipakai pada String`, line);
    }
    const a = Number(l), b = Number(r);
    const float = lt === 'float' || rt === 'float';
    switch (op) {
      case '+': return a + b;
      case '-': return a - b;
      case '*': return a * b;
      case '/':
        if (b === 0 && !float) throw new SketchError('Pembagian dengan nol', line);
        return float ? a / b : Math.trunc(a / b);
      case '%':
        if (b === 0) throw new SketchError('Sisa bagi dengan nol', line);
        return a % b;
      case '==': return a === b ? 1 : 0;
      case '!=': return a !== b ? 1 : 0;
      case '<': return a < b ? 1 : 0;
      case '>': return a > b ? 1 : 0;
      case '<=': return a <= b ? 1 : 0;
      case '>=': return a >= b ? 1 : 0;
      case '&': return a & b;
      case '|': return a | b;
      case '^': return a ^ b;
      case '<<': return a << b;
      case '>>': return a >> b;
    }
    throw new SketchError(`Operator "${op}" belum didukung`, line);
  }

  function element(array: Value, i: number, name: string, line: number): Value {
    if (!Array.isArray(array) || !(i >= 0 && i < array.length))
      throw new SketchError(`Indeks ${i} di luar batas array "${name}"${Array.isArray(array) ? ` (ukuran ${array.length})` : ''}`, line);
    return array[i];
  }

  function* lvalue(e: Expr, env: Env): Run<{ get: () => Value; set: (v: Value) => Value }> {
    const slot = find(env, (e as { name: string }).name)!;
    if (e.k === 'index') {
      let arr = slot.value;
      let i = Math.trunc(Number(yield* evaluate(e.i, env)));
      let item = element(arr, i, e.name, e.line);
      if (e.j) {
        arr = item;
        i = Math.trunc(Number(yield* evaluate(e.j, env)));
        item = element(arr, i, e.name, e.line);
      }
      const list = arr as Value[];
      return { get: () => list[i], set: (v) => (list[i] = convert(slot.type, v)) };
    }
    return { get: () => slot.value, set: (v) => (slot.value = convert(slot.type, v)) };
  }

  // array diteruskan apa adanya (seperti penunjuk di C)
  const convert = (type: Type, v: Value): Value => (Array.isArray(v) ? v : type === 'String' ? String(v) : wrap(sized(type), Number(v)));

  function* stringMethod(e: Extract<Expr, { k: 'call' }>, args: Value[], env: Env): Run<Value> {
    const [base, method] = e.name.split('.');
    const target: Expr | undefined = e.target ?? { k: 'id', name: base, line: e.line };
    const s = format(yield* evaluate(target, env), 'String');
    const text = args.length ? format(args[0], e.args[0].type!) : '';
    const n = args.map(Number);
    let out: string;
    switch (method) {
      case 'length': return s.length;
      case 'charAt': return s.charCodeAt(n[0]) || 0;
      case 'substring': {
        const to = args.length > 1 ? n[1] : s.length;
        return s.substring(Math.min(n[0], to), Math.max(n[0], to));
      }
      case 'indexOf': return s.indexOf(text, n[1] || 0);
      case 'lastIndexOf': return s.lastIndexOf(text);
      case 'equals': return s === text ? 1 : 0;
      case 'equalsIgnoreCase': return s.toLowerCase() === text.toLowerCase() ? 1 : 0;
      case 'startsWith': return s.startsWith(text) ? 1 : 0;
      case 'endsWith': return s.endsWith(text) ? 1 : 0;
      case 'toInt': return Number.parseInt(s, 10) || 0;
      case 'toFloat': return Number.parseFloat(s) || 0;
      case 'c_str': return s;
      case 'concat': out = s + text; break;
      case 'toUpperCase': out = s.toUpperCase(); break;
      case 'toLowerCase': out = s.toLowerCase(); break;
      case 'trim': out = s.trim(); break;
      default: out = text ? s.split(text).join(format(args[1], e.args[1].type!)) : s;
    }
    if (out.length > 5000) throw new SketchError('String terlalu panjang', e.line);
    if (target.k === 'id' || target.k === 'index') (yield* lvalue(target, env)).set(out);
    return 0;
  }

  /** sprintf sederhana: %d %i %u %ld %lu %s %c %x %X %%, dengan lebar dan angka 0 */
  function printf(pattern: string, args: Value[], types: Type[]): string {
    let k = 0;
    return pattern.replace(/%(-?)(0?)(\d{0,2})l?([diuscxXf%])/g, (_, left: string, zero: string, width: string, kind: string) => {
      if (kind === '%') return '%';
      const v = args[k] ?? 0, type = types[k] ?? 'int';
      k++;
      let out: string;
      if (kind === 's') out = format(v, type);
      else if (kind === 'c') out = String.fromCharCode(Number(v) & 255);
      else if (kind === 'f') out = '?'; // AVR asli juga tidak mendukung %f
      else if (kind === 'x' || kind === 'X') out = (Number(v) >>> 0).toString(16);
      else out = String(Math.trunc(Number(v)));
      if (kind === 'X') out = out.toUpperCase();
      const size = Number(width);
      return left ? out.padEnd(size) : out.padStart(size, zero ? '0' : ' ');
    }).slice(0, 500);
  }

  /** salin teks ke array char (dipotong bila tidak muat) */
  function store(buffer: Value, text: string, line: number, limit = Infinity) {
    if (!Array.isArray(buffer)) throw new SketchError('Butuh array char sebagai penampung, misalnya char teks[20];', line);
    const size = Math.min(buffer.length, limit);
    if (!(size > 0)) return;
    const codes = chars(text.slice(0, size - 1));
    codes.forEach((c, i) => (buffer[i] = c));
  }

  function* call(e: Extract<Expr, { k: 'call' }>, env: Env): Run<Value> {
    const args: Value[] = [];
    for (const a of e.args) args.push(yield* evaluate(a, env));
    const user = program.funcs.get(e.name);
    if (user) return yield* invoke(user, args);
    const n = args.map(Number);
    const [base, method] = e.name.split('.');
    const object = !e.target && method ? find(env, base) : undefined;
    if (e.target || object?.type === 'String') return yield* stringMethod(e, args, env);
    if (object && OBJECT_TYPES.includes(object.type)) {
      const h = Number(object.value);
      if (object.type === 'Servo') {
        if (method === 'attach') host.servoAttach(h, n[0]);
        else if (method === 'detach') host.servoAttach(h, null);
        else if (method === 'write') host.servoWrite(h, n[0]);
        else if (method === 'read') return host.servoRead(h).angle;
        else return host.servoRead(h).attached ? 1 : 0;
        return 0;
      }
      if (object.type === 'DHT') {
        if (method === 'begin') return 0;
        yield 250;
        const reading = host.dht(h);
        if (!reading) return NaN;
        if (method === 'readHumidity') return reading.humidity;
        return n[0] ? reading.temperature * 1.8 + 32 : reading.temperature;
      }
      if (object.type === 'IRrecv') {
        if (method === 'enableIRIn') host.irBegin('receive', h);
        else if (method === 'resume') host.irResume();
        else if (method === 'decode') {
          yield 10;
          if (!host.irDecode()) return 0;
          const out = e.args[0];
          if (out?.k === 'ref' && out.e.k === 'id') find(env, out.e.name)!.value = reverseBits(host.irData());
          return 1;
        }
        return 0;
      }
      if (object.type === 'IRsend') {
        if (method === 'begin') host.irBegin('send', n.length ? n[0] : null);
        else {
          // dua nilai = library lama (data, jumlah bit); tiga = (alamat, perintah, ulangan)
          host.irSend(args.length > 2 ? necFrame(n[0], n[1]) : reverseBits(n[0] >>> 0));
          yield 68_000;
        }
        return 0;
      }
      if (object.type === 'MPU') {
        const value = host.mpu(method);
        yield method.startsWith('calc') ? 1_000_000 : method === 'update' ? 400 : 10;
        return value;
      }
      if (method === 'getTextBounds') {
        const box = host.textBounds(h, format(args[0], e.args[0].type!), n[1], n[2]);
        for (let k = 0; k < 4; k++) {
          const out = e.args[3 + k];
          if (out.k !== 'ref' || (out.e.k !== 'id' && out.e.k !== 'index'))
            throw new SketchError('getTextBounds butuh &x1, &y1, &w, &h', e.line);
          (yield* lvalue(out.e, env)).set(box[k]);
        }
        return 0;
      }
      let text = '';
      if (method === 'print' || method === 'println') {
        text = args.length ? format(args[0], e.args[0].type!, args.length > 1 ? n[1] : undefined) : '';
      } else if (method === 'write') {
        text = e.args[0].type === 'String' || Array.isArray(args[0]) ? format(args[0], e.args[0].type!) : String.fromCharCode(n[0] & 255);
      }
      const data = args.find((a) => Array.isArray(a)) as Value[] | undefined;
      if (object.type === 'LCD') {
        host.lcd(h, method, n, text, data);
        yield 40;
        return 0;
      }
      const done = host.oled(h, method, n, text, data);
      yield done.cost;
      return done.value;
    }
    switch (e.name) {
      case 'pinMode': host.pinMode(n[0], n[1]); return 0;
      case 'digitalWrite': host.digitalWrite(n[0], n[1]); return 0;
      case 'digitalRead': yield 0; return host.digitalRead(n[0]);
      case 'analogRead': yield 100; return host.analogRead(n[0]);
      case 'analogWrite': host.analogWrite(n[0], n[1]); return 0;
      case 'delay': yield Math.max(1, n[0] * 1000); return 0;
      case 'delayMicroseconds': yield Math.max(1, n[0]); return 0;
      case 'millis': return Math.floor(host.micros() / 1000);
      case 'micros': return Math.floor(host.micros());
      case 'tone': host.tone(n[0], n[1], n[2]); return 0;
      case 'noTone': host.noTone(n[0]); return 0;
      case 'map':
        if (n[2] === n[1]) throw new SketchError('map(): batas bawah dan atas input sama', e.line);
        return Math.trunc(((n[0] - n[1]) * (n[4] - n[3])) / (n[2] - n[1])) + n[3];
      case 'constrain': return Math.min(Math.max(n[0], n[1]), n[2]);
      case 'min': return Math.min(n[0], n[1]);
      case 'max': return Math.max(n[0], n[1]);
      case 'abs': return Math.abs(n[0]);
      case 'sqrt': return Math.sqrt(n[0]);
      case 'pow': return Math.pow(n[0], n[1]);
      case 'round': return Math.round(n[0]);
      case 'random': {
        const [lo, hi] = n.length === 1 ? [0, n[0]] : n;
        return Math.floor(lo + rand() * (hi - lo));
      }
      case 'randomSeed': seed = (Math.abs(n[0]) % 2147483646) + 1; return 0;
      case 'IrReceiver.begin': host.irBegin('receive', n[0]); return 0;
      case 'IrReceiver.enableIRIn': return 0;
      case 'IrReceiver.decode': yield 10; return host.irDecode() ? 1 : 0;
      case 'IrReceiver.resume': host.irResume(); return 0;
      case 'IrReceiver.printIRResultShort': {
        const raw = host.irData();
        const hex = (v: number) => `0x${v.toString(16).toUpperCase()}`;
        host.print(`Protocol=NEC Address=${hex(addressOf(raw))} Command=${hex(commandOf(raw))} Raw-Data=${hex(raw)} 32 bits\n`);
        yield 100;
        return 0;
      }
      case 'IrSender.begin': host.irBegin('send', n.length ? n[0] : null); return 0;
      case 'IrSender.sendNEC':
        host.irSend(args.length > 2 ? necFrame(n[0], n[1]) : reverseBits(n[0] >>> 0));
        yield 68_000;
        return 0;
      case 'isnan': return Number.isNaN(n[0]) ? 1 : 0;
      case 'F': return args[0];
      case 'Wire.begin': case 'Wire.setClock': return 0;
      case 'Wire.beginTransmission': case 'Wire.write': case 'Wire.available': case 'Wire.read':
        return host.wire(method, n);
      case 'Wire.endTransmission': case 'Wire.requestFrom':
        yield 100;
        return host.wire(method, n);
      case 'sin': return Math.sin(n[0]);
      case 'cos': return Math.cos(n[0]);
      case 'tan': return Math.tan(n[0]);
      case 'atan2': return Math.atan2(n[0], n[1]);
      case 'floor': return Math.floor(n[0]);
      case 'ceil': return Math.ceil(n[0]);
      case 'radians': return (n[0] * Math.PI) / 180;
      case 'degrees': return (n[0] * 180) / Math.PI;
      case 'sizeof': {
        const bytes = { int: host.wideInt ? 4 : 2, uint: host.wideInt ? 4 : 2, short: 2, ushort: 2, long: 4, ulong: 4, float: 4 }[e.args[0].type as string] ?? 1;
        const v = args[0];
        if (typeof v === 'string') return v.length + 1;
        return Array.isArray(v) ? v.flat().length * bytes : bytes;
      }
      case 'strlen': return format(args[0], e.args[0].type!).length;
      case 'sprintf': case 'snprintf': {
        const skip = e.name === 'sprintf' ? 1 : 2;
        const out = printf(format(args[skip], e.args[skip].type!), args.slice(skip + 1), e.args.slice(skip + 1).map((a) => a.type!));
        store(args[0], out, e.line, e.name === 'snprintf' ? n[1] : undefined);
        return out.length;
      }
      case 'dtostrf': {
        const out = n[0].toFixed(Math.max(0, Math.min(10, n[2]))).padStart(Math.max(0, Math.min(40, n[1])));
        store(args[3], out, e.line);
        return out;
      }
      case 'pulseIn': {
        const length = host.pulseIn(n[0]);
        yield Math.max(1, length || Math.min(n[2] || 30_000, 30_000));
        return length;
      }
      case 'Serial.begin': return 0;
      case 'Serial.print':
      case 'Serial.println': {
        const text = args.length ? format(args[0], e.args[0].type!, args.length > 1 ? n[1] : undefined) : '';
        host.print(text + (e.name === 'Serial.println' ? '\n' : ''));
        yield 100;
        return 0;
      }
    }
    throw new SketchError(`Fungsi "${e.name}" belum didukung`, e.line);
  }

  function* invoke(f: Func, args: Value[]): Run<Value> {
    if (++depth > 100) throw new SketchError(`Fungsi ${f.name} memanggil dirinya terus-menerus`, f.line);
    const env: Env = { vars: new Map(), up: globals };
    f.params.forEach((p, i) => env.vars.set(p.name, { type: p.type, value: p.array ? args[i] : convert(p.type, args[i]), isConst: false }));
    const sig = yield* runList(f.body, env);
    depth--;
    return sig?.s === 'return' && f.ret !== 'void' ? convert(f.ret, sig.v) : 0;
  }

  function* declare(s: Extract<Stmt, { k: 'decl' }>, env: Env): Run {
    for (const d of s.vars) {
      if (s.isStatic && statics.has(d)) { env.vars.set(d.name, statics.get(d)!); continue; }
      if (OBJECT_TYPES.includes(s.type)) {
        const args: number[] = [];
        for (const a of d.args ?? []) args.push(Number(yield* evaluate(a, env)));
        if (s.type === 'IRsend' && args.length) host.irBegin('send', args[0]);
        if (s.type === 'OLED' && (args[0] !== 128 || args[1] !== 64))
          throw new SketchError('Simulator hanya punya OLED 128x64: tulis display(128, 64, &Wire, -1)', d.line);
        // layar yang dideklarasikan di dalam fungsi tetap layar yang sama tiap dipanggil
        let handle = screens.get(d);
        if (handle === undefined) {
          handle = s.type === 'Servo' ? host.servoCreate() : s.type === 'DHT' || s.type === 'IRrecv' ? args[0]
            : s.type === 'LCD' ? host.lcdCreate(args[0], args[1], args[2]) : s.type === 'OLED' ? host.oledCreate() : 0;
          if (s.type === 'LCD' || s.type === 'OLED') screens.set(d, handle);
        }
        env.vars.set(d.name, { type: s.type, value: handle, isConst: true });
        continue;
      }
      let value: Value = s.type === 'String' ? '' : 0;
      if (d.size !== undefined) {
        const init = d.init ? yield* evaluate(d.init, env) : [];
        // char teks[] = "Halo";
        const items = typeof init === 'string' && s.type === 'char' ? chars(init) : Array.isArray(init) ? init : [];
        const size = d.size ? Number(yield* evaluate(d.size, env)) : items.length;
        const list = (v: Value | undefined): Value[] => (typeof v === 'string' ? chars(v) : Array.isArray(v) ? v : []);
        const width = d.size2 === undefined ? 1 : d.size2 ? Number(yield* evaluate(d.size2, env)) : Math.max(0, ...items.map((v) => list(v).length));
        if (!(size >= 0 && width >= 0 && size * width <= MAX_ARRAY)) throw new SketchError(`Ukuran array maksimal ${MAX_ARRAY}`, d.line);
        value = Array.from({ length: size }, (_, i) => d.size2 === undefined
          ? convert(s.type, items[i] ?? 0)
          : Array.from({ length: width }, (_, j) => convert(s.type === 'String' ? 'char' : s.type, list(items[i])[j] ?? 0)));
      } else if (d.init) {
        const v = yield* evaluate(d.init, env);
        value = s.type === 'String' ? format(v, d.init.type!) : convert(s.type, v);
      }
      const slot = { type: s.type, value, isConst: s.isConst };
      env.vars.set(d.name, slot);
      if (s.isStatic) statics.set(d, slot);
    }
  }

  function* runList(body: Stmt[], env: Env): Run<Signal> {
    for (const s of body) {
      const sig = yield* run(s, env);
      if (sig) return sig;
    }
    return undefined;
  }

  function* run(s: Stmt, env: Env): Run<Signal> {
    yield 0;
    const child = (): Env => ({ vars: new Map(), up: env });
    switch (s.k) {
      case 'decl': yield* declare(s, env); return;
      case 'expr': yield* evaluate(s.e, env); return;
      case 'block': return yield* runList(s.body, child());
      case 'if':
        if (yield* evaluate(s.c, env)) return yield* run(s.a, child());
        return s.b ? yield* run(s.b, child()) : undefined;
      case 'for': case 'while': case 'do': {
        const scope = child();
        if (s.k === 'for' && s.init) yield* run(s.init, scope);
        let first = s.k === 'do';
        for (;;) {
          yield 0;
          if (!first && s.c && !(yield* evaluate(s.c, scope))) break;
          first = false;
          const sig = yield* run(s.body, { vars: new Map(), up: scope });
          if (sig?.s === 'break') break;
          if (sig?.s === 'return') return sig;
          if (s.k === 'for' && s.step) yield* evaluate(s.step, scope);
        }
        return;
      }
      case 'switch': {
        const v = yield* evaluate(s.e, env);
        const scope = child();
        let start = -1;
        for (let i = 0; i < s.cases.length && start < 0; i++) {
          const t = s.cases[i].test;
          if (t && (yield* evaluate(t, scope)) === v) start = i;
        }
        if (start < 0) start = s.cases.findIndex((c) => !c.test);
        if (start < 0) return;
        for (const c of s.cases.slice(start)) {
          const sig = yield* runList(c.body, scope);
          if (sig?.s === 'break') return;
          if (sig) return sig;
        }
        return;
      }
      case 'return': return { s: 'return', v: s.e ? yield* evaluate(s.e, env) : 0 };
      case 'break': return { s: 'break' };
      case 'continue': return { s: 'continue' };
    }
  }

  for (const g of program.globals) yield* run(g, globals);
  yield* invoke(program.funcs.get('setup')!, []);
  const loop = program.funcs.get('loop')!;
  // loop() kosong tidak perlu diputar ribuan kali per detik (penting untuk HP)
  if (!loop.body.length) return;
  for (;;) {
    yield 0;
    yield* invoke(loop, []);
  }
}
