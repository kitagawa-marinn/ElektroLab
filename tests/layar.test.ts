import { describe, expect, it } from 'vitest';
import { Machine } from '../src/arduino/machine';
import { LESSONS } from '../src/lessons/lessons';
import type { Part } from '../src/sim/types';

const lesson = (id: string) => LESSONS.find((l) => l.id === id)!;
const LCD_PARTS = lesson('lcd-jalan').solution.parts;
const OLED_PARTS = lesson('oled-animasi').solution.parts;

function run(parts: Part[], code: string, ms = 200) {
  const m = new Machine(parts, code);
  m.step(ms);
  if (m.error) throw new Error(`baris ${m.error.line}: ${m.error.message}`);
  return m;
}
const view = (m: Machine) => [...m.screens().values()][0];
const rows = (m: Machine) => view(m).lines;
const at = (m: Machine, x: number, y: number) => view(m).pixels![y * 128 + x];
const lit = (m: Machine) => view(m).pixels!.reduce((n, p) => n + p, 0);

const lcd = (setup: string, loop = 'delay(1000);', globals = '') =>
  run(LCD_PARTS, `#include <LiquidCrystal_I2C.h>\nLiquidCrystal_I2C lcd(0x27, 16, 2);\n${globals}\nvoid setup(){ lcd.init(); lcd.backlight(); ${setup} }\nvoid loop(){ ${loop} }`);
const oledCode = (setup: string, loop = 'delay(1000);', globals = '') =>
  `#include <Wire.h>\n#include <Adafruit_GFX.h>\n#include <Adafruit_SSD1306.h>\n#define SCREEN_WIDTH 128\nAdafruit_SSD1306 display(SCREEN_WIDTH, 64, &Wire, -1);\n${globals}\nvoid setup(){ Wire.begin(); if (!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) { for(;;); } display.clearDisplay(); ${setup} }\nvoid loop(){ ${loop} }`;
const oled = (setup: string, loop?: string, globals?: string, ms?: number) => run(OLED_PARTS, oledCode(setup, loop, globals), ms);

describe('LCD', () => {
  it('menggeser layar dengan scrollDisplayLeft dan Right', () => {
    expect(rows(lcd('lcd.print("ABCDEFGH"); lcd.scrollDisplayLeft(); lcd.scrollDisplayLeft();'))[0]).toBe('CDEFGH          ');
    expect(rows(lcd('lcd.print("AB"); lcd.scrollDisplayRight();'))[0]).toBe(' AB             ');
  });
  it('teks panjang tersimpan di luar layar dan muncul saat digeser', () => {
    const m = lcd('lcd.print("0123456789abcdefghij");', 'lcd.scrollDisplayLeft(); delay(100);');
    expect(rows(m)[0]).not.toContain('0');
    expect(rows(m)[0]).toContain('gh');
  });
  it('createChar, write, dan write(255)', () => {
    const m = lcd('lcd.createChar(1, x); lcd.write(byte(1)); lcd.write(255); lcd.write("ok");', 'delay(9);', 'byte x[8] = {B11111, 0, 0, 0, 0, 0, 0, B10001};');
    expect([...rows(m)[0]].slice(0, 4).map((c) => c.charCodeAt(0))).toEqual([1, 255, 111, 107]);
    expect(view(m).glyphs![1]).toEqual([31, 0, 0, 0, 0, 0, 0, 17]);
  });
  it('autoscroll menggeser saat menulis', () => {
    expect(rows(lcd('lcd.setCursor(16, 0); lcd.autoscroll(); lcd.print("XY");'))[0]).toBe('              XY');
  });
  it('noDisplay mengosongkan layar', () => {
    expect(rows(lcd('lcd.print("A"); lcd.noDisplay();'))[0].trim()).toBe('');
  });
  it('char array, strlen, sprintf, dan perintah String', () => {
    const m = lcd(
      'char teks[] = "Halo"; char buf[17]; sprintf(buf, "%02d:%02d %s", 3, 7, teks); lcd.print(buf); lcd.setCursor(0,1);'
      + ' String s = "  dunia "; s.trim(); s.toUpperCase(); lcd.print(s.substring(1, 4)); lcd.print(strlen(teks)); lcd.print(s.indexOf("N"));'
      + ' const char* k = "ab"; lcd.print(k); lcd.print(nama[1].length()); lcd.print(String(3.14159, 1));',
      'delay(9);', 'const char* nama[] = {"a", "bcd"};');
    expect(rows(m)).toEqual(['03:07 Halo      ', 'UNI42ab33.1     ']);
  });
  it('penunjuk saat kabel belum benar', () => {
    const m = run(LCD_PARTS.filter((p) => p.id !== 's2'), lesson('lcd-jalan').solution.code);
    expect(m.hints()[0]).toContain('SDA ke A4');
  });
});

describe('OLED', () => {
  it('gambar baru tampil setelah display()', () => {
    const m = oled('display.fillRect(0, 0, 4, 4, WHITE);', 'delay(500);', '', 1500);
    expect(lit(m)).toBe(0);
    expect(m.hints()[0]).toContain('display.display()');
    expect(lit(oled('display.fillRect(0, 0, 4, 4, WHITE); display.display();'))).toBe(16);
  });
  it('teks butuh setTextColor, seperti alat asli', () => {
    const m = oled('display.println("Hai"); display.display();', 'delay(500);', '', 1500);
    expect(lit(m)).toBe(0);
    expect(m.hints()[0]).toContain('setTextColor');
  });
  it('menulis huruf sesuai posisi dan ukuran', () => {
    const m = oled('display.setTextColor(SSD1306_WHITE); display.setTextSize(2); display.setCursor(10, 8); display.print("I"); display.display();');
    // huruf I: batang tegak di kolom ketiga, tiap titik 2x2 piksel
    expect([at(m, 14, 8), at(m, 15, 21), at(m, 10, 8)]).toEqual([1, 1, 0]);
  });
  it('garis, lingkaran, segitiga, bitmap, dan invert', () => {
    const m = oled('display.drawLine(0,0,127,0,1); display.drawCircle(40,30,5,1); display.fillTriangle(60,40,70,40,65,50,1);'
      + ' display.drawBitmap(0, 56, gambar, 16, 2, 1); display.display();', 'delay(9);',
    'const unsigned char gambar [] PROGMEM = { 0xff, 0x00, 0x80, 0x01 };');
    expect([at(m, 127, 0), at(m, 45, 30), at(m, 40, 30), at(m, 65, 45), at(m, 7, 56), at(m, 8, 56), at(m, 15, 57)]).toEqual([1, 1, 0, 1, 1, 0, 1]);
    const inv = oled('display.invertDisplay(true); display.display();');
    expect(lit(inv)).toBe(128 * 64);
  });
  it('animasi frame dengan array dua dimensi', () => {
    const code = 'display.clearDisplay(); display.drawBitmap(0, 0, frame[i], 8, 1, 1); display.display(); i = (i + 1) % (sizeof(frame) / sizeof(frame[0])); delay(100);';
    const globals = 'const byte PROGMEM frame[][1] = { {0x80}, {0x01} }; int i = 0;';
    const m = oled('', code, globals, 50);
    expect([at(m, 0, 0), at(m, 7, 0)]).toEqual([1, 0]);
    m.step(100);
    expect([at(m, 0, 0), at(m, 7, 0)]).toEqual([0, 1]);
  });
  it('gulir bawaan chip menggeser gambar seiring waktu', () => {
    const m = oled('display.drawPixel(0, 0, 1); display.display(); display.startscrollright(0, 7);', 'delay(1000);', '', 10);
    expect(at(m, 0, 0)).toBe(1);
    m.step(300);
    expect(at(m, 0, 0)).toBe(0);
    expect(lit(m)).toBe(1);
  });
  it('getTextBounds untuk menengahkan teks', () => {
    const m = oled('int16_t x1, y1; uint16_t w, h; display.setTextSize(2); display.getTextBounds("Halo", 0, 0, &x1, &y1, &w, &h); Serial.print(w); Serial.print(","); Serial.print(h);');
    expect(m.serial).toBe('48,16');
  });
  it('menolak ukuran selain 128x64', () => {
    expect(() => run(OLED_PARTS, '#include <Adafruit_SSD1306.h>\nAdafruit_SSD1306 d(128, 32);\nvoid setup(){} void loop(){}')).toThrow('128x64');
  });
});

describe('misi layar', () => {
  for (const id of ['lcd-suhu', 'lcd-jalan', 'oled-animasi']) {
    it(`${id}: contoh jawaban lulus`, () => {
      const l = lesson(id);
      expect(l.check!(l.solution.parts, l.solution.code)).toMatchObject({ ok: true });
    });
  }
  it('teks diam dan gambar diam tidak lulus', () => {
    const still = lesson('lcd-jalan').solution.code.replace('posisi++;', '');
    expect(lesson('lcd-jalan').check!(LCD_PARTS, still).ok).toBe(false);
    expect(lesson('oled-animasi').check!(OLED_PARTS, oledCode('display.fillCircle(9,9,5,1); display.display();')).ok).toBe(false);
  });
});
