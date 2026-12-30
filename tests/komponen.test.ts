import { describe, expect, it } from 'vitest';
import { Machine } from '../src/arduino/machine';
import { EMPTY_SKETCH, LESSONS } from '../src/lessons/lessons';
import { solve } from '../src/sim/circuit';
import { exportProject, importProject } from '../src/sim/io';
import { defaultPins, type Part, type PartProps, type PartType } from '../src/sim/types';

const p = (id: string, type: PartType, pins: string[], props: PartProps = {}): Part => ({ id, type, pins, props });
const w = (id: string, a: string, b: string) => p(id, 'wire', [a, b]);
const IDLE = 'void setup(){} void loop(){ delay(10); }';
const reading = (parts: Part[], id: string) => solve(parts, defaultPins()).parts.get(id)!;
const machine = (parts: Part[], code: string, board: 'uno' | 'nano' | 'esp32' = 'uno', ms = 100) => {
  const m = new Machine(parts, code, board);
  m.step(ms);
  if (m.error) throw m.error;
  return m;
};

describe('komponen baru', () => {
  const battery = p('v', 'battery', ['r:tp:1', 'r:tn:1']);

  it('baterai memberi 9 V dan menyalakan LED lewat resistor', () => {
    const parts = [battery, p('r', 'resistor', ['r:tp:5', 'b:j5'], { ohms: 1000 }), p('l', 'led', ['b:i5', 'r:tn:5'])];
    expect(reading(parts, 'l').i * 1000).toBeCloseTo((9 - 1.9) / (1000 + 15 + 2) * 1000, 1);
    expect(solve(parts, defaultPins()).warnings).toEqual([]);
  });
  it('baterai korslet diperingatkan', () => {
    expect(solve([battery, w('x', 'r:tp:2', 'r:tn:2')], defaultPins()).warnings.join()).toContain('baterai');
  });
  it('dioda hanya menghantar satu arah', () => {
    const forward = [w('a', 'ard:5V', 'b:a1'), p('d', 'diode', ['b:b1', 'b:b2']), p('r', 'resistor', ['b:c2', 'b:c3'], { ohms: 1000 }), w('g', 'b:a3', 'ard:GND1')];
    expect(reading(forward, 'd').i * 1000).toBeCloseTo((5 - 0.7) / 1001.5 * 1000, 1);
    const reverse = forward.map((q) => (q.id === 'd' ? { ...q, pins: [...q.pins].reverse() } : q));
    expect(reading(reverse, 'r').i).toBeCloseTo(0, 6);
  });

  // kolektor: 5V -> resistor beban -> C; basis: sumber -> resistor -> B; E -> GND
  const npn = (load: number, base: number | null): Part[] => [
    p('q', 'transistor', ['b:a10', 'b:a11', 'b:a12']),
    w('v', 'ard:5V', 'b:a1'), p('rc', 'resistor', ['b:b1', 'b:b10'], { ohms: load }),
    w('g', 'b:b12', 'ard:GND1'),
    ...(base === null ? [] : [w('s', 'ard:3V3', 'b:a5'), p('rb', 'resistor', ['b:b5', 'b:b11'], { ohms: base })]),
  ];
  it('transistor mati tanpa arus basis', () => {
    expect(reading(npn(1000, null), 'q').i).toBeCloseTo(0, 6);
  });
  it('transistor aktif: arus kolektor 100 kali arus basis', () => {
    const q = reading(npn(100, 100_000), 'q');
    expect(q.i / q.ib!).toBeCloseTo(100, 0);
    expect(q.i * 1000).toBeGreaterThan(1);
    expect(q.v).toBeGreaterThan(1);
  });
  it('transistor jenuh: C hampir sama dengan E', () => {
    const q = reading(npn(1000, 1000), 'q');
    expect(q.v).toBeLessThan(0.2);
    expect(q.i * 1000).toBeCloseTo(4.9, 0);
  });

  it('motor langsung dari pin melebihi batas 40 mA', () => {
    const parts = [p('m', 'motor', ['b:a1', 'b:a5']), w('s', 'ard:D9', 'b:b1'), w('g', 'b:b5', 'ard:GND1')];
    const m = machine(parts, 'void setup(){ pinMode(9, OUTPUT); digitalWrite(9, HIGH); } void loop(){ delay(10); }');
    expect(m.solution().warnings.join()).toContain('Pin D9 mengalirkan');
  });
  it('LED RGB punya tiga arus terpisah', () => {
    const parts = LESSONS.find((l) => l.id === 'rgb')!.solution.parts;
    const m = machine(parts, 'void setup(){ pinMode(9,OUTPUT); pinMode(11,OUTPUT); digitalWrite(9,1); digitalWrite(11,1); } void loop(){ delay(10); }');
    const [r, g, b] = m.solution().parts.get('c1')!.channels!;
    expect(r).toBeGreaterThan(0.005);
    expect(g).toBe(0);
    expect(b).toBeGreaterThan(0.001);
  });
  it('sakelar geser memindahkan COM', () => {
    const parts = (on: boolean): Part[] => [
      p('s', 'switch', ['b:j1', 'b:j2', 'b:j3'], { on }), w('v', 'ard:5V', 'b:h2'),
      w('a', 'b:h1', 'ard:A0'), w('b', 'b:h3', 'ard:A1'),
    ];
    const volts = (on: boolean) => ['A0', 'A1'].map((n) => Math.round(solve(parts(on), defaultPins()).volt(`ard:${n}`)));
    expect(volts(false)).toEqual([5, 0]);
    expect(volts(true)).toEqual([0, 5]);
  });
  it('relay menarik saat IN HIGH dan menutup COM ke NO', () => {
    const parts: Part[] = [
      p('k', 'relay', ['b:j1', 'b:j2', 'b:j3', 'b:j4', 'b:j5', 'b:j6']),
      w('v', 'ard:5V', 'b:h1'), w('g', 'ard:GND1', 'b:h2'), w('i', 'ard:D7', 'b:h3'),
      w('c', 'ard:3V3', 'b:h4'), w('no', 'b:h5', 'ard:A0'), w('nc', 'b:h6', 'ard:A1'),
    ];
    const run = (level: string) => machine(parts, `void setup(){ pinMode(7,OUTPUT); digitalWrite(7,${level}); } void loop(){ delay(10); }`).solution();
    const off = run('LOW'), on = run('HIGH');
    expect([off.engaged.has('k'), off.volt('ard:A0') > 3, off.volt('ard:A1') > 3]).toEqual([false, false, true]);
    expect([on.engaged.has('k'), on.volt('ard:A0') > 3, on.volt('ard:A1') > 3]).toEqual([true, true, false]);
  });

  describe('kapasitor', () => {
    const parts = (from: string): Part[] => [
      p('r', 'resistor', ['b:a1', 'b:a5'], { ohms: 10_000 }), p('k', 'capacitor', ['b:b5', 'b:b8'], { capacitance: 100 }),
      w('v', from, 'b:b1'), w('g', 'b:a8', 'ard:GND1'), w('a', 'b:c5', 'ard:A0'),
    ];
    it('terisi mengikuti kurva RC (tau = 1 detik)', () => {
      const m = machine(parts('ard:5V'), IDLE, 'uno', 1000);
      expect(m.solution().volt('ard:A0')).toBeCloseTo(5 * (1 - Math.exp(-1)), 1);
      for (let i = 0; i < 300; i++) m.step(16.7);
      expect(m.solution().volt('ard:A0')).toBeCloseTo(5, 1);
    });
    it('kosong lagi saat sumbernya dilepas', () => {
      const m = machine(parts('ard:5V'), IDLE, 'uno', 8000);
      m.setParts(parts('ard:GND2'));
      m.step(1000);
      expect(m.solution().volt('ard:A0')).toBeCloseTo(5 * Math.exp(-1), 1);
    });
    it('terbalik diperingatkan', () => {
      const reversed = parts('ard:5V').map((q) => (q.id === 'k' ? { ...q, pins: [...q.pins].reverse() } : q));
      expect(machine(reversed, IDLE, 'uno', 2000).solution().warnings.join()).toContain('terbalik');
    });
  });
});

describe('board', () => {
  const adc = (pin: string, power: string): Part[] => [
    p('t', 'pot', ['b:j3', 'b:j4', 'b:j5'], { pos: 0 }), w('v', `ard:${power}`, 'b:h3'), w('g', 'ard:GND1', 'b:h5'), w('s', `ard:${pin}`, 'b:h4'),
  ];
  const print = (body: string) => `void setup(){ Serial.begin(9600); ${body} } void loop(){ delay(1000); }`;

  it('Nano punya A6 dan A7', () => {
    expect(machine(adc('A7', '5V'), print('Serial.println(analogRead(A7)); Serial.println(analogRead(7));'), 'nano').serial).toBe('1023\n1023\n');
    expect(() => machine([], print('analogRead(A7);'), 'uno')).toThrow(/tidak ada di Arduino Uno/);
  });
  it('ESP32: ADC 12 bit, int 32 bit, LED_BUILTIN 2', () => {
    const m = machine(adc('D34', '3V3'), print('int x = 32767; x++; Serial.println(x); Serial.println(analogRead(34)); Serial.println(LED_BUILTIN);'), 'esp32');
    expect(m.serial).toBe('32768\n4094\n2\n');
  });
  it('ESP32 menolak pin yang tidak ada atau hanya input', () => {
    expect(() => machine([], print('pinMode(8, OUTPUT);'), 'esp32')).toThrow(/tidak ada/);
    expect(() => machine([], print('pinMode(34, OUTPUT);'), 'esp32')).toThrow(/hanya bisa/);
    expect(() => machine([], print('analogRead(23);'), 'esp32')).toThrow(/analogRead/);
  });
  it('ESP32 diberi 5 V diperingatkan', () => {
    expect(machine([w('x', 'ard:5V', 'ard:D34')], IDLE, 'esp32').solution().warnings.join()).toContain('GPIO34 menerima 5,0 V');
  });
  it('LCD di ESP32 memakai GPIO21 dan GPIO22', () => {
    const lcd = (sda: string, scl: string): Part[] => [
      p('c', 'lcd', ['b:j1', 'b:j2', 'b:j3', 'b:j4']), w('g', 'ard:GND1', 'b:h1'), w('v', 'ard:5V', 'b:h2'), w('a', sda, 'b:h3'), w('s', scl, 'b:h4'),
    ];
    const code = '#include <LiquidCrystal_I2C.h>\nLiquidCrystal_I2C lcd(0x27,16,2);\nvoid setup(){ lcd.init(); lcd.backlight(); lcd.print("Halo"); }\nvoid loop(){ delay(100); }';
    const good = machine(lcd('ard:D21', 'ard:D22'), code, 'esp32');
    expect([...good.screens().values()][0].lines[0].trim()).toBe('Halo');
    expect(machine(lcd('ard:D22', 'ard:D21'), code, 'esp32').hints()[0]).toContain('GPIO21');
  });
  it('BLE ditolak dengan jelas', () => {
    expect(() => machine([], `#include <BLEDevice.h>\n${EMPTY_SKETCH}`, 'esp32')).toThrow('BLE belum');
  });
  it('file menyimpan board; file lama dianggap Uno; kaki diperiksa sesuai board', () => {
    const parts = [w('a', 'ard:D34', 'b:a1')];
    const file = exportProject({ lessonId: 'bebas', board: 'esp32', parts, code: '' });
    expect(importProject(file).board).toBe('esp32');
    expect(() => importProject(file.replace('"board": "esp32",', ''))).toThrow(/Uno/);
    expect(importProject(exportProject({ lessonId: 'bebas', parts: [], code: '' })).board).toBe('uno');
  });
});
