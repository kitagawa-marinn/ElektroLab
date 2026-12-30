import { addressOf, commandOf, necFrame, reverseBits } from './ir.js';
import { SketchError } from './lexer.js';
import { OBJECT_TYPES, parse, type Decl, type Expr, type Func, type Program, type Stmt, type Type } from './parser.js';
import { check, CONSTANTS } from './check.js';
import { copyValue, Pointer, Struct, type Slot, type Value } from './values.js';
import { readStream, type WebRequest } from './esp.js';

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
  /** `run` membuat eksekusi baru fungsi interrupt-nya */
  attach(num: number, mode: number, run: () => Run<unknown>): void;
  detach(num: number): void;
  interruptNumber(pin: number): number;
  interrupts(on: boolean): void;
  /** byte yang belum dibaca program dari Serial Monitor atau HP Bluetooth */
  input(port: 'serial' | 'bt'): number[];
  btBegin(name: string): void;
  btPrint(text: string): void;
  /** ledc*, mengembalikan nilai balik perintahnya */
  ledc(method: string, args: number[]): number;
  dacWrite(pin: number, value: number): void;
  touchRead(pin: number): number;
  wifi(method: string, text: string): number | string;
  webBegin(port: number): void;
  webNext(): WebRequest | null;
  webReply(status: number, type: string, body: string, location: string | null): void;
}

/** yang dikeluarkan program saat berjalan: jeda (mikrodetik) atau 0 = satu langkah */
export type Run<T = void> = Generator<number, T, void>;

/** isi array char sampai karakter nol */
const cstr = (v: readonly Value[]) => {
  const end = v.indexOf(0);
  return String.fromCharCode(...v.slice(0, end < 0 ? v.length : end).slice(0, 1000).map((c) => Number(c) & 255));
};
const chars = (s: string): number[] => [...s.split('').map((c) => c.charCodeAt(0)), 0];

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

export function compile(source: string, constants: Record<string, number> = {}): Program {
  const program = parse(source);
  check(program, constants);
  return program;
}

type Call = Extract<Expr, { k: 'call' }>;
type Ref = { get: () => Value; set: (v: Value) => Value };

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
    if (v instanceof Pointer) return `0x${(0x100 + v.at).toString(16).toUpperCase()}`;
    if (v instanceof Struct) return '';
    if (type === 'String') return String(v);
    if (type === 'char') return String.fromCharCode(Number(v));
    if (type === 'float') return Number(v).toFixed(Math.max(0, Math.min(10, extra ?? 2)));
    return Number(v).toString(extra ?? 10).toUpperCase();
  };

  const truthy = (v: Value) => (typeof v === 'object' ? true : Number(v) !== 0);

  /** isi ke-i dari array, pointer, atau String */
  function at(base: Value, i: number, name: string, line: number): Value {
    if (base instanceof Pointer) return base.get(line, i);
    if (typeof base === 'string') return base.charCodeAt(i) || 0;
    return element(base, i, name, line);
  }

  function* evaluate(e: Expr, env: Env): Run<Value> {
    switch (e.k) {
      case 'num': return e.v;
      case 'str': return e.v;
      case 'id': {
        if (e.name.includes('.')) return property(e.name);
        return find(env, e.name)?.value ?? host.constants?.[e.name] ?? CONSTANTS[e.name]?.[0] ?? 1;
      }
      case 'member': {
        if (e.target.type === 'IRResults') return Number(find(env, (e.target as { name: string }).name)!.value);
        return (yield* lvalue(e, env)).get();
      }
      case 'index': {
        const base = e.target ? yield* evaluate(e.target, env) : find(env, e.name)!.value;
        const i = Math.trunc(Number(yield* evaluate(e.i, env)));
        const item = at(base, i, e.name, e.line);
        if (!e.j) return item;
        return at(item, Math.trunc(Number(yield* evaluate(e.j, env))), e.name, e.line);
      }
      case 'ref': return yield* address(e.e, env);
      case 'un': {
        const value = yield* evaluate(e.e, env);
        if (e.op === '*') return at(pointer(value, e.line), 0, '', e.line);
        if (e.op === '!') return truthy(value) ? 0 : 1;
        const v = Number(value);
        return e.op === '-' ? -v : e.op === '~' ? ~v : v;
      }
      case 'incdec': {
        const ref = yield* lvalue(e.e, env);
        const old = ref.get();
        const by = e.op === '++' ? 1 : -1;
        const now = ref.set(old instanceof Pointer ? old.move(by) : Number(old) + by);
        return e.prefix ? now : old;
      }
      case 'assign': {
        const ref = yield* lvalue(e.l, env);
        let v = yield* evaluate(e.r, env);
        const type = e.l.type!;
        if (type.startsWith('@') && e.r.k === 'list') v = yield* make(type.slice(1), undefined, e.r, env);
        if (e.op !== '=') v = binop(e.op.slice(0, -1), ref.get(), v, type, e.r.type!, e.line);
        else if (type === 'String') v = format(v, e.r.type!);
        return ref.set(v);
      }
      case 'bin': {
        const l = yield* evaluate(e.l, env);
        if (e.op === '&&') return truthy(l) && truthy(yield* evaluate(e.r, env)) ? 1 : 0;
        if (e.op === '||') return truthy(l) || truthy(yield* evaluate(e.r, env)) ? 1 : 0;
        return binop(e.op, l, yield* evaluate(e.r, env), e.l.type!, e.r.type!, e.line);
      }
      case 'cond': return yield* evaluate(truthy(yield* evaluate(e.c, env)) ? e.a : e.b, env);
      case 'cast': {
        const v = yield* evaluate(e.e, env);
        const extra = e.extra ? Number(yield* evaluate(e.extra, env)) : undefined;
        if (e.to === 'String') return format(v, e.e.type!, extra);
        return e.to.startsWith('*') || e.to.startsWith('@') ? convert(e.to, v) : wrap(sized(e.to), Number(v));
      }
      case 'list': {
        const out: Value[] = [];
        for (const item of e.items) out.push(yield* evaluate(item, env));
        return out;
      }
      case 'call': return yield* call(e, env);
      case 'method': {
        const self = (yield* evaluate(e.obj, env)) as Struct;
        const f = program.classes.get(e.cls)!.methods.get(e.method)!;
        return yield* invoke(f, yield* bind(f, e.args, env), self);
      }
    }
  }

  function pointer(v: Value, line: number): Value {
    if (v instanceof Pointer || Array.isArray(v)) return v;
    throw new SketchError('Pointer kosong (NULL) tidak bisa dibaca atau ditulis', line);
  }

  /** alamat sebuah nilai, untuk operator & */
  function* address(e: Expr, env: Env): Run<Value> {
    if (e.k === 'id') {
      const slot = find(env, e.name);
      if (!slot) return yield* evaluate(e, env); // konstanta seperti &Wire
      return Array.isArray(slot.value) ? new Pointer(slot.value) : new Pointer(slot);
    }
    if (e.k === 'index') {
      let base = e.target ? yield* evaluate(e.target, env) : find(env, e.name)!.value;
      let i = Math.trunc(Number(yield* evaluate(e.i, env)));
      if (e.j) {
        base = at(base, i, e.name, e.line);
        i = Math.trunc(Number(yield* evaluate(e.j, env)));
      }
      return base instanceof Pointer ? base.move(i) : new Pointer(base as Value[], i);
    }
    if (e.k === 'member') {
      const obj = (yield* evaluate(e.target, env)) as Struct;
      const slot = obj.fields.get(e.field)!;
      return Array.isArray(slot.value) ? new Pointer(slot.value) : new Pointer(slot);
    }
    if (e.k === 'un' && e.op === '*') return yield* evaluate(e.e, env);
    return yield* evaluate(e, env);
  }

  /** IrReceiver.decodedIRData.* */
  function property(name: string): number {
    const raw = host.irData();
    const field = name.slice(name.lastIndexOf('.') + 1);
    return field === 'command' ? commandOf(raw) : field === 'address' ? addressOf(raw) : field === 'flags' ? 0 : raw;
  }

  /** hitungan pointer: geser, jarak, dan perbandingan */
  function pointerOp(op: string, l: Value, r: Value, line: number): Value {
    const a = Array.isArray(l) ? new Pointer(l) : l, b = Array.isArray(r) ? new Pointer(r) : r;
    const same = a instanceof Pointer ? a.same(b) : !(b instanceof Pointer) && Number(a) === Number(b);
    switch (op) {
      case '==': return same ? 1 : 0;
      case '!=': return same ? 0 : 1;
      case '+':
        if (a instanceof Pointer && !(b instanceof Pointer)) return a.move(Number(b));
        if (b instanceof Pointer && !(a instanceof Pointer)) return b.move(Number(a));
        break;
      case '-':
        if (a instanceof Pointer) return b instanceof Pointer ? a.at - b.at : a.move(-Number(b));
        break;
      case '<': case '>': case '<=': case '>=':
        if (a instanceof Pointer && b instanceof Pointer)
          return (op === '<' ? a.at < b.at : op === '>' ? a.at > b.at : op === '<=' ? a.at <= b.at : a.at >= b.at) ? 1 : 0;
    }
    throw new SketchError(`Operator "${op}" tidak bisa dipakai pada pointer`, line);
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
    if (typeof l === 'object' || typeof r === 'object') return pointerOp(op, l, r, line);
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

  function* lvalue(e: Expr, env: Env): Run<Ref> {
    if (e.k === 'member') {
      const obj = (yield* evaluate(e.target, env)) as Struct;
      const slot = obj.fields.get(e.field)!;
      return { get: () => slot.value, set: (v) => (slot.value = convert(slot.type, v)) };
    }
    if (e.k === 'un') {
      const p = pointer(yield* evaluate(e.e, env), e.line);
      const target = p instanceof Pointer ? p : new Pointer(p as Value[]);
      return { get: () => target.get(e.line), set: (v) => target.set(convert(e.type!, v), e.line) };
    }
    if (e.k === 'index') {
      let base = e.target ? yield* evaluate(e.target, env) : find(env, e.name)!.value;
      let i = Math.trunc(Number(yield* evaluate(e.i, env)));
      if (e.j) {
        base = at(base, i, e.name, e.line);
        i = Math.trunc(Number(yield* evaluate(e.j, env)));
      }
      if (base instanceof Pointer) {
        const p = base;
        return { get: () => p.get(e.line, i), set: (v) => p.set(convert(e.type!, v), e.line, i) };
      }
      element(base, i, e.name, e.line);
      const list = base as Value[];
      return { get: () => list[i], set: (v) => (list[i] = convert(e.type!, v)) };
    }
    const slot = find(env, (e as { name: string }).name)!;
    return { get: () => slot.value, set: (v) => (slot.value = convert(slot.type, v)) };
  }

  // array diteruskan apa adanya (seperti penunjuk di C), struct disalin
  const convert = (type: Type, v: Value): Value => {
    if (type.startsWith('*')) return Array.isArray(v) ? new Pointer(v) : v;
    if (type.startsWith('@')) return Array.isArray(v) ? v : copyValue(v);
    return Array.isArray(v) || v instanceof Pointer ? v : type === 'String' ? String(v) : wrap(sized(type), Number(v));
  };

  // rute web server dan permintaan yang sedang dilayani
  const routes = new Map<string, Func>();
  let notFound: Func | undefined;
  let webPort = 80;
  let visit: (WebRequest & { answered: boolean; location: string | null }) | null = null;

  function* webCall(method: string, e: Call, args: Value[]): Run<Value> {
    const text = (k: number) => (k < args.length ? format(args[k], e.args[k].type!) : '');
    const handler = () => program.funcs.get((e.args[e.args.length - 1] as { name: string }).name)!;
    switch (method) {
      case 'on': routes.set(`${args.length > 2 ? Number(args[1]) : 0}:${text(0)}`, handler()); break;
      case 'onNotFound': notFound = handler(); break;
      case 'begin': host.webBegin(args.length ? Number(args[0]) : webPort); break;
      case 'handleClient': {
        yield 50;
        const next = host.webNext();
        if (!next) break;
        visit = { ...next, answered: false, location: null };
        const f = routes.get(`${next.method}:${next.path}`) ?? routes.get(`0:${next.path}`) ?? notFound;
        if (f) yield* invoke(f, []);
        if (!visit.answered) host.webReply(f ? 204 : 404, 'text/plain', f ? '' : 'Halaman tidak ditemukan', null);
        visit = null;
        break;
      }
      case 'send':
        if (!visit || visit.answered) break;
        visit.answered = true;
        host.webReply(Number(args[0]), text(1) || 'text/plain', text(2), visit.location);
        break;
      case 'sendHeader': if (visit && text(0).toLowerCase() === 'location') visit.location = text(1); break;
      case 'arg': return visit?.args[text(0)] ?? '';
      case 'hasArg': return visit && Object.hasOwn(visit.args, text(0)) ? 1 : 0;
      case 'uri': return visit?.path ?? '';
    }
    return 0;
  }

  function* stringMethod(e: Call, args: Value[], env: Env): Run<Value> {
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
      case 'c_str': case 'toString': return s;
      case 'concat': out = s + text; break;
      case 'toUpperCase': out = s.toUpperCase(); break;
      case 'toLowerCase': out = s.toLowerCase(); break;
      case 'trim': out = s.trim(); break;
      default: out = text ? s.split(text).join(format(args[1], e.args[1].type!)) : s;
    }
    if (out.length > 5000) throw new SketchError('String terlalu panjang', e.line);
    if (target.k === 'id' || target.k === 'index' || target.k === 'member') (yield* lvalue(target, env)).set(out);
    return 0;
  }

  /** sprintf sederhana: %d %i %u %ld %lu %s %c %x %X %%, dengan lebar dan angka 0 */
  function printf(pattern: string, args: Value[], types: Type[], floats = false): string {
    let k = 0;
    return pattern.replace(/%(-?)(0?)(\d{0,2})(?:\.(\d))?l?([diuscxXf%])/g, (_, left: string, zero: string, width: string, precision: string | undefined, kind: string) => {
      if (kind === '%') return '%';
      const v = args[k] ?? 0, type = types[k] ?? 'int';
      k++;
      let out: string;
      if (kind === 's') out = format(v, type);
      else if (kind === 'c') out = String.fromCharCode(Number(v) & 255);
      else if (kind === 'f') out = floats ? Number(v).toFixed(precision ? Number(precision) : 2) : '?'; // AVR asli tidak mendukung %f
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

  /** bytes sebuah nilai, untuk sizeof */
  function bytes(v: Value, type: Type): number {
    if (typeof v === 'string') return v.length + 1;
    if (Array.isArray(v)) return v.reduce<number>((sum, item) => sum + bytes(item, type), 0);
    if (v instanceof Struct) return [...v.fields.values()].reduce((sum, f) => sum + bytes(f.value, f.type), 0);
    if (v instanceof Pointer) return host.wideInt ? 4 : 2;
    return { int: host.wideInt ? 4 : 2, uint: host.wideInt ? 4 : 2, short: 2, ushort: 2, long: 4, ulong: 4, float: 4 }[type as string] ?? 1;
  }

  function* call(e: Call, env: Env): Run<Value> {
    if (program.classes.has(e.name)) return yield* make(e.name, e.args, undefined, env);
    const user = program.funcs.get(e.name);
    if (user) return yield* invoke(user, yield* bind(user, e.args, env));
    if (e.name === 'attachInterrupt') {
      const isr = program.funcs.get((e.args[1] as { name: string }).name)!;
      host.attach(Number(yield* evaluate(e.args[0], env)), Number(yield* evaluate(e.args[2], env)), () => invoke(isr, []));
      return 0;
    }
    const args: Value[] = [];
    // nama fungsi yang dikirim ke server.on() tidak dihitung sebagai nilai
    for (const a of e.args) args.push(a.k === 'id' && a.type === 'void' ? 0 : yield* evaluate(a, env));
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
      if (object.type === 'Web') return yield* webCall(method, e, args);
      if (object.type === 'BT') {
        if (method === 'begin') { host.btBegin(args.length ? format(args[0], e.args[0].type!) : 'ESP32'); return 1; }
        if (method === 'hasClient') return 1;
        if (method === 'end') return 0;
        if (method === 'print' || method === 'println' || method === 'write') {
          const sent = !args.length ? '' : method === 'write' ? String.fromCharCode(n[0] & 255)
            : format(args[0], e.args[0].type!, args.length > 1 ? n[1] : undefined);
          host.btPrint(sent + (method === 'println' ? '\n' : ''));
          yield 100;
          return 0;
        }
        return readStream(method, host.input('bt'), n);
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
      case 'detachInterrupt': host.detach(n[0]); return 0;
      case 'digitalPinToInterrupt': return host.interruptNumber(n[0]);
      case 'interrupts': case 'sei': host.interrupts(true); return 0;
      case 'noInterrupts': case 'cli': host.interrupts(false); return 0;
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
      case 'sizeof': return bytes(args[0], e.args[0].type!);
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
      case 'Serial.available': case 'Serial.read': case 'Serial.peek': case 'Serial.readString': case 'Serial.readStringUntil':
      case 'Serial.parseInt': case 'Serial.parseFloat': case 'Serial.flush': case 'Serial.setTimeout':
        return readStream(method, host.input('serial'), n);
      case 'Serial.write':
        host.print(String.fromCharCode(n[0] & 255));
        yield 100;
        return 0;
      case 'Serial.printf':
        if (!host.wideInt) throw new SketchError('Serial.printf() hanya ada di board ESP dan sejenisnya. Pakai Serial.print().', e.line);
        host.print(printf(format(args[0], e.args[0].type!), args.slice(1), e.args.slice(1).map((a) => a.type!), true));
        yield 100;
        return 0;
      case 'ledcAttach': case 'ledcAttachChannel': case 'ledcSetup': case 'ledcAttachPin': case 'ledcWrite':
      case 'ledcWriteTone': case 'ledcDetach': case 'ledcDetachPin': return host.ledc(e.name, n);
      case 'dacWrite': host.dacWrite(n[0], n[1]); return 0;
      case 'touchRead': yield 500; return host.touchRead(n[0]);
      case 'WiFi.begin': case 'WiFi.mode': case 'WiFi.status': case 'WiFi.localIP': case 'WiFi.softAP': case 'WiFi.softAPIP':
      case 'WiFi.disconnect': case 'WiFi.RSSI': case 'WiFi.SSID': case 'WiFi.setHostname':
        if (e.name === 'WiFi.status') yield 10;
        return host.wifi(method, args.length ? format(args[0], e.args[0].type!) : '');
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

  /** siapkan parameter fungsi; yang ber-& menunjuk ke variabel pemanggil */
  function* bind(f: Func, args: Expr[], env: Env): Run<Map<string, Slot>> {
    const vars = new Map<string, Slot>();
    for (const [k, p] of f.params.entries()) {
      const a = args[k];
      if (OBJECT_TYPES.includes(p.type)) {
        vars.set(p.name, find(env, (a as { name: string }).name)!);
        continue;
      }
      if (p.ref && (a.k === 'id' ? !!find(env, a.name) : a.k === 'index' || a.k === 'member' || (a.k === 'un' && a.op === '*'))) {
        const ref = yield* lvalue(a, env);
        vars.set(p.name, { type: p.type, isConst: false, get value() { return ref.get(); }, set value(v) { ref.set(v); } });
        continue;
      }
      const value = p.type.startsWith('@') && a.k === 'list' ? yield* make(p.type.slice(1), undefined, a, env) : yield* evaluate(a, env);
      vars.set(p.name, { type: p.type, value: p.array ? value : convert(p.type, value), isConst: false });
    }
    return vars;
  }

  /** lingkungan sebuah perintah class: parameter, lalu `this`, lalu anggota objeknya */
  const inside = (self: Struct): Env => ({
    vars: new Map([['this', { type: `*@${self.cls}`, value: new Pointer({ type: `@${self.cls}`, value: self, isConst: true }), isConst: true }]]),
    up: { vars: self.fields, up: globals },
  });

  function* invoke(f: Func, params: Map<string, Slot> | never[], self?: Struct): Run<Value> {
    if (++depth > 100) throw new SketchError(`Fungsi ${f.name} memanggil dirinya terus-menerus`, f.line);
    const env: Env = { vars: new Map(params as Map<string, Slot>), up: self ? inside(self) : globals };
    const sig = yield* runList(f.body, env);
    depth--;
    return sig?.s === 'return' && f.ret !== 'void' ? convert(f.ret, sig.v) : 0;
  }

  /** buat satu objek struct/class */
  function* make(cls: string, args: Expr[] | undefined, init: Expr | undefined, env: Env): Run<Struct> {
    const def = program.classes.get(cls)!;
    if (!args && init && init.k !== 'list') return copyValue(yield* evaluate(init, env)) as Struct;
    if (++depth > 100) throw new SketchError(`${cls} membuat dirinya terus-menerus`, 0);
    const self = new Struct(cls, new Map());
    for (const field of def.fields) yield* declare(field, { vars: self.fields, up: globals });
    const values = args ?? (init?.k === 'list' ? init.items : []);
    const ctor = def.ctor;
    if (ctor) {
      const scope: Env = { vars: yield* bind(ctor, values, env), up: inside(self) };
      for (const set of ctor.inits) {
        const slot = self.fields.get(set.field)!;
        slot.value = slot.type.startsWith('@') ? yield* make(slot.type.slice(1), set.args, undefined, scope)
          : convert(slot.type, yield* evaluate(set.args[0], scope));
      }
      yield* runList(ctor.body, scope);
    } else {
      const slots = [...self.fields.values()];
      for (const [k, item] of values.entries()) {
        const slot = slots[k];
        if (Array.isArray(slot.value)) {
          const list = yield* evaluate(item, env);
          const items = typeof list === 'string' ? chars(list) : list as Value[];
          for (let i = 0; i < slot.value.length; i++) slot.value[i] = convert(slot.type, items[i] ?? 0);
        } else if (slot.type.startsWith('@') && item.k === 'list') slot.value = yield* make(slot.type.slice(1), undefined, item, env);
        else slot.value = convert(slot.type, yield* evaluate(item, env));
      }
    }
    depth--;
    return self;
  }

  function* declare(s: Decl, env: Env): Run {
    for (const d of s.vars) {
      const type = d.type ?? s.type;
      if (s.isStatic && statics.has(d)) { env.vars.set(d.name, statics.get(d)!); continue; }
      if (OBJECT_TYPES.includes(type)) {
        const args: number[] = [];
        for (const a of d.args ?? []) args.push(Number(yield* evaluate(a, env)));
        if (type === 'IRsend' && args.length) host.irBegin('send', args[0]);
        if (type === 'Web' && args.length) webPort = args[0];
        if (type === 'OLED' && (args[0] !== 128 || args[1] !== 64))
          throw new SketchError('Simulator hanya punya OLED 128x64: tulis display(128, 64, &Wire, -1)', d.line);
        // layar yang dideklarasikan di dalam fungsi tetap layar yang sama tiap dipanggil
        let handle = screens.get(d);
        if (handle === undefined) {
          handle = type === 'Servo' ? host.servoCreate() : type === 'DHT' || type === 'IRrecv' ? args[0]
            : type === 'LCD' ? host.lcdCreate(args[0], args[1], args[2]) : type === 'OLED' ? host.oledCreate() : 0;
          if (type === 'LCD' || type === 'OLED') screens.set(d, handle);
        }
        env.vars.set(d.name, { type, value: handle, isConst: true });
        continue;
      }
      const struct = type.startsWith('@') ? type.slice(1) : null;
      let value: Value = type === 'String' ? '' : 0;
      if (d.size !== undefined && struct) {
        const items = d.init?.k === 'list' ? d.init.items : [];
        const size = d.size ? Number(yield* evaluate(d.size, env)) : items.length;
        if (!(size >= 0 && size <= 256)) throw new SketchError('Array struct maksimal 256 isi', d.line);
        const list: Value[] = [];
        for (let i = 0; i < size; i++) list.push(yield* make(struct, undefined, items[i], env));
        value = list;
      } else if (d.size !== undefined) {
        const init = d.init ? yield* evaluate(d.init, env) : [];
        // char teks[] = "Halo";
        const items = typeof init === 'string' && type === 'char' ? chars(init) : Array.isArray(init) ? init : [];
        const size = d.size ? Number(yield* evaluate(d.size, env)) : items.length;
        const list = (v: Value | undefined): Value[] => (typeof v === 'string' ? chars(v) : Array.isArray(v) ? v : []);
        const width = d.size2 === undefined ? 1 : d.size2 ? Number(yield* evaluate(d.size2, env)) : Math.max(0, ...items.map((v) => list(v).length));
        if (!(size >= 0 && width >= 0 && size * width <= MAX_ARRAY)) throw new SketchError(`Ukuran array maksimal ${MAX_ARRAY}`, d.line);
        value = Array.from({ length: size }, (_, i) => d.size2 === undefined
          ? convert(type, items[i] ?? 0)
          : Array.from({ length: width }, (_, j) => convert(type === 'String' ? 'char' : type, list(items[i])[j] ?? 0)));
      } else if (struct) {
        // anggota class yang konstruktornya butuh nilai baru dibuat oleh daftar di konstruktor
        const later = !d.args && !d.init && program.classes.get(struct)!.ctor?.params.length;
        value = later ? 0 : yield* make(struct, d.args, d.init, env);
      } else if (d.init) {
        const v = yield* evaluate(d.init, env);
        value = type === 'String' ? format(v, d.init.type!) : convert(type, v);
      }
      const slot = { type, value, isConst: s.isConst };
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
        if (truthy(yield* evaluate(s.c, env))) return yield* run(s.a, child());
        return s.b ? yield* run(s.b, child()) : undefined;
      case 'for': case 'while': case 'do': {
        const scope = child();
        if (s.k === 'for' && s.init) yield* run(s.init, scope);
        let first = s.k === 'do';
        for (;;) {
          yield 0;
          if (!first && s.c && !truthy(yield* evaluate(s.c, scope))) break;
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
