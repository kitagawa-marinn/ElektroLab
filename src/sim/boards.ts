// Spesifikasi papan mikrokontroler: kaki, tegangan logika, dan posisinya di meja 3D.
export type BoardId = 'uno' | 'nano' | 'esp32';

export interface ArdPin { name: string; label: string; x: number; z: number; usable: boolean }

export interface BoardSpec {
  id: BoardId;
  name: string;
  short: string;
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
  /** nama kaki untuk I2C */
  sda: string;
  scl: string;
  ledBuiltin: number;
  /** nilai konstanta sketch yang berbeda antar papan */
  constants: Record<string, number>;
  /** int 32 bit (ESP32) */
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

/** papan kecil: dua deret kaki berisi 15; `top` menjauhi breadboard. Nama diawali "-" = tidak bisa dipakai */
const SMALL_BODY = { x: -2, z: -19, w: 23, d: 11.5 };
function rowPins(top: string[], bottom: string[]): ArdPin[] {
  const row = (names: string[], z: number) => names.map((entry, i): ArdPin => {
    const usable = !entry.startsWith('-');
    const [name, label] = entry.replace(/^-/, '').split(':');
    return { name, label: label ?? name, x: SMALL_BODY.x - 9.45 + i * 1.35, z, usable };
  });
  return [...row(top, SMALL_BODY.z - 4.6), ...row(bottom, SMALL_BODY.z + 4.6)];
}

const NANO_PINS = rowPins(
  ['D12:12', 'D11:11', 'D10:10', 'D9:9', 'D8:8', 'D7:7', 'D6:6', 'D5:5', 'D4:4', 'D3:3', 'D2:2', 'GND1:GND', '-RST', 'D0:0', 'D1:1'],
  ['D13:13', '3V3', '-AREF', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', '5V', '-RST2:RST', 'GND2:GND', '-VIN'],
);

const ESP_PINS = rowPins(
  ['D23:23', 'D22:22', '-D1:TX', '-D3:RX', 'D21:21', 'D19:19', 'D18:18', 'D5:5', 'D17:17', 'D16:16', 'D4:4', 'D2:2', 'D15:15', 'GND1:GND', '3V3'],
  ['-EN', 'D36:36', 'D39:39', 'D34:34', 'D35:35', 'D32:32', 'D33:33', 'D25:25', 'D26:26', 'D27:27', 'D14:14', 'D12:12', 'D13:13', 'GND2:GND', '5V:VIN'],
);

const ESP_IO = [2, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35, 36, 39];
const ESP_INPUT_ONLY = [34, 35, 36, 39];

export const BOARDS: Record<BoardId, BoardSpec> = {
  uno: {
    id: 'uno', name: 'Arduino Uno', short: 'Uno', logic: 5, adcMax: 1023, pinCount: 20,
    io: range(0, 19), pwm: [3, 5, 6, 9, 10, 11], analog: range(14, 19), inputOnly: [], sda: 'A4', scl: 'A5', ledBuiltin: 13,
    constants: {}, wideInt: false, pinName: avrName, pinLabel: (n) => n.replace(/^GND\d/, 'GND'), body: UNO_BODY, pins: unoPins(),
  },
  nano: {
    id: 'nano', name: 'Arduino Nano', short: 'Nano', logic: 5, adcMax: 1023, pinCount: 22,
    io: range(0, 21), pwm: [3, 5, 6, 9, 10, 11], analog: range(14, 21), inputOnly: [20, 21], sda: 'A4', scl: 'A5', ledBuiltin: 13,
    constants: {}, wideInt: false, pinName: avrName, pinLabel: (n) => n.replace(/^(GND|RST)\d/, '$1'), body: SMALL_BODY, pins: NANO_PINS,
  },
  esp32: {
    id: 'esp32', name: 'ESP32 DevKit', short: 'ESP32', logic: 3.3, adcMax: 4095, pinCount: 40,
    io: ESP_IO, pwm: ESP_IO.filter((n) => !ESP_INPUT_ONLY.includes(n)),
    analog: [2, 4, 12, 13, 14, 15, 25, 26, 27, 32, 33, 34, 35, 36, 39], inputOnly: ESP_INPUT_ONLY, sda: 'D21', scl: 'D22', ledBuiltin: 2,
    constants: { LED_BUILTIN: 2, A0: 36, A3: 39, A4: 32, A5: 33, A6: 34, A7: 35 },
    wideInt: true, pinName: (n) => `D${n}`,
    pinLabel: (n) => (n === '5V' ? 'VIN' : n.replace(/^GND\d/, 'GND').replace(/^D(\d+)$/, 'GPIO$1')),
    body: SMALL_BODY, pins: ESP_PINS,
  },
};

export const BOARD_IDS = Object.keys(BOARDS) as BoardId[];
export const asBoard = (v: unknown): BoardId => (BOARD_IDS.includes(v as BoardId) ? (v as BoardId) : 'uno');
