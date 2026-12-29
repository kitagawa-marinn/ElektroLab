// layar terpisah per alamat, bus Wire (MPU6050), dan pin yang mengambang.
import { describe, expect, it } from 'vitest';
import { Machine } from '../src/arduino/machine';
import { exportProject, importProject } from '../src/sim/io';
import { MODULE_PINS, type Part, type PartProps, type PartType } from '../src/sim/types';
import type { BoardId } from '../src/sim/boards';

const p = (id: string, type: PartType, pins: string[], props: PartProps = {}): Part => ({ id, type, pins, props });
const w = (id: string, a: string, b: string) => p(id, 'wire', [a, b]);
/** modul I2C di kolom `col`, sudah tersambung ke 5V, GND, A4, dan A5 */
const i2c = (id: string, type: PartType, col: number, props: PartProps = {}): Part[] => {
  const names = MODULE_PINS[type]!;
  const to: Record<string, string> = { VCC: 'r:tp', GND: 'r:tn', SDA: 'r:bp', SCL: 'r:bn' };
  return [p(id, type, names.map((_, k) => `b:j${col + k}`), props), ...names.map((name, k) => w(`${id}-${name}`, `${to[name]}:${col + k}`, `b:h${col + k}`))];
};
const bus = [w('5v', 'ard:5V', 'r:tp:30'), w('gnd', 'ard:GND1', 'r:tn:30'), w('sda', 'ard:A4', 'r:bp:30'), w('scl', 'ard:A5', 'r:bn:30')];
const run = (parts: Part[], code: string, ms = 200, board: BoardId = 'uno') => {
  const m = new Machine(parts, code, board);
  m.step(ms);
  if (m.error) throw m.error;
  return m;
};
const lines = (m: Machine, id: string) => m.screens().get(id)!.lines.map((l) => l.trim());

const twoLcds = `#include <LiquidCrystal_I2C.h>
LiquidCrystal_I2C kiri(0x27, 16, 2);
LiquidCrystal_I2C kanan(0x26, 16, 2);
void setup(){ kiri.init(); kanan.init(); kiri.backlight(); kanan.backlight(); kiri.print("Kiri"); kanan.print("Kanan"); }
void loop(){}`;

describe('layar terpisah', () => {
  it('dua LCD dengan alamat berbeda menampilkan isi berbeda', () => {
    const m = run([...bus, ...i2c('a', 'lcd', 1), ...i2c('b', 'lcd', 8, { address: 0x26 })], twoLcds);
    expect(lines(m, 'a')[0]).toBe('Kiri');
    expect(lines(m, 'b')[0]).toBe('Kanan');
    expect(m.hints()).toEqual([]);
  });
  it('alamat yang tidak cocok diberi petunjuk', () => {
    const m = run([...bus, ...i2c('a', 'lcd', 1), ...i2c('b', 'lcd', 8, { address: 0x3f })], twoLcds);
    expect(lines(m, 'b')[0]).toBe('');
    expect(m.hints().join(' ')).toContain('0x26');
  });
  it('satu LCD dan satu objek tetap jalan dengan alamat apa pun', () => {
    const m = run([...bus, ...i2c('a', 'lcd', 1)], `#include <LiquidCrystal_I2C.h>
LiquidCrystal_I2C lcd(0x3F, 16, 2);
void setup(){ lcd.init(); lcd.backlight(); lcd.print("Halo"); } void loop(){}`);
    expect(lines(m, 'a')[0]).toBe('Halo');
  });
  it('dua OLED dipisahkan oleh alamat di begin()', () => {
    const m = run([...bus, ...i2c('a', 'oled', 1), ...i2c('b', 'oled', 8, { address: 0x3d })], `#include <Adafruit_SSD1306.h>
Adafruit_SSD1306 satu(128, 64, &Wire, -1);
Adafruit_SSD1306 dua(128, 64, &Wire, -1);
void setup(){
  satu.begin(SSD1306_SWITCHCAPVCC, 0x3C); dua.begin(SSD1306_SWITCHCAPVCC, 0x3D);
  satu.clearDisplay(); satu.display(); dua.clearDisplay(); dua.fillRect(0, 0, 10, 10, SSD1306_WHITE); dua.display();
}
void loop(){}`);
    const lit = (id: string) => m.screens().get(id)!.pixels!.reduce((a, b) => a + b, 0);
    expect(lit('a')).toBe(0);
    expect(lit('b')).toBe(100);
  });
  it('alamat ikut tersimpan saat diekspor', () => {
    const parts = [...i2c('b', 'lcd', 8, { address: 0x26 })];
    const back = importProject(exportProject({ lessonId: 'bebas', parts, code: '' }));
    expect(back.parts[0].props.address).toBe(0x26);
  });
});

const mpuRead = (wake: string) => `#include <Wire.h>
void setup(){
  Serial.begin(9600); Wire.begin();
  ${wake}
}
void loop(){
  Wire.beginTransmission(0x68); Wire.write(0x3B); Wire.endTransmission(false);
  Wire.requestFrom(0x68, 14, true);
  int16_t ax = Wire.read() << 8 | Wire.read();
  int16_t ay = Wire.read() << 8 | Wire.read();
  int16_t az = Wire.read() << 8 | Wire.read();
  int16_t suhu = Wire.read() << 8 | Wire.read();
  Serial.print(ax); Serial.print(" "); Serial.print(ay); Serial.print(" "); Serial.print(az); Serial.print(" "); Serial.println(suhu / 340.0 + 36.53, 0);
  delay(1000);
}`;
const wakeUp = 'Wire.beginTransmission(0x68); Wire.write(0x6B); Wire.write(0); Wire.endTransmission(true);';

describe('bus Wire', () => {
  const mpu = (props: PartProps) => [...bus, ...i2c('m', 'mpu6050', 1, props)];

  it('MPU6050 dibaca langsung dari register, termasuk nilai negatif', () => {
    const m = run(mpu({ angleY: 30, temperature: 30 }), mpuRead(wakeUp));
    const [ax, ay, az, t] = m.serial.trim().split(' ').map(Number);
    expect(ax).toBeCloseTo(-8192, -1);
    expect(ay).toBeCloseTo(0, -1);
    expect(az).toBeCloseTo(14189, -1);
    expect(t).toBe(30);
  });
  it('di ESP32 int16_t tetap 16 bit', () => {
    const parts = [
      p('m', 'mpu6050', ['b:j1', 'b:j2', 'b:j3', 'b:j4'], { angleY: 30 }),
      w('v', 'ard:3V3', 'b:h1'), w('g', 'ard:GND1', 'b:h2'), w('c', 'ard:D22', 'b:h3'), w('d', 'ard:D21', 'b:h4'),
    ];
    expect(Number(run(parts, mpuRead(wakeUp), 200, 'esp32').serial.split(' ')[0])).toBeCloseTo(-8192, -1);
  });
  it('tanpa dibangunkan datanya nol dan diberi petunjuk', () => {
    const m = run(mpu({ angleY: 30 }), mpuRead(''));
    expect(m.serial.trim().startsWith('0 0 0')).toBe(true);
    expect(m.hints().join(' ')).toContain('0x6B');
  });
  it('program pemindai I2C menemukan alamat semua modul', () => {
    const scan = `#include <Wire.h>
void setup(){ Serial.begin(9600); Wire.begin();
  for (byte a = 1; a < 127; a++) { Wire.beginTransmission(a); if (Wire.endTransmission() == 0) { Serial.print(a, HEX); Serial.print(" "); } } }
void loop(){}`;
    const m = run([...bus, ...i2c('l', 'lcd', 1), ...i2c('o', 'oled', 8), ...i2c('m', 'mpu6050', 16)], scan, 1000);
    expect(m.serial.trim()).toBe('27 3C 68');
  });
});

const read = (setup: string, expr = 'digitalRead(2)') => `void setup(){ Serial.begin(9600); ${setup} }
void loop(){ Serial.print(${expr}); delay(50); }`;
const button = (pressed: boolean): Part[] => [
  p('k', 'button', ['b:e5', 'b:f5'], { pressed }),
  w('v', 'ard:5V', 'b:d5'), w('s', 'ard:D2', 'b:g5'),
];

describe('pin yang mengambang', () => {
  it('tombol tanpa pull-down terbaca acak saat dilepas, dan selalu HIGH saat ditekan', () => {
    const open = run(button(false), read('pinMode(2, INPUT);'), 2000);
    expect(open.serial).toContain('0');
    expect(open.serial).toContain('1');
    expect(open.hints().join(' ')).toContain('mengambang');
    const closed = run(button(true), read('pinMode(2, INPUT);'), 500);
    expect(closed.serial).not.toContain('0');
    expect(closed.hints()).toEqual([]);
  });
  it('hasilnya sama setiap kali dijalankan', () => {
    const once = () => run(button(false), read('pinMode(2, INPUT);'), 1000).serial;
    expect(once()).toBe(once());
  });
  it('resistor pull-down atau INPUT_PULLUP membuatnya pasti', () => {
    const down = [...button(false), p('r', 'resistor', ['b:h5', 'b:h9'], { ohms: 10_000 }), w('g', 'ard:GND1', 'b:j9')];
    expect(run(down, read('pinMode(2, INPUT);'), 500).serial).not.toContain('1');
    expect(run(button(false), read('pinMode(2, INPUT_PULLUP);'), 500).serial).not.toContain('0');
  });
  it('pin analog kosong memberi angka yang berubah-ubah tanpa petunjuk', () => {
    const m = run([], read('', 'analogRead(A0) > 0'), 300);
    expect(m.serial).not.toContain('0');
    expect(m.hints()).toEqual([]);
  });
});
