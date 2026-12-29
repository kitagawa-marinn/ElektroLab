import { describe, expect, it } from 'vitest';
import { Machine } from '../src/arduino/machine';
import type { BoardId } from '../src/sim/boards';
import { exportProject, importProject } from '../src/sim/io';
import type { Part, PartProps, PartType } from '../src/sim/types';

const p = (id: string, type: PartType, pins: string[], props: PartProps = {}): Part => ({ id, type, pins, props });
const w = (id: string, a: string, b: string) => p(id, 'wire', [a, b]);

/** sensor di kolom 1–3; `order` = arti tiap kakinya: V (daya), G (GND), S (sinyal ke pin) */
const sensor = (type: PartType, order: string, pin: string, props: PartProps = {}, power = '5V'): Part[] => [
  p('s', type, ['b:j1', 'b:j2', 'b:j3'], props),
  ...[...order].map((role, i) => w(role, `ard:${role === 'V' ? power : role === 'G' ? 'GND1' : pin}`, `b:h${i + 1}`)),
];
const print = (parts: Part[], expr: string, board: BoardId = 'uno', head = '', begin = '') => {
  const m = new Machine(parts, `${head}\nvoid setup(){ Serial.begin(9600); ${begin} Serial.println(${expr}); } void loop(){ delay(1000); }`, board);
  m.step(400);
  if (m.error) throw m.error;
  return m.serial.trim();
};

describe('sensor baru', () => {
  it('LM35 memberi 10 mV per derajat', () => {
    expect(Number(print(sensor('lm35', 'VSG', 'A0', { temperature: 50 }), 'analogRead(A0)'))).toBeCloseTo(102, -0.5);
    expect(Number(print(sensor('lm35', 'VSG', 'A0', { temperature: 30 }), 'analogRead(A0) * 500.0 / 1023.0'))).toBeCloseTo(30, 0);
  });
  it('LM35 tidak bekerja di 3V3 karena butuh minimal 4 V', () => {
    expect(print(sensor('lm35', 'VSG', 'A0', { temperature: 50 }, '3V3'), 'analogRead(A0)')).toBe('0');
  });
  it('DHT22 terbaca dengan angka di belakang koma', () => {
    const parts = sensor('dht22', 'VSG', 'D2', { temperature: 24.5, humidity: 71.5 });
    const code = ['#include <DHT.h>\nDHT dht(2, DHT22);', 'dht.begin();'] as const;
    expect(print(parts, 'dht.readTemperature()', 'uno', ...code)).toBe('24.50');
    expect(print(parts, 'dht.readHumidity()', 'uno', ...code)).toBe('71.50');
  });
  it.each([['ir', 'VGS'], ['flame', 'VGS'], ['magnet', 'VGS']] as const)('%s: keluaran LOW saat mendeteksi', (type, order) => {
    expect(print(sensor(type, order, 'D2', { detected: false }), 'digitalRead(2)')).toBe('1');
    expect(print(sensor(type, order, 'D2', { detected: true }), 'digitalRead(2)')).toBe('0');
  });
  it('sensor suara dan level air: nilainya naik bersama kejadiannya', () => {
    const read = (parts: Part[]) => Number(print(parts, 'analogRead(A0)'));
    expect(read(sensor('sound', 'VGS', 'A0', { sound: 0.9 }))).toBeGreaterThan(read(sensor('sound', 'VGS', 'A0', { sound: 0.1 })) + 500);
    expect(read(sensor('water', 'SVG', 'A0', { level: 0 }))).toBe(0);
    expect(read(sensor('water', 'SVG', 'A0', { level: 1 }))).toBeGreaterThan(600);
  });
  it('sifat sensor tersimpan saat diekspor lalu diimpor', () => {
    const parts = [p('a', 'ir', ['b:a1', 'b:a2', 'b:a3'], { detected: true }), p('b', 'sound', ['b:a5', 'b:a6', 'b:a7'], { sound: 0.4 }),
      p('c', 'water', ['b:a9', 'b:a10', 'b:a11'], { level: 0.6 }), p('d', 'lm35', ['b:a13', 'b:a14', 'b:a15'], { temperature: 90 })];
    const back = importProject(exportProject({ lessonId: 'bebas', board: 'uno', parts, code: '' })).parts;
    expect(back.map((q) => q.props)).toEqual(parts.map((q) => q.props));
  });
});
