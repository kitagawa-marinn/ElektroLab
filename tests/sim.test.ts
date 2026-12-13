import { describe, expect, it } from 'vitest';
import { Machine } from '../src/arduino/machine';
import { compile } from '../src/arduino/interpreter';
import { LESSONS, EMPTY_SKETCH, simulate } from '../src/lessons/lessons';
import { solve } from '../src/sim/circuit';
import { defaultPins, type Part } from '../src/sim/types';

const lesson = (id: string) => LESSONS.find((l) => l.id === id)!;
const sketch = (setup: string, loop = '', globals = '') => `${globals}\nvoid setup(){ Serial.begin(9600); ${setup} }\nvoid loop(){ ${loop} delay(1000); }`;
const output = (code: string) => {
  const m = new Machine([], code);
  m.step(10);
  if (m.error) throw m.error;
  return m.serial;
};

describe('rangkaian', () => {
  it('menghitung arus LED sesuai hukum Ohm', () => {
    const sol = solve(lesson('led').solution.parts, defaultPins());
    expect(sol.parts.get('l1')!.i * 1000).toBeCloseTo((5 - 1.9) / (220 + 15 + 0.5) * 1000, 1);
  });
  it('LED terbalik tidak menyala', () => {
    const parts = lesson('led').solution.parts.map((p) => (p.type === 'led' ? { ...p, pins: [...p.pins].reverse() } : p));
    expect(solve(parts, defaultPins()).parts.get('l1')!.i).toBe(0);
  });
  it('LED tanpa resistor putus', () => {
    const parts: Part[] = [
      { id: 'w', type: 'wire', pins: ['ard:5V', 'b:a1'], props: {} },
      { id: 'l', type: 'led', pins: ['b:b1', 'b:b2'], props: {} },
      { id: 'g', type: 'wire', pins: ['b:a2', 'ard:GND1'], props: {} },
    ];
    expect(simulate(parts, EMPTY_SKETCH, 100).burned.has('l')).toBe(true);
  });
  it('mendeteksi korsleting', () => {
    const sol = solve([{ id: 'w', type: 'wire', pins: ['ard:5V', 'ard:GND1'], props: {} }], defaultPins());
    expect(sol.warnings[0]).toContain('Korsleting');
  });
});

describe('interpreter Arduino', () => {
  it('pembagian bilangan bulat dan float', () => {
    expect(output(sketch('Serial.println(7/2); Serial.println(7/2.0); float x = 1; Serial.println(x/4);'))).toBe('3\n3.50\n0.25\n');
  });
  it('array, for, fungsi, String', () => {
    const code = sketch('int s = 0; for (int i = 0; i < 3; i++) s += data[i]; Serial.println("total=" + String(kali(s)));', '', 'int data[] = {1,2,3};\nint kali(int a){ return a * 2; }');
    expect(output(code)).toBe('total=12\n');
  });
  it('switch, while, do, ternary, static', () => {
    const code = sketch('for(int i=0;i<3;i++) Serial.print(f()); int k=0; do { k++; } while(k<5); switch(k){ case 5: Serial.print("L"); break; default: Serial.print("x"); } Serial.print(k>3 ? 1 : 0);', '', 'int f(){ static int n = 0; return ++n; }');
    expect(output(code)).toBe('123L1');
  });
  it('#define dan overflow int 16-bit', () => {
    expect(output(sketch('int x = BESAR; x++; Serial.println(x);', '', '#define BESAR 32767'))).toBe('-32768\n');
  });
  it('millis maju mengikuti delay', () => {
    const m = new Machine([], sketch('', 'Serial.println(millis()/1000);'));
    for (let i = 0; i < 180; i++) m.step(16.7);
    expect(m.serial).toBe('0\n1\n2\n3\n');
  });
  it('loop tanpa akhir tidak membekukan simulator', () => {
    const m = new Machine([], 'void setup(){} void loop(){ while(true){} }');
    m.step(16);
    expect(m.error).toBeNull();
    expect(m.time).toBeGreaterThanOrEqual(16000);
  });
  it('pesan error menyebut baris', () => {
    expect(() => compile('void setup(){\n  int a = 1\n}\nvoid loop(){}')).toThrowError(expect.objectContaining({ line: 2 }));
    expect(() => compile('void setup(){\n  led = 1;\n}\nvoid loop(){}')).toThrowError(/belum dideklarasikan/);
    expect(() => compile('const int a = 1;\nvoid setup(){ a = 2; }\nvoid loop(){}')).toThrowError(/konstanta/);
  });
});

describe('misi', () => {
  for (const l of LESSONS.filter((x) => x.check)) {
    it(`${l.id}: solusi lulus`, () => {
      const r = l.check!(l.solution.parts, l.solution.code);
      expect(r.message, r.message).toBeTruthy();
      expect(r.ok, r.message).toBe(true);
    });
    it(`${l.id}: papan kosong tidak lulus`, () => {
      expect(l.check!([], l.starter).ok).toBe(false);
    });
  }
  it('blink dengan delay salah ditolak', () => {
    const l = lesson('blink');
    expect(l.check!(l.solution.parts, l.solution.code.replaceAll('1000', '300')).ok).toBe(false);
  });
});
