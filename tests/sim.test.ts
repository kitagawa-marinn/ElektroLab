import { describe, expect, it } from 'vitest';
import { Machine } from '../src/arduino/machine';
import { compile } from '../src/arduino/interpreter';
import { LESSONS, EMPTY_SKETCH, simulate } from '../src/lessons/lessons';
import { solve } from '../src/sim/circuit';
import { defaultPins, type Part } from '../src/sim/types';
import { exportProject, importProject } from '../src/sim/io';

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
      const r = l.check!(l.solution.parts, l.solution.code, l.board);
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

describe('modul', () => {
  const l = (id: string) => LESSONS.find((x) => x.id === id)!;
  it('servo tanpa daya tidak bergerak', () => {
    const parts = l('servo').solution.parts.filter((p) => !['pv', 'pg'].includes(p.id));
    const r = simulate(parts, l('servo').solution.code, 2000);
    expect(r.samples.at(-1)!.angles).toEqual([]);
  });
  it('pulseIn mengikuti jarak', () => {
    const code = `${l('palang').starter.replace('void loop() {\n\n}', 'void loop() { Serial.println(jarak()); delay(500); }')}`
      .replace('void setup() {', 'void setup() {\n  Serial.begin(9600);');
    const m = new Machine(l('palang').solution.parts.map((p) => (p.type === 'ultrasonic' ? { ...p, props: { distance: 37 } } : p)), code);
    m.step(100);
    expect(m.error).toBeNull();
    expect(m.serial).toBe('37\n');
  });
  it('DHT tanpa sambungan menghasilkan nan', () => {
    const code = '#include <DHT.h>\nDHT dht(2, DHT11);\nvoid setup(){ Serial.begin(9600); float t = dht.readTemperature(); Serial.println(isnan(t)); }\nvoid loop(){}';
    expect(output(code)).toBe('1\n');
  });
  it('library wajib di-include dan library asing ditolak', () => {
    expect(() => compile('Servo s;\nvoid setup(){}\nvoid loop(){}')).toThrowError(/Servo\.h/);
    expect(() => compile('#include <FastLED.h>\nvoid setup(){}\nvoid loop(){}')).toThrowError(/belum tersedia/);
    expect(() => compile('#include <Servo.h>\nServo s;\nvoid setup(){ s.terbang(); }\nvoid loop(){}')).toThrowError(/tidak punya/);
  });
  it('sensor gas dan tanah memberi nilai analog', () => {
    const parts: Part[] = [
      { id: 'g', type: 'gas', pins: ['b:j1', 'b:j2', 'b:j3'], props: { gas: 0.5 } },
      { id: 'v', type: 'wire', pins: ['ard:5V', 'b:h1'], props: {} },
      { id: 'n', type: 'wire', pins: ['ard:GND1', 'b:h2'], props: {} },
      { id: 'a', type: 'wire', pins: ['ard:A0', 'b:h3'], props: {} },
    ];
    const sol = solve(parts, defaultPins());
    expect(sol.volt('ard:A0')).toBeCloseTo(2.5, 1);
    expect(sol.warnings).toEqual([]);
  });
});

describe('ekspor dan impor', () => {
  it('semua contoh jawaban bisa diekspor lalu diimpor tanpa berubah hasilnya', () => {
    for (const l of LESSONS) {
      const back = importProject(exportProject({ lessonId: l.id, board: l.board, ...l.solution }));
      expect(back.lessonId).toBe(l.id);
      expect(back.parts.map((p) => [p.type, p.pins])).toEqual(l.solution.parts.map((p) => [p.type, p.pins]));
      if (l.check) expect(l.check(back.parts, back.code, back.board).ok, l.id).toBe(true);
    }
  });
  const file = (parts: unknown) => JSON.stringify({ app: 'elektrolab', version: 1, lessonId: 'led', code: '', parts });
  it.each([
    ['bukan JSON', 'halo'],
    ['aplikasi lain', '{"app":"lain","version":1}'],
    ['jenis tak dikenal', file([{ type: 'constructor', pins: ['b:a1', 'b:a2'], props: {} }])],
    ['lubang tak ada', file([{ type: 'wire', pins: ['b:a1', 'b:z99'], props: {} }])],
    ['lubang dipakai dua kali', file([{ type: 'wire', pins: ['b:a1', 'b:a1'], props: {} }])],
    ['modul tidak berurutan', file([{ type: 'servo', pins: ['b:a1', 'b:a5', 'b:a9'], props: {} }])],
    ['terlalu banyak', file(Array.from({ length: 151 }, () => ({ type: 'wire', pins: [], props: {} })))],
  ])('menolak file: %s', (_name, text) => {
    expect(() => importProject(text)).toThrow();
  });
  it('membatasi nilai dan membuang properti asing', () => {
    const [part] = importProject(file([{ type: 'resistor', pins: ['b:a1', 'b:a2'], props: { ohms: -5, pressed: true, evil: 1, color: 'url(x)' } }])).parts;
    expect(part.props).toEqual({ ohms: 1 });
  });
});

describe('petunjuk LCD', () => {
  const { parts, code } = lesson('lcd-suhu').solution;
  const run = (list: Part[], sketchCode = code) => {
    const m = new Machine(list, sketchCode);
    m.step(2000);
    return m;
  };
  const move = (from: string, to: string) => parts.map((p) => ({ ...p, pins: p.pins.map((q) => (q === from ? to : q)) }));
  it('diam bila sambungan benar', () => {
    expect(run(parts).hints()).toEqual([]);
  });
  it('memberi tahu kabel SDA/SCL yang salah atau tertukar', () => {
    expect(run(move('ard:A4', 'ard:A2')).hints()).toEqual(['LCD belum menerima data: sambungkan SDA ke A4.']);
    const swapped = parts.map((p) => ({ ...p, pins: p.pins.map((q) => (q === 'ard:A4' ? 'ard:A5' : q === 'ard:A5' ? 'ard:A4' : q)) }));
    expect(run(swapped).hints()[0]).toContain('tertukar');
  });
  it('menampilkan (char)223 sebagai simbol derajat', () => {
    const degree = code.replace('lcd.print(" C  ");', 'lcd.print((char)223); lcd.print("C");');
    expect([...run(parts, degree).screens().values()][0].lines[0]).toContain('28.0°C');
  });
});
