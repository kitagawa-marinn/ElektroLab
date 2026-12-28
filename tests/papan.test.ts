import { describe, expect, it } from 'vitest';
import { Machine } from '../src/arduino/machine';
import { boardPins, describePin } from '../src/sim/board';
import { BOARD_IDS, BOARDS, type BoardId } from '../src/sim/boards';
import { exportProject, importProject } from '../src/sim/io';
import type { Part, PartType } from '../src/sim/types';

const p = (id: string, type: PartType, pins: string[], props = {}): Part => ({ id, type, pins, props });
const w = (id: string, a: string, b: string) => p(id, 'wire', [a, b]);
const run = (board: BoardId, parts: Part[], code: string, ms = 100) => {
  const m = new Machine(parts, code, board);
  m.step(ms);
  if (m.error) throw m.error;
  return m;
};
const sketch = (setup: string) => `void setup(){ Serial.begin(9600); ${setup} } void loop(){ delay(1000); }`;

describe.each(BOARD_IDS)('papan %s', (id) => {
  const board = BOARDS[id];

  it('kakinya unik, berada di dalam papan, dan tidak bertumpuk', () => {
    expect(new Set(board.pins.map((q) => q.name)).size).toBe(board.pins.length);
    const { x, z, w: width, d } = board.body;
    board.pins.forEach((a, i) => {
      expect(Math.abs(a.x - x)).toBeLessThanOrEqual(width / 2 - 0.5);
      expect(Math.abs(a.z - z)).toBeLessThanOrEqual(d / 2 - 0.5);
      for (const b of board.pins.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(1.14);
    });
  });

  it('punya kaki 5V, 3V3, GND, SDA, dan SCL untuk disambung', () => {
    const names = boardPins(id);
    for (const q of ['5V', '3V3', board.sda, board.scl]) expect(names).toContain(`ard:${q}`);
    expect(names.some((q) => q.startsWith('ard:GND'))).toBe(true);
  });

  it('LCD menyala lewat kaki I2C papan ini', () => {
    const lcd = [p('c', 'lcd', ['b:j1', 'b:j2', 'b:j3', 'b:j4']), w('g', 'ard:GND1', 'b:h1'), w('v', 'ard:5V', 'b:h2'),
      w('a', `ard:${board.sda}`, 'b:h3'), w('s', `ard:${board.scl}`, 'b:h4')];
    const m = run(id, lcd, '#include <LiquidCrystal_I2C.h>\nLiquidCrystal_I2C lcd(0x27,16,2);\nvoid setup(){ lcd.init(); lcd.backlight(); lcd.print("Halo"); }\nvoid loop(){ delay(100); }');
    expect([...m.screens().values()][0].lines[0].trim()).toBe('Halo');
  });

  it('LED_BUILTIN ada di papan ini, dan kaki yang tidak tersambung tetap terbaca benar', () => {
    const free = board.io.find((n) => n !== board.ledBuiltin && !board.inputOnly.includes(n) && !board.noPullup?.includes(n))!;
    const m = run(id, [], sketch(`pinMode(LED_BUILTIN, OUTPUT); digitalWrite(LED_BUILTIN, HIGH); pinMode(${free}, INPUT_PULLUP); Serial.println(digitalRead(${free}));`));
    expect(m.pins[board.ledBuiltin].value).toBe(1);
    expect(m.serial).toBe('1\n');
  });

  it('rangkaian tersimpan dan terbaca lagi', () => {
    const parts = [w('a', boardPins(id)[0], 'b:a1')];
    expect(importProject(exportProject({ lessonId: 'bebas', board: id, parts, code: '' })).board).toBe(id);
  });
});

describe('ciri tiap papan baru', () => {
  const pot = (pin: string, power: string): Part[] => [
    p('t', 'pot', ['b:j3', 'b:j4', 'b:j5'], { pos: 0 }), w('v', `ard:${power}`, 'b:h3'), w('g', 'ard:GND1', 'b:h5'), w('s', `ard:${pin}`, 'b:h4'),
  ];

  it('Mega: A15, pin 53, dan analogRead(0) sama dengan A0', () => {
    expect(run('mega', pot('A15', '5V'), sketch('pinMode(53, OUTPUT); Serial.println(analogRead(A15));')).serial).toBe('1023\n');
    expect(run('mega', pot('A0', '5V'), sketch('Serial.println(analogRead(0)); Serial.println(A0);')).serial).toBe('1023\n54\n');
  });
  it('NodeMCU: nama D1 dan D2 dipakai di kode, A0 10 bit', () => {
    const led = [p('r', 'resistor', ['b:a1', 'b:a5'], { ohms: 220 }), p('l', 'led', ['b:b5', 'b:b6'], { ledColor: 'merah' }), w('s', 'ard:D5', 'b:c1'), w('g', 'ard:GND1', 'b:c6')];
    const m = run('nodemcu', led, sketch('pinMode(D1, OUTPUT); digitalWrite(D1, HIGH);'));
    expect(m.solution().parts.get('l')!.i).toBeGreaterThan(0.003);
    expect(describePin('ard:D5', 'nodemcu')).toBe('NodeMCU D1');
    expect(run('nodemcu', pot('D17', '3V3'), sketch('Serial.println(analogRead(A0));')).serial).toBe('1023\n');
  });
  it('nama D1 tidak dikenal di Uno', () => {
    expect(() => run('uno', [], sketch('pinMode(D1, OUTPUT);'))).toThrow(/belum dideklarasikan/);
  });
  it('Pico: GP25 untuk LED, A0 di GP26', () => {
    expect(run('pico', pot('D26', '3V3'), sketch('Serial.println(analogRead(A0)); Serial.println(LED_BUILTIN);')).serial).toBe('1023\n25\n');
    expect(describePin('ard:D26', 'pico')).toBe('Pico GP26');
  });
  it('ESP32-C3: ADC 12 bit di GPIO0, GPIO8 untuk LED', () => {
    expect(run('esp32c3', pot('D0', '3V3'), sketch('Serial.println(analogRead(A0)); Serial.println(LED_BUILTIN);')).serial).toBe('4094\n8\n');
    expect(() => run('esp32c3', [], sketch('pinMode(11, OUTPUT);'))).toThrow(/tidak ada/);
  });
  it('WiFi ESP8266 ditolak dengan jelas', () => {
    expect(() => run('nodemcu', [], `#include <ESP8266WiFi.h>\n${sketch('')}`)).toThrow(/WiFi/);
  });
});
