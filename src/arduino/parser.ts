import { lex, SketchError, type Token } from './lexer.js';

export type Type = 'void' | 'int' | 'uint' | 'short' | 'ushort' | 'long' | 'ulong' | 'byte' | 'char' | 'bool' | 'float' | 'String' | 'Servo' | 'LCD' | 'DHT' | 'OLED' | 'IRrecv' | 'IRsend' | 'IRResults' | 'MPU';
export const OBJECT_TYPES: Type[] = ['Servo', 'LCD', 'DHT', 'OLED', 'IRrecv', 'IRsend', 'IRResults', 'MPU'];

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
  | { k: 'index'; name: string; i: Expr; j?: Expr }
  | { k: 'cast'; to: Type; e: Expr; extra?: Expr }
  | { k: 'ref'; e: Expr }
  | { k: 'list'; items: Expr[] }
);

export interface Declarator { name: string; size?: Expr | null; size2?: Expr | null; init?: Expr; args?: Expr[]; line: number }

export type Stmt = { line: number } & (
  | { k: 'decl'; type: Type; isConst: boolean; isStatic: boolean; pointer: boolean; vars: Declarator[] }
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

export interface Func { name: string; ret: Type; params: { type: Type; name: string; array: boolean }[]; body: Stmt[]; line: number }
export interface Program { globals: Stmt[]; funcs: Map<string, Func>; includes: Set<string> }

const TYPE_WORDS: Record<string, Type> = {
  void: 'void', int: 'int', long: 'long', float: 'float', double: 'float', bool: 'bool', boolean: 'bool', byte: 'byte',
  char: 'char', String: 'String', short: 'short', word: 'uint', size_t: 'uint',
  Servo: 'Servo', LiquidCrystal_I2C: 'LCD', DHT: 'DHT', Adafruit_SSD1306: 'OLED',
  IRrecv: 'IRrecv', IRsend: 'IRsend', decode_results: 'IRResults', MPU6050: 'MPU',
  uint8_t: 'byte', int8_t: 'int', int16_t: 'short', uint16_t: 'ushort', int32_t: 'long', uint32_t: 'ulong',
};
const QUALIFIERS = ['const', 'static', 'volatile', 'unsigned', 'signed'];
const PRECEDENCE = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];

export function parse(source: string): Program {
  const includes = new Set<string>();
  const toks = lex(source, includes);
  let pos = 0;
  const peek = (n = 0): Token => toks[Math.min(pos + n, toks.length - 1)];
  const next = () => toks[pos++] ?? toks[toks.length - 1];
  const is = (v: string) => peek().t === 'op' && peek().v === v;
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
  const startsType = (n = 0) => peek(n).t === 'id' && (peek(n).v in TYPE_WORDS || QUALIFIERS.includes(peek(n).v));

  function typeSpec() {
    let isConst = false, isStatic = false, unsigned = false, pointer = false;
    let base: Type | undefined;
    while (startsType() || (base && is('*'))) {
      const w = next().v;
      if (w === '*') pointer = true;
      else if (w === 'const') isConst = true;
      else if (w === 'static') isStatic = true;
      else if (w === 'unsigned') unsigned = true;
      else if (w in TYPE_WORDS) base = (base === 'long' || base === 'short') && w === 'int' ? base : TYPE_WORDS[w];
    }
    let type: Type = base ?? 'int';
    if (unsigned) type = type === 'long' ? 'ulong' : type === 'char' ? 'byte' : type === 'short' ? 'ushort' : 'uint';
    // "char *teks" diperlakukan sebagai String; penunjuk lain sebagai array
    if (pointer && type === 'char') { type = 'String'; pointer = false; }
    return { type, isConst: isConst && !pointer, isStatic, pointer };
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
      let name = t.v;
      if (name in TYPE_WORDS && is('(')) {
        next();
        const e = expr();
        const extra = TYPE_WORDS[name] === 'String' && eat(',') ? expr() : undefined;
        expect(')');
        return { k: 'cast', to: TYPE_WORDS[name], e, extra, line };
      }
      if (eat('.')) name += '.' + ident();
      // IrReceiver.decodedIRData.command: satu-satunya nama bertingkat tiga
      if (name === 'IrReceiver.decodedIRData' && eat('.')) name += '.' + ident();
      if (eat('(')) {
        const args: Expr[] = [];
        if (!is(')')) do args.push(expr()); while (eat(','));
        expect(')');
        return { k: 'call', name, args, line };
      }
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

  function unary(): Expr {
    const t = peek();
    if (t.t === 'op') {
      if (t.v === '&') { next(); return { k: 'ref', e: unary(), line: t.line }; }
      if (t.v === '++' || t.v === '--') { next(); return { k: 'incdec', op: t.v, prefix: true, e: unary(), line: t.line }; }
      if (['!', '-', '+', '~'].includes(t.v)) { next(); return { k: 'un', op: t.v, e: unary(), line: t.line }; }
      if (t.v === '(' && startsType(1)) {
        next();
        const { type } = typeSpec();
        expect(')');
        return { k: 'cast', to: type, e: unary(), line: t.line };
      }
    }
    let e = primary();
    // perintah pada hasil ekspresi: kata[i].length(), String(x).c_str()
    while (eat('.')) {
      const method = ident();
      expect('(');
      const args: Expr[] = [];
      if (!is(')')) do args.push(expr()); while (eat(','));
      expect(')');
      e = { k: 'call', name: '.' + method, args, target: e, line: e.line };
    }
    while (is('++') || is('--')) e = { k: 'incdec', op: next().v as '++', prefix: false, e, line: t.line };
    return e;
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
      if (c.k !== 'id' && c.k !== 'index') throw new SketchError('Sisi kiri "=" harus berupa variabel', t.line);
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

  function declaration(spec: ReturnType<typeof typeSpec>, line: number): Stmt {
    const vars: Declarator[] = [];
    do {
      const l = peek().line;
      const name = ident();
      const d: Declarator = { name, line: l };
      if (eat('[')) {
        d.size = is(']') ? null : expr();
        expect(']');
        if (eat('[')) {
          d.size2 = is(']') ? null : expr();
          expect(']');
        }
      }
      if (OBJECT_TYPES.includes(spec.type) && eat('(')) {
        d.args = [];
        if (!is(')')) do d.args.push(expr()); while (eat(','));
        expect(')');
      }
      if (eat('=')) d.init = initializer();
      vars.push(d);
    } while (eat(','));
    expect(';');
    return { k: 'decl', ...spec, vars, line };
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
    if (startsType() && !(peek(1).t === 'op' && peek(1).v === '(')) return declaration(typeSpec(), line);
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

  const globals: Stmt[] = [];
  const funcs = new Map<string, Func>();
  while (peek().t !== 'eof') {
    const line = peek().line;
    if (eat(';')) continue;
    if (!startsType()) throw new SketchError(`"${peek().v}" tidak boleh ada di luar fungsi`, line);
    const spec = typeSpec();
    if (peek().t === 'id' && peek(1).v === '(' && !OBJECT_TYPES.includes(spec.type)) {
      const name = ident();
      expect('(');
      const params: Func['params'] = [];
      if (!is(')')) {
        do {
          if (peek().v === 'void' && peek(1).v === ')') { next(); break; }
          const { type, pointer } = typeSpec();
          const param = { type, name: ident(), array: pointer };
          if (eat('[')) { if (!is(']')) expr(); expect(']'); param.array = true; }
          params.push(param);
        } while (eat(','));
      }
      expect(')');
      if (eat(';')) continue; // prototipe
      expect('{');
      funcs.set(name, { name, ret: spec.type, params, body: block(), line });
    } else globals.push(declaration(spec, line));
  }
  return { globals, funcs, includes };
}
