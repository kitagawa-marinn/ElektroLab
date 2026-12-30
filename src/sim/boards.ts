// Spesifikasi papan mikrokontroler: kaki, tegangan logika, dan posisinya di meja 3D.
export type BoardId = 'uno' | 'nano' | 'mega' | 'leonardo' | 'attiny85' | 'esp32' | 'esp32c3' | 'nodemcu' | 'd1mini' | 'pico' | 'bluepill';

/** `labelSide` dipakai kaki yang berderet tegak; kaki lain ditulis di sisi dalam papan */
export interface ArdPin { name: string; label: string; x: number; z: number; usable: boolean; labelSide?: 'left' | 'right' }

export interface BoardSpec {
  id: BoardId;
  name: string;
  short: string;
  /** sebutan di depan nama kaki, contoh "Arduino D13" */
  host: string;
  /** tegangan pin saat HIGH */
  logic: number;
  adcMax: number;
  /** panjang daftar keadaan pin (indeks = nomor pin Arduino) */
  pinCount: number;
  /** nomor pin yang tersedia */
  io: number[];
  pwm: number[];
  analog: number[];
  inputOnly: number[];
  /** pin tanpa resistor pull-up di dalam chip */
  noPullup?: number[];
  /** [pin A0, banyak kanal] bila analogRead(0) berarti analogRead(A0) */
  analogAlias?: [number, number];
  /** kanal analogRead -> nomor pin, bila tidak berurutan (ATtiny85) */
  analogChannels?: number[];
  /** tidak punya Serial Monitor */
  noSerial?: boolean;
  /** pin yang bisa dipakai attachInterrupt, urut nomor interrupt-nya; kosong = semua pin */
  interrupts?: number[];
  /** nama kaki untuk I2C */
  sda: string;
  scl: string;
  ledBuiltin: number;
  /** LED di papan menyala saat pinnya LOW */
  ledActiveLow?: boolean;
  /** nilai konstanta sketch yang berbeda antar papan */
  constants: Record<string, number>;
  /** int 32 bit */
  wideInt: boolean;
  /** nama kaki untuk nomor pin, contoh 14 -> "A0" */
  pinName(n: number): string;
  /** nama yang ditampilkan ke pengguna */
  pinLabel(name: string): string;
  body: { x: number; z: number; w: number; d: number };
  pins: ArdPin[];
}

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const avrName = (n: number) => (n < 14 ? `D${n}` : `A${n - 14}`);
const gpioName = (n: number) => `D${n}`;
/** "GND2" -> "GND", "3V3_2" -> "3V3": kaki kembar punya nama unik tetapi ditampilkan sama */
const plain = (n: string) => n.replace(/^(GND|RST)\d$/, '$1').replace(/^3V3_\d$/, '3V3');

const UNO_BODY = { x: -2, z: -22, w: 27, d: 21 };

function unoPins(): ArdPin[] {
  const pins: ArdPin[] = [];
  const topZ = UNO_BODY.z - 9.4, botZ = UNO_BODY.z + 9.4, right = UNO_BODY.x + UNO_BODY.w / 2;
  const top = (name: string, label: string, offset: number, usable = true) =>
    pins.push({ name, label, x: right - offset, z: topZ, usable });
  for (let d = 0; d <= 7; d++) top(`D${d}`, String(d), 1.5 + d * 1.2);
  for (let d = 8; d <= 13; d++) top(`D${d}`, String(d), 11.8 + (d - 8) * 1.2);
  top('GND3', 'GND', 19);
  top('AREF', 'AREF', 20.2, false);
  for (let a = 0; a <= 5; a++)
    pins.push({ name: `A${a}`, label: `A${a}`, x: right - 8.5 + a * 1.3, z: botZ, usable: true });
  const power: [string, string, boolean][] = [
    ['VIN', 'VIN', false], ['GND2', 'GND', true], ['GND1', 'GND', true], ['5V', '5V', true], ['3V3', '3V3', true], ['RST', 'RST', false],
  ];
  power.forEach(([name, label, usable], i) =>
    pins.push({ name, label, x: right - 10.8 - i * 1.3, z: botZ, usable }));
  return pins;
}

const MEGA_BODY = { x: -2, z: -22, w: 38, d: 21 };

/** seperti Uno yang dipanjangkan, plus dua deret tegak pin 22–53 di ujung kanan */
function megaPins(): ArdPin[] {
  const pins: ArdPin[] = [];
  const topZ = MEGA_BODY.z - 9.4, botZ = MEGA_BODY.z + 9.4, right = MEGA_BODY.x + MEGA_BODY.w / 2;
  const add = (name: string, label: string, offset: number, z: number, usable = true) =>
    pins.push({ name, label, x: right - offset, z, usable });
  for (let k = 0; k < 8; k++) add(`D${21 - k}`, String(21 - k), 5.6 + k * 1.2, topZ);
  for (let d = 0; d <= 7; d++) add(`D${d}`, String(d), 15.6 + d * 1.2, topZ);
  for (let d = 8; d <= 13; d++) add(`D${d}`, String(d), 25.3 + (d - 8) * 1.2, topZ);
  add('GND3', 'GND', 32.5, topZ);
  add('AREF', 'AREF', 33.7, topZ, false);
  for (let k = 0; k < 8; k++) add(`A${15 - k}`, `A${15 - k}`, 5.6 + k * 1.2, botZ);
  for (let k = 0; k < 8; k++) add(`A${7 - k}`, `A${7 - k}`, 15.4 + k * 1.2, botZ);
  add('VIN', 'VIN', 25.6, botZ, false);
  add('GND2', 'GND', 26.9, botZ);
  add('GND1', 'GND', 28.2, botZ);
  add('5V', '5V', 29.5, botZ);
  add('3V3', '3V3', 30.8, botZ);
  add('RST', 'RST', 32.1, botZ, false);
  for (let d = 22; d <= 53; d++) {
    const odd = (d - 22) % 2 === 1;
    pins.push({ name: `D${d}`, label: String(d), x: right - (odd ? 1.6 : 2.9), z: MEGA_BODY.z - 9 + Math.floor((d - 22) / 2) * 1.2, usable: true, labelSide: odd ? 'right' : 'left' });
  }
  return pins;
}

/** papan kecil: dua deret kaki; `top` menjauhi breadboard. Nama diawali "-" = tidak bisa dipakai */
const SMALL_BODY = { x: -2, z: -19, w: 23, d: 11.5 };
const PICO_BODY = { x: -2, z: -19, w: 26, d: 11.5 };
const C3_BODY = { x: -2, z: -19, w: 15, d: 11.5 };
function rowPins(top: string[], bottom: string[], body = SMALL_BODY, pitch = 1.35): ArdPin[] {
  const row = (names: string[], z: number) => names.map((entry, i): ArdPin => {
    const usable = !entry.startsWith('-');
    const [name, label] = entry.replace(/^-/, '').split(':');
    return { name, label: label ?? name, x: body.x - (pitch * (names.length - 1)) / 2 + i * pitch, z, usable };
  });
  return [...row(top, body.z - 4.6), ...row(bottom, body.z + 4.6)];
}

const NANO_PINS = rowPins(
  ['D12:12', 'D11:11', 'D10:10', 'D9:9', 'D8:8', 'D7:7', 'D6:6', 'D5:5', 'D4:4', 'D3:3', 'D2:2', 'GND1:GND', '-RST', 'D0:0', 'D1:1'],
  ['D13:13', '3V3', '-AREF', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', '5V', '-RST2:RST', 'GND2:GND', '-VIN'],
);

const ESP_PINS = rowPins(
  ['D23:23', 'D22:22', '-D1:TX', '-D3:RX', 'D21:21', 'D19:19', 'D18:18', 'D5:5', 'D17:17', 'D16:16', 'D4:4', 'D2:2', 'D15:15', 'GND1:GND', '3V3'],
  ['-EN', 'D36:36', 'D39:39', 'D34:34', 'D35:35', 'D32:32', 'D33:33', 'D25:25', 'D26:26', 'D27:27', 'D14:14', 'D12:12', 'D13:13', 'GND2:GND', '5V:VIN'],
);

// nama di dalam memakai nomor GPIO; tulisan di papan NodeMCU memakai D0–D8
const NODE_PINS = rowPins(
  ['D16:D0', 'D5:D1', 'D4:D2', 'D0:D3', 'D2:D4', '3V3', 'GND1:GND', 'D14:D5', 'D12:D6', 'D13:D7', 'D15:D8', '-D3:RX', '-D1:TX', 'GND2:GND', '3V3_2:3V3'],
  ['D17:A0', '-RSV1:RSV', '-RSV2:RSV', '-SD3', '-SD2', '-SD1', '-CMD', '-SD0', '-CLK', 'GND3:GND', '3V3_3:3V3', '-EN', '-RST', 'GND4:GND', '5V:VIN'],
);
const NODE_LABEL: Record<number, string> = { 16: 'D0', 5: 'D1', 4: 'D2', 0: 'D3', 2: 'D4', 14: 'D5', 12: 'D6', 13: 'D7', 15: 'D8', 17: 'A0' };

const C3_PINS = rowPins(
  ['D5:5', 'D6:6', 'D7:7', 'D8:8', 'D9:9', 'D10:10', 'D20:20', 'D21:21'],
  ['5V', 'GND1:GND', '3V3', 'D4:4', 'D3:3', 'D2:2', 'D1:1', 'D0:0'],
  C3_BODY,
);

const PICO_PINS = rowPins(
  ['D0:0', 'D1:1', 'GND1:GND', 'D2:2', 'D3:3', 'D4:4', 'D5:5', 'GND2:GND', 'D6:6', 'D7:7', 'D8:8', 'D9:9', 'GND3:GND', 'D10:10', 'D11:11', 'D12:12', 'D13:13', 'GND4:GND', 'D14:14', 'D15:15'],
  ['5V', '-VSYS:VS', 'GND5:GND', '-3V3EN:EN', '3V3', '-VREF:VR', 'D28:28', 'GND6:GND', 'D27:27', 'D26:26', '-RUN:RN', 'D22:22', 'GND7:GND', 'D21:21', 'D20:20', 'D19:19', 'D18:18', 'GND8:GND', 'D17:17', 'D16:16'],
  PICO_BODY, 1.2,
);

// Wemos D1 Mini: chip sama dengan NodeMCU, papannya lebih kecil
const D1MINI_PINS = rowPins(
  ['-D1:TX', '-D3:RX', 'D5:D1', 'D4:D2', 'D0:D3', 'D2:D4', 'GND1:GND', '5V'],
  ['-RST', 'D17:A0', 'D16:D0', 'D14:D5', 'D12:D6', 'D13:D7', 'D15:D8', '3V3'],
  C3_BODY,
);

const TINY_BODY = { x: -2, z: -19, w: 11, d: 11.5 };
const TINY_PINS = rowPins(
  ['D0:P0', 'D1:P1', 'D2:P2', 'D3:P3', 'D4:P4', 'D5:P5'],
  ['-VIN', 'GND1:GND', '5V'],
  TINY_BODY,
);

// STM32: nomor 0–15 = PA0–PA15, 16–31 = PB0–PB15, 32–47 = PC0–PC15
const stmName = (n: number) => `P${'ABC'[n >> 4]}${n % 16}`;
const stm = (names: string) => names.split(' ').map((q) => `P${q}:${q}`);
const BLUEPILL_PINS = rowPins(
  [...stm('B12 B13 B14 B15 A8 A9 A10 A11 A12 A15 B3 B4 B5 B6 B7 B8 B9'), '5V', 'GND1:GND', '3V3'],
  ['GND2:GND', 'GND3:GND', '3V3_2:3V3', '-RST:R', ...stm('B11 B10 B1 B0 A7 A6 A5 A4 A3 A2 A1 A0 C15 C14 C13'), '-VBAT:VB'],
  PICO_BODY, 1.2,
);
const STM_IO = [...range(0, 12), 15, 16, 17, ...range(19, 31), 45, 46, 47];
const STM_CONSTANTS = {
  ...Object.fromEntries(range(0, 47).map((n) => [stmName(n), n])),
  ...Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7, 16, 17].map((pin, a) => [`A${a}`, pin])),
  LED_BUILTIN: 45,
};

const ESP_IO = [2, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35, 36, 39];
const ESP_INPUT_ONLY = [34, 35, 36, 39];
const NODE_IO = [0, 2, 4, 5, 12, 13, 14, 15, 16, 17];
const C3_IO = [...range(0, 10), 20, 21];
const PICO_IO = [...range(0, 22), 25, 26, 27, 28];

export const BOARDS: Record<BoardId, BoardSpec> = {
  uno: {
    id: 'uno', name: 'Arduino Uno', short: 'Uno', host: 'Arduino', logic: 5, adcMax: 1023, pinCount: 20,
    io: range(0, 19), pwm: [3, 5, 6, 9, 10, 11], analog: range(14, 19), inputOnly: [], interrupts: [2, 3], analogAlias: [14, 8], sda: 'A4', scl: 'A5', ledBuiltin: 13,
    constants: {}, wideInt: false, pinName: avrName, pinLabel: plain, body: UNO_BODY, pins: unoPins(),
  },
  nano: {
    id: 'nano', name: 'Arduino Nano', short: 'Nano', host: 'Arduino', logic: 5, adcMax: 1023, pinCount: 22,
    io: range(0, 21), pwm: [3, 5, 6, 9, 10, 11], analog: range(14, 21), inputOnly: [20, 21], interrupts: [2, 3], analogAlias: [14, 8], sda: 'A4', scl: 'A5', ledBuiltin: 13,
    constants: {}, wideInt: false, pinName: avrName, pinLabel: plain, body: SMALL_BODY, pins: NANO_PINS,
  },
  mega: {
    id: 'mega', name: 'Arduino Mega 2560', short: 'Mega', host: 'Arduino', logic: 5, adcMax: 1023, pinCount: 70,
    io: range(0, 69), pwm: [...range(2, 13), 44, 45, 46], analog: range(54, 69), inputOnly: [], interrupts: [2, 3, 21, 20, 19, 18], analogAlias: [54, 16], sda: 'D20', scl: 'D21', ledBuiltin: 13,
    constants: Object.fromEntries(range(0, 15).map((a) => [`A${a}`, 54 + a])), wideInt: false,
    pinName: (n) => (n < 54 ? `D${n}` : `A${n - 54}`), pinLabel: plain, body: MEGA_BODY, pins: megaPins(),
  },
  leonardo: {
    id: 'leonardo', name: 'Arduino Leonardo', short: 'Leonardo', host: 'Arduino', logic: 5, adcMax: 1023, pinCount: 26,
    io: [...range(0, 13), ...range(18, 23)], pwm: [3, 5, 6, 9, 10, 11, 13], analog: range(18, 23), inputOnly: [], interrupts: [3, 2, 0, 1, 7], analogAlias: [18, 6], sda: 'D2', scl: 'D3', ledBuiltin: 13,
    constants: { A0: 18, A1: 19, A2: 20, A3: 21, A4: 22, A5: 23, A6: 24, A7: 25 }, wideInt: false,
    pinName: (n) => (n < 18 ? `D${n}` : `A${n - 18}`), pinLabel: plain, body: UNO_BODY, pins: unoPins(),
  },
  attiny85: {
    id: 'attiny85', name: 'ATtiny85 Digispark', short: 'ATtiny85', host: 'Digispark', logic: 5, adcMax: 1023, pinCount: 6,
    io: range(0, 5), pwm: [0, 1, 4], analog: [2, 3, 4, 5], inputOnly: [], interrupts: [2], analogChannels: [5, 2, 4, 3], sda: 'D0', scl: 'D2', ledBuiltin: 1, noSerial: true,
    constants: { LED_BUILTIN: 1, A0: 0, A1: 1, A2: 2, A3: 3, ...Object.fromEntries(range(0, 5).map((n) => [`PB${n}`, n])) },
    wideInt: false, pinName: gpioName, pinLabel: (n) => plain(n).replace(/^D(\d)$/, 'P$1'), body: TINY_BODY, pins: TINY_PINS,
  },
  esp32: {
    id: 'esp32', name: 'ESP32 DevKit', short: 'ESP32', host: 'ESP32', logic: 3.3, adcMax: 4095, pinCount: 40,
    io: ESP_IO, pwm: ESP_IO.filter((n) => !ESP_INPUT_ONLY.includes(n)),
    analog: [2, 4, 12, 13, 14, 15, 25, 26, 27, 32, 33, 34, 35, 36, 39], inputOnly: ESP_INPUT_ONLY, sda: 'D21', scl: 'D22', ledBuiltin: 2,
    constants: { LED_BUILTIN: 2, A0: 36, A3: 39, A4: 32, A5: 33, A6: 34, A7: 35, T0: 4, T2: 2, T3: 15, T4: 13, T5: 12, T6: 14, T7: 27, T8: 33, T9: 32 },
    wideInt: true, pinName: gpioName,
    pinLabel: (n) => (n === '5V' ? 'VIN' : plain(n).replace(/^D(\d+)$/, 'GPIO$1')),
    body: SMALL_BODY, pins: ESP_PINS,
  },
  esp32c3: {
    id: 'esp32c3', name: 'ESP32-C3 Super Mini', short: 'ESP32-C3', host: 'ESP32-C3', logic: 3.3, adcMax: 4095, pinCount: 22,
    io: C3_IO, pwm: C3_IO, analog: range(0, 4), inputOnly: [], sda: 'D8', scl: 'D9', ledBuiltin: 8, ledActiveLow: true,
    constants: { LED_BUILTIN: 8, A0: 0, A1: 1, A2: 2, A3: 3, A4: 4, A5: 5 }, wideInt: true, pinName: gpioName,
    pinLabel: (n) => plain(n).replace(/^D(\d+)$/, 'GPIO$1'), body: C3_BODY, pins: C3_PINS,
  },
  nodemcu: {
    id: 'nodemcu', name: 'NodeMCU ESP8266', short: 'NodeMCU', host: 'NodeMCU', logic: 3.3, adcMax: 1023, pinCount: 18,
    io: NODE_IO, pwm: [0, 2, 4, 5, 12, 13, 14, 15], analog: [17], inputOnly: [17], noPullup: [16], sda: 'D4', scl: 'D5', ledBuiltin: 2, ledActiveLow: true,
    constants: { LED_BUILTIN: 2, A0: 17, D0: 16, D1: 5, D2: 4, D3: 0, D4: 2, D5: 14, D6: 12, D7: 13, D8: 15 },
    wideInt: true, pinName: gpioName,
    pinLabel: (n) => (n === '5V' ? 'VIN' : plain(n).replace(/^D(\d+)$/, (_, g) => NODE_LABEL[Number(g)] ?? `GPIO${g}`)),
    body: SMALL_BODY, pins: NODE_PINS,
  },
  d1mini: {
    id: 'd1mini', name: 'Wemos D1 Mini', short: 'D1 Mini', host: 'D1 Mini', logic: 3.3, adcMax: 1023, pinCount: 18,
    io: NODE_IO, pwm: [0, 2, 4, 5, 12, 13, 14, 15], analog: [17], inputOnly: [17], noPullup: [16], sda: 'D4', scl: 'D5', ledBuiltin: 2, ledActiveLow: true,
    constants: { LED_BUILTIN: 2, A0: 17, D0: 16, D1: 5, D2: 4, D3: 0, D4: 2, D5: 14, D6: 12, D7: 13, D8: 15 },
    wideInt: true, pinName: gpioName,
    pinLabel: (n) => plain(n).replace(/^D(\d+)$/, (_, g) => NODE_LABEL[Number(g)] ?? `GPIO${g}`),
    body: C3_BODY, pins: D1MINI_PINS,
  },
  pico: {
    id: 'pico', name: 'Raspberry Pi Pico', short: 'Pico', host: 'Pico', logic: 3.3, adcMax: 1023, pinCount: 29,
    io: PICO_IO, pwm: PICO_IO, analog: [26, 27, 28], inputOnly: [], sda: 'D4', scl: 'D5', ledBuiltin: 25,
    constants: { LED_BUILTIN: 25, A0: 26, A1: 27, A2: 28 }, wideInt: true, pinName: gpioName,
    pinLabel: (n) => (n === '5V' ? 'VBUS' : plain(n).replace(/^D(\d+)$/, 'GP$1')), body: PICO_BODY, pins: PICO_PINS,
  },
  bluepill: {
    id: 'bluepill', name: 'STM32 Blue Pill', short: 'Blue Pill', host: 'STM32', logic: 3.3, adcMax: 1023, pinCount: 48,
    io: STM_IO, pwm: [0, 1, 2, 3, 6, 7, 8, 9, 10, 16, 17, 22, 23, 24, 25], analog: [...range(0, 7), 16, 17], inputOnly: [], sda: 'PB7', scl: 'PB6', ledBuiltin: 45, ledActiveLow: true,
    constants: STM_CONSTANTS, wideInt: true, pinName: stmName, pinLabel: plain, body: PICO_BODY, pins: BLUEPILL_PINS,
  },
};

export const BOARD_IDS = Object.keys(BOARDS) as BoardId[];
export const asBoard = (v: unknown): BoardId => (BOARD_IDS.includes(v as BoardId) ? (v as BoardId) : 'uno');
