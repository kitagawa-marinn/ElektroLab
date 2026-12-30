// Nilai yang dipegang program saat berjalan.
import { SketchError } from './lexer.js';
import type { Type } from './parser.js';

export type Value = number | string | Value[] | Struct | Pointer;
export interface Slot { type: Type; value: Value; isConst: boolean }

/** satu objek struct/class */
export class Struct {
  constructor(readonly cls: string, readonly fields: Map<string, Slot>) {}
}

/** menunjuk ke satu variabel, atau ke satu tempat di dalam array */
export class Pointer {
  constructor(readonly box: Value[] | Slot, readonly at = 0) {}

  private index(offset: number, line: number) {
    const i = this.at + offset;
    const size = Array.isArray(this.box) ? this.box.length : 1;
    if (!(i >= 0 && i < size)) throw new SketchError('Pointer menunjuk ke luar data', line);
    return i;
  }

  get(line: number, offset = 0): Value {
    const i = this.index(offset, line);
    return Array.isArray(this.box) ? this.box[i] : this.box.value;
  }

  set(value: Value, line: number, offset = 0) {
    const i = this.index(offset, line);
    if (Array.isArray(this.box)) this.box[i] = value;
    else this.box.value = value;
    return value;
  }

  move(by: number) {
    return new Pointer(this.box, this.at + Math.trunc(by));
  }

  same(other: Value) {
    return other instanceof Pointer && other.box === this.box && other.at === this.at;
  }
}

export const copyValue = (v: Value): Value =>
  Array.isArray(v) ? v.map(copyValue)
    : v instanceof Struct ? new Struct(v.cls, new Map([...v.fields].map(([name, f]) => [name, { ...f, value: copyValue(f.value) }])))
      : v;
