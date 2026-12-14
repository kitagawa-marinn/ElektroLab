import { SketchError } from './lexer.js';
import { OBJECT_TYPES, parse, type Expr, type Func, type Program, type Stmt, type Type } from './parser.js';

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
  lcd(method: string, args: number[], text: string): void;
}

/** yang dikeluarkan program saat berjalan: jeda (mikrodetik) atau 0 = satu langkah */
export type Run<T = void> = Generator<number, T, void>;

type Value = number | string | (number | string)[];
interface Slot { type: Type; value: Value; isConst: boolean }

const CONSTANTS: Record<string, [number, Type]> = {
  HIGH: [1, 'int'], LOW: [0, 'int'], INPUT: [0, 'int'], OUTPUT: [1, 'int'], INPUT_PULLUP: [2, 'int'],
  true: [1, 'bool'], false: [0, 'bool'], LED_BUILTIN: [13, 'int'], PI: [Math.PI, 'float'],
  A0: [14, 'int'], A1: [15, 'int'], A2: [16, 'int'], A3: [17, 'int'], A4: [18, 'int'], A5: [19, 'int'], A6: [20, 'int'], A7: [21, 'int'],
  DEC: [10, 'int'], HEX: [16, 'int'], BIN: [2, 'int'], DHT11: [11, 'int'], DHT22: [22, 'int'],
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
};

const METHODS: Record<string, Record<string, [number, number, Type]>> = {
  Servo: { attach: [1, 3, 'void'], write: [1, 1, 'void'], read: [0, 0, 'int'], detach: [0, 0, 'void'], attached: [0, 0, 'bool'] },
  LCD: {
    init: [0, 0, 'void'], begin: [0, 2, 'void'], backlight: [0, 0, 'void'], noBacklight: [0, 0, 'void'], clear: [0, 0, 'void'],
    home: [0, 0, 'void'], setCursor: [2, 2, 'void'], print: [1, 2, 'void'],
  },
  DHT: { begin: [0, 1, 'void'], readTemperature: [0, 1, 'float'], readHumidity: [0, 0, 'float'] },
};
const LIBRARY: Record<string, [string[], number]> = { Servo: [['Servo.h', 'ESP32Servo.h'], 0], LCD: [['LiquidCrystal_I2C.h'], 3], DHT: [['DHT.h'], 2] };

function wrap(type: Type, v: number): number {
  switch (type) {
    case 'int': return (Math.trunc(v) << 16) >> 16;
    case 'uint': return Math.trunc(v) & 0xffff;
    case 'long': return Math.trunc(v) | 0;
    case 'ulong': return Math.trunc(v) >>> 0;
    case 'byte': return Math.trunc(v) & 0xff;
    case 'char': return (Math.trunc(v) << 24) >> 24;
    case 'bool': return v ? 1 : 0;
    default: return v;
  }
}

const RANK: Record<Type, number> = { Servo: 0, LCD: 0, DHT: 0, void: 0, bool: 1, char: 2, byte: 3, int: 4, uint: 5, long: 6, ulong: 7, float: 8, String: 9 };
const wider = (a: Type, b: Type): Type => {
  const t = RANK[a] >= RANK[b] ? a : b;
  return RANK[t] < RANK.int ? 'int' : t;
};
const COMPARE = ['==', '!=', '<', '>', '<=', '>=', '&&', '||'];

/** Pemeriksaan sebelum jalan: nama yang belum dideklarasikan + tipe tiap ekspresi. */
function check(program: Program) {
  const scopes: Map<string, { type: Type; array: boolean; isConst: boolean }>[] = [new Map()];
  const lookup = (name: string) => {
    for (let i = scopes.length - 1; i >= 0; i--) {
      const s = scopes[i].get(name);
      if (s) return s;
    }
    return undefined;
  };
  const fail = (msg: string, line: number): never => { throw new SketchError(msg, line); };

  function expr(e: Expr): Type {
    const t = ((): Type => {
      switch (e.k) {
        case 'num': return e.type!;
        case 'str': return 'String';
        case 'id': {
          const s = lookup(e.name);
          if (s && OBJECT_TYPES.includes(s.type)) fail(`"${e.name}" adalah objek, panggil perintahnya seperti ${e.name}.begin()`, e.line);
          if (s) return s.type;
          if (e.name in CONSTANTS) return CONSTANTS[e.name][1];
          if (e.name === 'Serial') return 'bool';
          return fail(`"${e.name}" belum dideklarasikan (periksa ejaan dan huruf besar/kecil)`, e.line);
        }
        case 'index': {
          const s = lookup(e.name);
          if (!s) fail(`Array "${e.name}" belum dideklarasikan`, e.line);
          expr(e.i);
          if (s!.type === 'String' && !s!.array) return 'char';
          if (!s!.array) fail(`"${e.name}" bukan array`, e.line);
          return s!.type;
        }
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
        case 'cast': expr(e.e); return e.to;
        case 'list': e.items.forEach(expr); return 'int';
        case 'call': {
          e.args.forEach(expr);
          const user = program.funcs.get(e.name);
          if (user) {
            if (user.params.length !== e.args.length) fail(`Fungsi ${e.name} butuh ${user.params.length} argumen`, e.line);
            return user.ret;
          }
          if (e.name.endsWith('.length') && lookup(e.name.split('.')[0])?.type === 'String') return 'int';
          const [base, method] = e.name.split('.');
          const object = method ? lookup(base) : undefined;
          if (object && OBJECT_TYPES.includes(object.type)) {
            const m = METHODS[object.type][method];
            if (!m) fail(`"${base}" tidak punya perintah ${method}()`, e.line);
            if (e.args.length < m[0] || e.args.length > m[1]) fail(`Jumlah argumen ${e.name}() tidak sesuai`, e.line);
            return m[2];
          }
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
            const [headers, argc] = LIBRARY[s.type];
            if (!headers.some((h) => program.includes.has(h))) fail(`Tambahkan #include <${headers[0]}> di baris paling atas`, v.line);
            if (v.size !== undefined || v.init) fail(`"${v.name}" tidak bisa berupa array atau diberi nilai "="`, v.line);
            if ((v.args?.length ?? 0) !== argc) fail(`"${v.name}" butuh ${argc} nilai di dalam kurung`, v.line);
            v.args?.forEach(expr);
          }
          if (v.size) expr(v.size);
          if (v.init) expr(v.init);
          const scope = scopes[scopes.length - 1];
          if (scope.has(v.name)) fail(`"${v.name}" dideklarasikan dua kali`, v.line);
          scope.set(v.name, { type: s.type, array: v.size !== undefined, isConst: s.isConst });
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
      for (const p of f.params) scopes[scopes.length - 1].set(p.name, { type: p.type, array: false, isConst: false });
      f.body.forEach(stmt);
    });
  }
  for (const name of ['setup', 'loop'])
    if (!program.funcs.has(name)) fail(`Fungsi void ${name}() wajib ada`, 1);
}

export function compile(source: string): Program {
  const program = parse(source);
  check(program);
  return program;
}

type Signal = { s: 'break' } | { s: 'continue' } | { s: 'return'; v: Value } | undefined;
type Env = { vars: Map<string, Slot>; up: Env | null };

export function* execute(program: Program, host: Host): Run {
  // di ESP32 int berukuran 32 bit
  const sized = (t: Type): Type => (!host.wideInt ? t : t === 'int' ? 'long' : t === 'uint' ? 'ulong' : t);
  const globals: Env = { vars: new Map(), up: null };
  const statics = new Map<object, Slot>();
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
    if (type === 'String') return String(v);
    if (type === 'char') return String.fromCharCode(Number(v));
    if (type === 'float') return Number(v).toFixed(extra ?? 2);
    return Number(v).toString(extra ?? 10).toUpperCase();
  };

  function* evaluate(e: Expr, env: Env): Run<Value> {
    switch (e.k) {
      case 'num': return e.v;
      case 'str': return e.v;
      case 'id': return find(env, e.name)?.value ?? host.constants?.[e.name] ?? CONSTANTS[e.name]?.[0] ?? 1;
      case 'index': {
        const slot = find(env, e.name)!;
        const i = Number(yield* evaluate(e.i, env));
        if (typeof slot.value === 'string') return slot.value.charCodeAt(i) || 0;
        const arr = slot.value as (number | string)[];
        if (i < 0 || i >= arr.length) throw new SketchError(`Indeks ${i} di luar batas array "${e.name}" (ukuran ${arr.length})`, e.line);
        return arr[i];
      }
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
        return e.to === 'String' ? format(v, e.e.type!) : wrap(sized(e.to), Number(v));
      }
      case 'list': {
        const out: (number | string)[] = [];
        for (const item of e.items) out.push((yield* evaluate(item, env)) as number);
        return out;
      }
      case 'call': return yield* call(e, env);
    }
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

  function* lvalue(e: Expr, env: Env): Run<{ get: () => Value; set: (v: Value) => Value }> {
    const slot = find(env, (e as { name: string }).name)!;
    if (e.k === 'index') {
      const arr = slot.value as (number | string)[];
      const i = Number(yield* evaluate(e.i, env));
      if (!Array.isArray(arr) || i < 0 || i >= arr.length) throw new SketchError(`Indeks ${i} di luar batas array "${e.name}"`, e.line);
      return { get: () => arr[i], set: (v) => (arr[i] = convert(slot.type, v)) };
    }
    return { get: () => slot.value, set: (v) => (slot.value = convert(slot.type, v)) };
  }

  const convert = (type: Type, v: Value): number | string => (type === 'String' ? String(v) : wrap(sized(type), Number(v)));

  function* call(e: Extract<Expr, { k: 'call' }>, env: Env): Run<Value> {
    const args: Value[] = [];
    for (const a of e.args) args.push(yield* evaluate(a, env));
    const user = program.funcs.get(e.name);
    if (user) return yield* invoke(user, args);
    if (e.name.endsWith('.length')) return String(find(env, e.name.split('.')[0])!.value).length;
    const n = args.map(Number);
    const [base, method] = e.name.split('.');
    const object = method ? find(env, base) : undefined;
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
      const text = method === 'print' ? format(args[0], e.args[0].type!, args.length > 1 ? n[1] : undefined) : '';
      host.lcd(method, n, text);
      yield 40;
      return 0;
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
      case 'isnan': return Number.isNaN(n[0]) ? 1 : 0;
      case 'F': return args[0];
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
    f.params.forEach((p, i) => env.vars.set(p.name, { type: p.type, value: convert(p.type, args[i]), isConst: false }));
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
        const handle = s.type === 'Servo' ? host.servoCreate() : s.type === 'DHT' ? args[0] : 0;
        env.vars.set(d.name, { type: s.type, value: handle, isConst: true });
        continue;
      }
      let value: Value = s.type === 'String' ? '' : 0;
      if (d.size !== undefined) {
        const items = d.init ? ((yield* evaluate(d.init, env)) as (number | string)[]) : [];
        const size = d.size ? Number(yield* evaluate(d.size, env)) : items.length;
        if (size < 0 || size > 1000) throw new SketchError('Ukuran array maksimal 1000', d.line);
        value = Array.from({ length: size }, (_, i) => convert(s.type, items[i] ?? 0));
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
  for (;;) {
    yield 0;
    yield* invoke(loop, []);
  }
}
