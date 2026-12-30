import { lex, SketchError, type Token } from './lexer.js';

type Plain = 'void' | 'int' | 'uint' | 'short' | 'ushort' | 'long' | 'ulong' | 'byte' | 'char' | 'bool' | 'float' | 'String' | 'Servo' | 'LCD' | 'DHT' | 'OLED' | 'IRrecv' | 'IRsend' | 'IRResults' | 'MPU' | 'BT' | 'Web';
/** `@Nama` = struct/class buatan sendiri, `*T` = pointer ke T */
export type Type = Plain | `@${string}` | `*${string}`;
export const OBJECT_TYPES: Type[] = ['Servo', 'LCD', 'DHT', 'OLED', 'IRrecv', 'IRsend', 'IRResults', 'MPU', 'BT', 'Web'];

export type Expr = { line: number; type?: Type } & (
  | { k: 'num'; v: number }
  | { k: 'str'; v: string }
  | { k: 'id'; name: string }
  | { k: 'un'; op: string; e: Expr }
  | { k: 'incdec'; op: '++' | '--'; prefix: boolean; e: Expr }
  | { k: 'bin'; op: string; l: Expr; r: Expr }
  | { k: 'assign'; op: string; l: Expr; r: Expr }
  | { k: 'cond'; c: Expr; a: Expr; b: Expr }
  | { k: 'call'; name: string; args: Expr[]; target?: Expr }
  | { k: 'method'; obj: Expr; cls: string; method: string; args: Expr[] }
  | { k: 'member'; target: Expr; field: string }
  | { k: 'index'; name: string; target?: Expr; i: Expr; j?: Expr }
  | { k: 'cast'; to: Type; e: Expr; extra?: Expr }
  | { k: 'ref'; e: Expr }
  | { k: 'list'; items: Expr[] }
);

/** `type` hanya diisi bila berbeda dari tipe deklarasinya (misalnya `int a, *p;`) */
export interface Declarator { name: string; type?: Type; size?: Expr | null; size2?: Expr | null; init?: Expr; args?: Expr[]; line: number }

export type Decl = { line: number; k: 'decl'; type: Type; isConst: boolean; isStatic: boolean; vars: Declarator[] };

export type Stmt = { line: number } & (
  | Omit<Decl, 'line'>
  | { k: 'expr'; e: Expr }
  | { k: 'block'; body: Stmt[] }
  | { k: 'if'; c: Expr; a: Stmt; b?: Stmt }
  | { k: 'for'; init?: Stmt; c?: Expr; step?: Expr; body: Stmt }
  | { k: 'while'; c: Expr; body: Stmt }
  | { k: 'do'; c: Expr; body: Stmt }
  | { k: 'switch'; e: Expr; cases: { test: Expr | null; body: Stmt[] }[] }
  | { k: 'return'; e?: Expr }
  | { k: 'break' }
  | { k: 'continue' }
  | { k: 'empty' }
);

export interface Param { type: Type; name: string; array: boolean; ref: boolean }
export interface Func { name: string; ret: Type; params: Param[]; body: Stmt[]; line: number }
export interface ClassDef {
  name: string;
  fields: Decl[];
  methods: Map<string, Func>;
  ctor?: Func & { inits: { field: string; args: Expr[]; line: number }[] };
  /** nama anggota yang hanya boleh dipakai dari dalam class */
  hidden: Set<string>;
}
export interface Program { globals: Stmt[]; funcs: Map<string, Func>; classes: Map<string, ClassDef>; includes: Set<string> }

const TYPE_WORDS: Record<string, Type> = {
  void: 'void', int: 'int', long: 'long', float: 'float', double: 'float', bool: 'bool', boolean: 'bool', byte: 'byte',
  char: 'char', String: 'String', short: 'short', word: 'uint', size_t: 'uint',
  Servo: 'Servo', LiquidCrystal_I2C: 'LCD', DHT: 'DHT', Adafruit_SSD1306: 'OLED',
  IRrecv: 'IRrecv', IRsend: 'IRsend', decode_results: 'IRResults', MPU6050: 'MPU',
  BluetoothSerial: 'BT', WebServer: 'Web', ESP8266WebServer: 'Web', IPAddress: 'String',
  uint8_t: 'byte', int8_t: 'short', int16_t: 'short', uint16_t: 'ushort', int32_t: 'long', uint32_t: 'ulong',
};
const QUALIFIERS = ['const', 'static', 'volatile', 'unsigned', 'signed'];
const TAGS = ['struct', 'class', 'enum'];
const PRECEDENCE = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];

export function parse(source: string): Program {
  const includes = new Set<string>();
  const toks = lex(source, includes);
  let pos = 0;
  /** nama tipe buatan sendiri */
  const own = new Map<string, Type>();
  const globals: Stmt[] = [];
  const funcs = new Map<string, Func>();
  const classes = new Map<string, ClassDef>();

  const peek = (n = 0): Token => toks[Math.min(pos + n, toks.length - 1)];
  const next = () => toks[pos++] ?? toks[toks.length - 1];
  const is = (v: string, n = 0) => peek(n).t === 'op' && peek(n).v === v;
  const eat = (v: string) => (is(v) ? (pos++, true) : false);
  const expect = (v: string): Token => {
    if (is(v)) return next();
    const found = peek();
    const line = v === ';' && pos > 0 ? toks[pos - 1].line : found.line;
    throw new SketchError(
      v === ';' ? 'Kurang titik koma ";" di akhir perintah' : `Diharapkan "${v}" tetapi ditemukan "${found.v || 'akhir kode'}"`,
      line,
    );
  };
  const ident = () => {
    const t = next();
    if (t.t !== 'id') throw new SketchError(`Diharapkan sebuah nama, bukan "${t.v}"`, t.line);
    return t.v;
  };
  const typeWord = (name: string): Type | undefined => (Object.hasOwn(TYPE_WORDS, name) ? TYPE_WORDS[name] : own.get(name));
  const startsType = (n = 0) => peek(n).t === 'id' && (!!typeWord(peek(n).v) || QUALIFIERS.includes(peek(n).v) || TAGS.includes(peek(n).v));

  function typeSpec() {
    let isConst = false, isStatic = false, unsigned = false, ref = false, stars = 0;
    let base: Type | undefined;
    while (startsType() || (base && (is('*') || is('&')))) {
      const w = next().v;
      if (w === '*') stars++;
      else if (w === '&') ref = true;
      else if (w === 'const') isConst = true;
      else if (w === 'static') isStatic = true;
      else if (w === 'unsigned') unsigned = true;
      else {
        const found = typeWord(w);
        if (found) base = (base === 'long' || base === 'short') && w === 'int' ? base : found;
      }
    }
    let type: Type = base ?? 'int';
    if (unsigned) type = type === 'long' ? 'ulong' : type === 'char' ? 'byte' : type === 'short' ? 'ushort' : 'uint';
    // "char *teks" diperlakukan sebagai String
    if (stars && type === 'char') { type = 'String'; stars--; }
    const pointer: Type = stars ? `${'*'.repeat(stars)}${type}` as Type : type;
    return { type: pointer, plain: type, isConst: isConst && !stars, isStatic, ref };
  }

  function args(): Expr[] {
    const out: Expr[] = [];
    if (!is(')')) do out.push(expr()); while (eat(','));
    expect(')');
    return out;
  }

  function primary(): Expr {
    const t = next();
    const line = t.line;
    if (t.t === 'num') {
      const raw = t.v;
      const hex = /^0[xb]/.test(raw);
      const clean = raw.replace(hex ? /[uUlL]+$/ : /[uUlLfF]+$/, '');
      const isFloat = !hex && /[.eE]|[fF]$/.test(raw);
      const v = Number(clean);
      return { k: 'num', v, line, type: isFloat ? 'float' : v > 32767 ? 'long' : 'int' };
    }
    if (t.t === 'str') return { k: 'str', v: t.v, line };
    if (t.t === 'char') return { k: 'num', v: t.v.charCodeAt(0), line, type: 'char' };
    if (t.t === 'id') {
      if (t.v === 'new' || t.v === 'delete') throw new SketchError('"new" dan "delete" belum didukung: buat variabel atau array biasa', line);
      let name = t.v;
      const cast = Object.hasOwn(TYPE_WORDS, name) ? TYPE_WORDS[name] : undefined;
      if (cast && is('(')) {
        next();
        const e = expr();
        const extra = cast === 'String' && eat(',') ? expr() : undefined;
        expect(')');
        return { k: 'cast', to: cast, e, extra, line };
      }
      // "Serial.print(" dan sejenisnya satu nama; anggota struct ditangani setelahnya
      if (name === 'IrReceiver') while (eat('.')) name += '.' + ident();
      else if (is('.') && is('(', 2)) { next(); name += '.' + ident(); }
      if (eat('(')) return { k: 'call', name, args: args(), line };
      if (eat('[')) {
        const i = expr();
        expect(']');
        let j: Expr | undefined;
        if (eat('[')) { j = expr(); expect(']'); }
        return { k: 'index', name, i, j, line };
      }
      return { k: 'id', name, line };
    }
    if (t.v === '(') {
      const e = expr();
      expect(')');
      return e;
    }
    throw new SketchError(`Tidak mengerti "${t.v || 'akhir kode'}" di sini`, line);
  }

  /** yang menempel di belakang nilai: .anggota, ->anggota, [i], ++, -- */
  function postfix(): Expr {
    let e = primary();
    for (;;) {
      const line = peek().line;
      if (is('.') || is('->')) {
        if (next().v === '->') e = { k: 'un', op: '*', e, line };
        const name = ident();
        e = eat('(') ? { k: 'call', name: '.' + name, args: args(), target: e, line } : { k: 'member', target: e, field: name, line };
      } else if (eat('[')) {
        const i = expr();
        expect(']');
        e = { k: 'index', name: '', target: e, i, line };
      } else if (is('++') || is('--')) {
        e = { k: 'incdec', op: next().v as '++', prefix: false, e, line };
      } else return e;
    }
  }

  function unary(): Expr {
    const t = peek();
    if (t.t === 'op') {
      if (t.v === '&') { next(); return { k: 'ref', e: unary(), line: t.line }; }
      if (t.v === '++' || t.v === '--') { next(); return { k: 'incdec', op: t.v, prefix: true, e: unary(), line: t.line }; }
      if (['!', '-', '+', '~', '*'].includes(t.v)) { next(); return { k: 'un', op: t.v, e: unary(), line: t.line }; }
      if (t.v === '(' && startsType(1)) {
        next();
        const { type } = typeSpec();
        expect(')');
        return { k: 'cast', to: type, e: unary(), line: t.line };
      }
    }
    return postfix();
  }

  function binary(level: number): Expr {
    if (level === PRECEDENCE.length) return unary();
    let l = binary(level + 1);
    while (peek().t === 'op' && PRECEDENCE[level].includes(peek().v)) {
      const op = next();
      l = { k: 'bin', op: op.v, l, r: binary(level + 1), line: op.line };
    }
    return l;
  }

  const assignable = (e: Expr) => e.k === 'id' || e.k === 'index' || e.k === 'member' || (e.k === 'un' && e.op === '*');

  function expr(): Expr {
    const c = binary(0);
    const t = peek();
    if (eat('?')) {
      const a = expr();
      expect(':');
      return { k: 'cond', c, a, b: expr(), line: t.line };
    }
    if (t.t === 'op' && ['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>='].includes(t.v)) {
      next();
      if (!assignable(c)) throw new SketchError('Sisi kiri "=" harus berupa variabel', t.line);
      return { k: 'assign', op: t.v, l: c, r: expr(), line: t.line };
    }
    return c;
  }

  /** nilai awal: ekspresi biasa atau daftar { ... } yang boleh bertingkat */
  function initializer(depth = 0): Expr {
    const line = peek().line;
    if (depth > 3 || !eat('{')) return expr();
    const items: Expr[] = [];
    while (!is('}')) { items.push(initializer(depth + 1)); if (!eat(',')) break; }
    expect('}');
    return { k: 'list', items, line };
  }

  function declaration(spec: ReturnType<typeof typeSpec>, line: number): Decl {
    const vars: Declarator[] = [];
    do {
      const l = peek().line;
      // pada "int *p, q;" bintang hanya milik nama pertama
      let type = spec.type;
      if (vars.length) {
        let stars = 0;
        while (eat('*')) stars++;
        type = stars ? `${'*'.repeat(stars)}${spec.plain}` as Type : spec.plain;
      }
      const name = ident();
      const d: Declarator = { name, line: l, ...(type !== spec.type && { type }) };
      if (eat('[')) {
        d.size = is(']') ? null : expr();
        expect(']');
        if (eat('[')) {
          d.size2 = is(']') ? null : expr();
          expect(']');
        }
      }
      if ((OBJECT_TYPES.includes(type) || type.startsWith('@')) && eat('(')) d.args = args();
      if (eat('=')) d.init = initializer();
      vars.push(d);
    } while (eat(','));
    expect(';');
    return { k: 'decl', type: spec.type, isConst: spec.isConst, isStatic: spec.isStatic, vars, line };
  }

  function block(): Stmt[] {
    const body: Stmt[] = [];
    while (!is('}')) {
      if (peek().t === 'eof') throw new SketchError('Kurang kurung kurawal penutup "}"', peek().line);
      body.push(statement());
    }
    next();
    return body;
  }

  function paren(): Expr {
    expect('(');
    const e = expr();
    expect(')');
    return e;
  }

  function statement(): Stmt {
    const t = peek();
    const line = t.line;
    if (eat('{')) return { k: 'block', body: block(), line };
    if (eat(';')) return { k: 'empty', line };
    if (startsType() && !is('(', 1)) return declaration(typeSpec(), line);
    if (t.t === 'id') {
      switch (t.v) {
        case 'if': {
          next();
          const c = paren();
          const a = statement();
          let b: Stmt | undefined;
          if (peek().t === 'id' && peek().v === 'else') { next(); b = statement(); }
          return { k: 'if', c, a, b, line };
        }
        case 'for': {
          next();
          expect('(');
          let init: Stmt | undefined;
          if (!eat(';')) {
            if (startsType()) init = declaration(typeSpec(), line);
            else { init = { k: 'expr', e: expr(), line }; expect(';'); }
          }
          const c = is(';') ? undefined : expr();
          expect(';');
          const step = is(')') ? undefined : expr();
          expect(')');
          return { k: 'for', init, c, step, body: statement(), line };
        }
        case 'while': { next(); const c = paren(); return { k: 'while', c, body: statement(), line }; }
        case 'do': {
          next();
          const body = statement();
          if (next().v !== 'while') throw new SketchError('"do" harus diikuti "while"', line);
          const c = paren();
          expect(';');
          return { k: 'do', c, body, line };
        }
        case 'switch': {
          next();
          const e = paren();
          expect('{');
          const cases: { test: Expr | null; body: Stmt[] }[] = [];
          while (!eat('}')) {
            const w = next();
            if (w.v === 'case') cases.push({ test: binary(0), body: [] });
            else if (w.v === 'default') cases.push({ test: null, body: [] });
            else throw new SketchError('Di dalam switch diharapkan "case" atau "default"', w.line);
            expect(':');
            while (!is('}') && !['case', 'default'].includes(peek().v)) {
              if (peek().t === 'eof') throw new SketchError('switch belum ditutup "}"', line);
              cases[cases.length - 1].body.push(statement());
            }
          }
          return { k: 'switch', e, cases, line };
        }
        case 'return': {
          next();
          const e = is(';') ? undefined : expr();
          expect(';');
          return { k: 'return', e, line };
        }
        case 'break': next(); expect(';'); return { k: 'break', line };
        case 'continue': next(); expect(';'); return { k: 'continue', line };
      }
    }
    const e = expr();
    expect(';');
    return { k: 'expr', e, line };
  }

  function params(): Param[] {
    const out: Param[] = [];
    if (!is(')')) {
      do {
        if (peek().v === 'void' && is(')', 1)) { next(); break; }
        const { type, ref } = typeSpec();
        const param: Param = { type, name: ident(), array: false, ref };
        if (eat('[')) { if (!is(']')) expr(); expect(']'); param.array = true; }
        if (is('=')) throw new SketchError('Nilai bawaan parameter belum didukung simulator', peek().line);
        out.push(param);
      } while (eat(','));
    }
    expect(')');
    return out;
  }

  /** enum { A, B = 5, C } menjadi konstanta int */
  function enumeration(line: number) {
    expect('{');
    let previous: string | null = null;
    while (!eat('}')) {
      const at = peek().line;
      const name = ident();
      const init: Expr = eat('=') ? binary(0)
        : previous === null ? { k: 'num', v: 0, type: 'int', line: at }
          : { k: 'bin', op: '+', l: { k: 'id', name: previous, line: at }, r: { k: 'num', v: 1, type: 'int', line: at }, line: at };
      globals.push({ k: 'decl', type: 'int', isConst: true, isStatic: false, vars: [{ name, init, line: at }], line });
      previous = name;
      if (!eat(',')) { expect('}'); break; }
    }
  }

  /** isi `struct`/`class`, dipanggil setelah namanya */
  function classBody(name: string, isClass: boolean): ClassDef {
    const def: ClassDef = { name, fields: [], methods: new Map(), hidden: new Set() };
    let hidden = isClass;
    expect('{');
    while (!eat('}')) {
      const line = peek().line;
      if (peek().t === 'eof') throw new SketchError(`${name} belum ditutup "}"`, line);
      if (eat(';')) continue;
      if (['public', 'private', 'protected'].includes(peek().v) && is(':', 1)) {
        hidden = next().v !== 'public';
        next();
        continue;
      }
      if (peek().v === name && is('(', 1)) { // konstruktor
        next(); next();
        const list = params();
        const inits: { field: string; args: Expr[]; line: number }[] = [];
        if (eat(':'))
          do {
            const at = peek().line, field = ident();
            const close = eat('(') ? ')' : (expect('{'), '}');
            const values: Expr[] = [];
            if (!is(close)) do values.push(expr()); while (eat(','));
            expect(close);
            inits.push({ field, args: values, line: at });
          } while (eat(','));
        expect('{');
        if (def.ctor) throw new SketchError(`Simulator hanya mendukung satu konstruktor per class`, line);
        def.ctor = { name, ret: 'void', params: list, inits, body: block(), line };
        continue;
      }
      if (!startsType()) throw new SketchError(`"${peek().v}" belum didukung di dalam ${isClass ? 'class' : 'struct'}`, line);
      const spec = typeSpec();
      if (peek().t === 'id' && is('(', 1) && !OBJECT_TYPES.includes(spec.type)) {
        const method = ident();
        next();
        const list = params();
        if (peek().v === 'const') next();
        expect('{');
        def.methods.set(method, { name: method, ret: spec.type, params: list, body: block(), line });
        if (hidden) def.hidden.add(method);
      } else {
        const field = declaration(spec, line);
        def.fields.push(field);
        if (hidden) for (const v of field.vars) def.hidden.add(v.name);
      }
    }
    return def;
  }

  /** `struct X {...};`, `class X {...};`, `enum X {...};`, atau `typedef struct {...} X;` */
  function typeDefinition(): boolean {
    const typedef = peek().v === 'typedef';
    const at = typedef ? 1 : 0;
    const tag = peek(at).v;
    if (!TAGS.includes(tag)) {
      if (typedef) throw new SketchError('typedef hanya didukung untuk struct dan enum', peek().line);
      return false;
    }
    const named = peek(at + 1).t === 'id';
    const body = is('{', at + (named ? 2 : 1));
    if (!body) {
      if (is(':', at + 2)) throw new SketchError('Pewarisan class belum didukung simulator', peek().line);
      return false; // "struct X nama;" adalah deklarasi biasa
    }
    const line = peek().line;
    pos += at + 1;
    let name = named ? ident() : '';
    // nama typedef baru diketahui setelah isinya, jadi cari dulu penutupnya
    if (!name) {
      let depth = 0, k = 0;
      do { if (is('{', k)) depth++; else if (is('}', k)) depth--; k++; } while (depth && peek(k).t !== 'eof');
      if (peek(k).t !== 'id') throw new SketchError(`${tag} harus punya nama`, line);
      name = peek(k).v;
    }
    if (classes.has(name) || Object.hasOwn(TYPE_WORDS, name)) throw new SketchError(`Tipe "${name}" sudah ada`, line);
    if (tag === 'enum') {
      own.set(name, 'int');
      enumeration(line);
    } else {
      own.set(name, `@${name}`);
      classes.set(name, classBody(name, tag === 'class'));
    }
    if (typedef) {
      const alias = ident();
      own.set(alias, own.get(name)!);
      expect(';');
      return true;
    }
    if (!eat(';')) {
      // struct Titik { ... } titik1, titik2;
      globals.push(declaration({ type: own.get(name)!, plain: own.get(name)!, isConst: false, isStatic: false, ref: false }, line));
    }
    return true;
  }

  while (peek().t !== 'eof') {
    const line = peek().line;
    if (eat(';')) continue;
    if ((peek().v === 'typedef' || TAGS.includes(peek().v)) && typeDefinition()) continue;
    if (!startsType()) throw new SketchError(`"${peek().v}" tidak boleh ada di luar fungsi`, line);
    const spec = typeSpec();
    // "Lampu satu(8);" adalah objek, "Titik buat(int x)" adalah fungsi
    const object = OBJECT_TYPES.includes(spec.type) || (spec.type.startsWith('@') && !startsType(2) && !is(')', 2));
    if (peek().t === 'id' && is('(', 1) && !object) {
      const name = ident();
      expect('(');
      const list = params();
      if (eat(';')) continue; // prototipe
      expect('{');
      funcs.set(name, { name, ret: spec.type, params: list, body: block(), line });
    } else globals.push(declaration(spec, line));
  }
  return { globals, funcs, classes, includes };
}
