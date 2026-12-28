import { Machine } from '../arduino/machine.js';
import { SketchError } from '../arduino/lexer.js';
import type { BoardId } from '../sim/boards.js';
import type { Part, PartProps, PartType } from '../sim/types.js';

export interface CheckResult { ok: boolean; message: string }

export interface Lesson {
  id: string;
  title: string;
  goal: string;
  theory: string[];
  steps: string[];
  hint: string;
  usesCode: boolean;
  starter: string;
  /** papan bawaan misi; kosong berarti Arduino Uno */
  board?: BoardId;
  solution: { parts: Part[]; code: string };
  check?: (parts: Part[], code: string, board?: BoardId) => CheckResult;
}

export const EMPTY_SKETCH = `void setup() {
  // dijalankan sekali saat Arduino menyala
}

void loop() {
  // diulang terus-menerus
}
`;

const ok = (message: string): CheckResult => ({ ok: true, message });
const no = (message: string): CheckResult => ({ ok: false, message });

interface Sample {
  t: number; mA: Map<string, number>; buzzer: boolean; angles: number[]; screen: string;
  /** tegangan motor terbesar */
  motor: number;
  /** arus tiap warna LED RGB pertama, mA */
  rgb: number[];
  /** sidik gambar OLED; kosong bila tidak ada piksel yang menyala */
  oled: string;
}

/** Menjalankan rangkaian tanpa tampilan, dipakai untuk menilai jawaban. */
export function simulate(parts: Part[], code: string, ms: number, every = 50, board: BoardId = 'uno', change?: (t: number) => Part[] | null) {
  const m = new Machine(parts, code, board);
  const samples: Sample[] = [];
  const warnings = new Set<string>();
  for (let t = every; t <= ms; t += every) {
    const next = change?.(t - every);
    if (next) m.setParts(next);
    m.step(every);
    const sol = m.solution();
    for (const w of sol.warnings) warnings.add(w);
    const mA = new Map<string, number>();
    let buzzer = false, motor = 0;
    let rgb: number[] = [0, 0, 0];
    for (const p of parts) {
      const r = sol.parts.get(p.id);
      if (p.type === 'led') mA.set(p.id, (r?.i ?? 0) * 1000);
      if (p.type === 'rgb' && r?.channels) rgb = r.channels.map((i) => i * 1000);
      if (p.type === 'buzzer' && (r?.v ?? 0) > 1.5) buzzer = true;
      if (p.type === 'motor') motor = Math.max(motor, Math.abs(r?.v ?? 0));
    }
    const angles = [...m.angles.values()];
    const screen = [...m.screens().values()].flatMap((s) => (s.backlight ? s.lines : [])).join('\n');
    let oled = '';
    for (const s of m.screens().values()) {
      if (!s.pixels?.includes(1)) continue;
      oled += s.pixels.reduce((hash, on, i) => (on ? (Math.imul(hash, 31) + i) | 0 : hash), 7).toString(36);
    }
    samples.push({ t, mA, buzzer, angles, screen, motor, rgb, oled });
    if (m.error) break;
  }
  return { samples, burned: m.burned, error: m.error, warnings: [...warnings] };
}

const setProps = (parts: Part[], type: PartType, props: PartProps) =>
  parts.map((p) => (p.type === type ? { ...p, props: { ...p.props, ...props } } : p));

const lit = (mA: number) => mA >= 1;
const has = (parts: Part[], type: PartType) => parts.some((p) => p.type === type);

/** Jalankan dan tolak lebih awal bila ada error, korsleting, atau LED putus. */
function run(parts: Part[], code: string, ms: number, board: BoardId = 'uno', change?: (t: number) => Part[] | null) {
  const res = simulate(parts, code, ms, 50, board, change);
  let problem: string | null = null;
  if (res.error) problem = `Kode error di baris ${res.error.line}: ${res.error.message}`;
  else if (res.burned.size) problem = 'Ada LED yang putus karena arusnya terlalu besar. Pasang resistor secara seri.';
  else if (res.warnings.length) problem = res.warnings[0];
  return { ...res, problem };
}

const guard = (fn: (parts: Part[], code: string, board: BoardId) => CheckResult) => (parts: Part[], code: string, board: BoardId = 'uno') => {
  try {
    return fn(parts, code, board);
  } catch (err) {
    if (err instanceof SketchError) return no(`Kode error di baris ${err.line}: ${err.message}`);
    throw err;
  }
};

const part = (id: string, type: PartType, pins: string[], props: PartProps = {}): Part => ({ id, type, pins, props });
const wire = (id: string, a: string, b: string, color = '#2b8a3e') => part(id, 'wire', [a, b], { color });
const RED = '#d6342c', BLACK = '#1f252b', YELLOW = '#e9a400', BLUE = '#1f6fd1';

/** 5V dan GND Arduino ke jalur + dan − bawah */
const powerRails = () => [wire('pv', 'ard:5V', 'r:bp:1', RED), wire('pg', 'ard:GND1', 'r:bn:1', BLACK)];
const feed = (vcc: string, gnd: string, vccCol: number, gndCol: number) => [
  wire(`v${vccCol}`, vcc, `r:bp:${vccCol}`, RED), wire(`g${gndCol}`, gnd, `r:bn:${gndCol}`, BLACK),
];
const ledOnD8 = () => [
  wire('o1', 'ard:D8', 'b:j12', YELLOW),
  part('r1', 'resistor', ['b:i12', 'b:i16'], { ohms: 220 }),
  part('l1', 'led', ['b:h16', 'b:h17'], { ledColor: 'merah' }),
  wire('o2', 'b:j17', 'ard:GND3', BLACK),
];

/** LED harus menyala pada kondisi `on`, mati pada `off`, dan diatur oleh program. */
function sensorLamp(parts: Part[], code: string, board: BoardId, type: PartType, on: PartProps, off: PartProps, praise: string): CheckResult {
  const a = run(setProps(parts, type, on), code, 800, board);
  const b = run(setProps(parts, type, off), code, 800, board);
  if (a.problem || b.problem) return no((a.problem || b.problem)!);
  const anyLit = (r: typeof a) => [...r.samples.at(-1)!.mA.values()].some(lit);
  if (!anyLit(a)) return no('LED belum menyala saat seharusnya menyala.');
  if (anyLit(b)) return no('LED masih menyala saat seharusnya mati.');
  if (anyLit(run(setProps(parts, type, on), EMPTY_SKETCH, 200, board))) return no('LED menyala tanpa program. Biarkan Arduino yang mengatur LED.');
  return ok(praise);
}

const DELAY_SKETCH = 'void setup() {} void loop() { delay(1000); }';

const trafficParts = (): Part[] => {
  const unit = (n: string, col: number, pin: string, color: 'merah' | 'kuning' | 'hijau', wireColor: string) => [
    wire(`w${n}a`, `ard:${pin}`, `b:j${col}`, wireColor),
    part(`r${n}`, 'resistor', [`b:i${col}`, `b:i${col + 3}`], { ohms: 220 }),
    part(`l${n}`, 'led', [`b:h${col + 3}`, `b:h${col + 4}`], { ledColor: color }),
    wire(`w${n}b`, `b:j${col + 4}`, `r:tn:${col + 4}`, BLACK),
  ];
  return [
    ...unit('1', 3, 'D10', 'merah', RED),
    ...unit('2', 11, 'D9', 'kuning', YELLOW),
    ...unit('3', 19, 'D8', 'hijau', BLUE),
    wire('wg', 'r:tn:1', 'ard:GND3', BLACK),
  ];
};

export const LESSONS: Lesson[] = [
  {
    id: 'bebas',
    title: 'Meja bebas',
    goal: 'Rangkai apa saja tanpa penilaian.',
    theory: [
      'Lubang breadboard tersambung di bagian dalam. Lima lubang a–e pada satu kolom adalah satu titik, begitu juga f–j. Celah di tengah memisahkan keduanya.',
      'Jalur panjang bertanda + dan − tersambung mendatar, cocok untuk membagikan 5V dan GND. Arahkan kursor ke lubang untuk melihat sambungannya.',
    ],
    steps: ['Pilih komponen di daftar alat.', 'Klik lubang untuk memasang kaki komponen.', 'Tekan Jalankan untuk memberi daya.'],
    hint: 'Klik komponen dengan alat Pilih untuk membaca tegangan dan arusnya seperti memakai multimeter.',
    usesCode: true,
    starter: EMPTY_SKETCH,
    solution: { parts: [], code: EMPTY_SKETCH },
  },
  {
    id: 'led',
    title: 'Menyalakan LED pertama',
    goal: 'Nyalakan satu LED dari pin 5V tanpa membuatnya putus.',
    theory: [
      'LED hanya mengalirkan arus satu arah: dari anoda (kaki panjang, +) ke katoda (kaki pendek, −).',
      'LED tidak bisa membatasi arusnya sendiri, jadi butuh resistor seri. Dengan hukum Ohm: I = (5 V − 1,9 V) / 220 Ω ≈ 14 mA.',
    ],
    steps: [
      'Sambungkan kabel dari 5V Arduino ke sebuah kolom.',
      'Pasang resistor 220 Ω dari kolom itu ke kolom lain.',
      'Pasang LED: klik anoda dulu (di kolom resistor), lalu katoda di kolom baru.',
      'Sambungkan kolom katoda ke GND, lalu tekan Jalankan.',
    ],
    hint: 'Arus harus membentuk jalan utuh: 5V → resistor → LED → GND.',
    usesCode: false,
    starter: EMPTY_SKETCH,
    solution: {
      code: EMPTY_SKETCH,
      parts: [
        wire('w1', 'ard:5V', 'b:a5', RED),
        part('r1', 'resistor', ['b:b5', 'b:b10'], { ohms: 220 }),
        part('l1', 'led', ['b:c10', 'b:c11'], { ledColor: 'merah' }),
        wire('w2', 'b:a11', 'ard:GND1', BLACK),
      ],
    },
    check: guard((parts, _code, board) => {
      if (!has(parts, 'led')) return no('Belum ada LED di papan.');
      if (!has(parts, 'resistor')) return no('Pasang resistor supaya arus LED terbatas.');
      const r = run(parts, EMPTY_SKETCH, 200, board);
      if (r.problem) return no(r.problem);
      const currents = [...r.samples.at(-1)!.mA.values()];
      if (!currents.some(lit)) return no('LED belum menyala. Periksa arah kaki LED dan jalan dari 5V sampai GND.');
      if (currents.some((c) => c > 25)) return no('Arus LED di atas 25 mA. Pakai resistor yang lebih besar.');
      return ok(`LED menyala dengan arus ${Math.max(...currents).toFixed(1)} mA.`);
    }),
  },
  {
    id: 'tombol',
    title: 'Tombol sebagai sakelar',
    goal: 'LED mati saat tombol dilepas dan menyala saat ditekan.',
    theory: ['Tombol tekan memutus rangkaian saat dilepas dan menyambungnya saat ditekan. Dipasang seri, tombol menjadi sakelar.'],
    steps: ['Susun 5V → tombol → resistor → LED → GND.', 'Tekan Jalankan, lalu tahan tombol di papan 3D.'],
    hint: 'Tombol, resistor, dan LED berbagi kolom secara berurutan.',
    usesCode: false,
    starter: EMPTY_SKETCH,
    solution: {
      code: EMPTY_SKETCH,
      parts: [
        wire('w1', 'ard:5V', 'b:a3', RED),
        part('s1', 'button', ['b:b3', 'b:b6']),
        part('r1', 'resistor', ['b:c6', 'b:c10'], { ohms: 220 }),
        part('l1', 'led', ['b:d10', 'b:d11'], { ledColor: 'hijau' }),
        wire('w2', 'b:a11', 'ard:GND1', BLACK),
      ],
    },
    check: guard((parts, _code, board) => {
      if (!has(parts, 'button') || !has(parts, 'led')) return no('Butuh satu tombol dan satu LED.');
      const off = run(setProps(parts, 'button', { pressed: false }), EMPTY_SKETCH, 200, board);
      const on = run(setProps(parts, 'button', { pressed: true }), EMPTY_SKETCH, 200, board);
      if (off.problem || on.problem) return no((off.problem || on.problem)!);
      if ([...off.samples.at(-1)!.mA.values()].some(lit)) return no('LED sudah menyala walau tombol dilepas. Tombol harus memotong jalur arus.');
      if (![...on.samples.at(-1)!.mA.values()].some(lit)) return no('LED tidak menyala saat tombol ditekan.');
      return ok('Tombolmu bekerja sebagai sakelar.');
    }),
  },
  {
    id: 'blink',
    title: 'LED berkedip',
    goal: 'Buat LED di pin digital menyala 1 detik, mati 1 detik.',
    theory: [
      'pinMode(pin, OUTPUT) menjadikan pin sebagai keluaran. digitalWrite(pin, HIGH) memberi 5 V, LOW memberi 0 V.',
      'delay(1000) menunggu 1000 milidetik.',
    ],
    steps: ['Rangkai D8 → resistor → LED → GND.', 'Tulis kode di panel kanan.', 'Tekan Jalankan.'],
    hint: 'Di loop(): HIGH, delay, LOW, delay.',
    usesCode: true,
    starter: `const int ledPin = 8;

void setup() {
  // jadikan ledPin sebagai OUTPUT
}

void loop() {
  // nyalakan, tunggu, matikan, tunggu
}
`,
    solution: {
      code: `const int ledPin = 8;

void setup() {
  pinMode(ledPin, OUTPUT);
}

void loop() {
  digitalWrite(ledPin, HIGH);
  delay(1000);
  digitalWrite(ledPin, LOW);
  delay(1000);
}
`,
      parts: [
        wire('w1', 'ard:D8', 'b:j5', YELLOW),
        part('r1', 'resistor', ['b:i5', 'b:i9'], { ohms: 220 }),
        part('l1', 'led', ['b:h9', 'b:h10'], { ledColor: 'merah' }),
        wire('w2', 'b:j10', 'ard:GND3', BLACK),
      ],
    },
    check: guard((parts, code, board) => {
      if (!has(parts, 'led')) return no('Pasang LED di breadboard.');
      const r = run(parts, code, 7000, board);
      if (r.problem) return no(r.problem);
      for (const p of parts.filter((q) => q.type === 'led')) {
        const durations: number[] = [];
        let since: number | null = null;
        let prev = lit(r.samples[0].mA.get(p.id)!);
        for (const s of r.samples) {
          const now = lit(s.mA.get(p.id)!);
          if (now && !prev) since = s.t;
          if (!now && prev && since !== null) durations.push(s.t - since);
          prev = now;
        }
        if (durations.length >= 2 && durations.every((d) => d >= 850 && d <= 1150)) return ok('LED berkedip tiap 1 detik.');
        if (durations.length >= 2) return no(`LED berkedip, tetapi menyala ${durations[0]} ms. Targetnya 1000 ms.`);
      }
      return no('LED belum berkedip. Periksa pinMode, nomor pin, dan dua delay di loop().');
    }),
  },
  {
    id: 'lampu-lalu-lintas',
    title: 'Lampu lalu lintas',
    goal: 'Merah, lalu hijau, lalu kuning, bergantian satu per satu.',
    theory: ['Satu program bisa mengatur banyak pin. Urutan perintah di loop() menentukan urutan lampu.'],
    steps: [
      'Pasang LED merah, kuning, hijau, masing-masing dengan resistor ke pin berbeda.',
      'Hubungkan semua katoda ke jalur − lalu ke GND.',
      'Nyalakan satu warna saja pada satu waktu, minimal setengah detik.',
    ],
    hint: 'Matikan lampu sebelumnya sebelum menyalakan yang berikutnya.',
    usesCode: true,
    starter: `const int merah = 10;
const int kuning = 9;
const int hijau = 8;

void setup() {
  pinMode(merah, OUTPUT);
  pinMode(kuning, OUTPUT);
  pinMode(hijau, OUTPUT);
}

void loop() {

}
`,
    solution: {
      code: `const int merah = 10;
const int kuning = 9;
const int hijau = 8;

void nyalakan(int pin, int lama) {
  digitalWrite(pin, HIGH);
  delay(lama);
  digitalWrite(pin, LOW);
}

void setup() {
  pinMode(merah, OUTPUT);
  pinMode(kuning, OUTPUT);
  pinMode(hijau, OUTPUT);
}

void loop() {
  nyalakan(merah, 3000);
  nyalakan(hijau, 3000);
  nyalakan(kuning, 1000);
}
`,
      parts: trafficParts(),
    },
    check: guard((parts, code, board) => {
      const leds = parts.filter((p) => p.type === 'led');
      const colors = ['merah', 'kuning', 'hijau'];
      if (!colors.every((c) => leds.some((l) => (l.props.ledColor ?? 'merah') === c)))
        return no('Butuh LED merah, kuning, dan hijau.');
      const r = run(parts, code, 20000, board);
      if (r.problem) return no(r.problem);
      let order = '';
      for (const s of r.samples) {
        const on = leds.filter((l) => lit(s.mA.get(l.id)!));
        if (on.length > 1) return no('Ada dua lampu menyala bersamaan.');
        const c = on.length ? (on[0].props.ledColor ?? 'merah')[0] : '';
        if (c && !order.endsWith(c)) order += c;
      }
      return order.includes('mhkm') ? ok('Urutan lampunya sudah benar.') : no('Urutannya belum merah → hijau → kuning → merah.');
    }),
  },
  {
    id: 'tombol-arduino',
    title: 'Membaca tombol',
    goal: 'Arduino menyalakan LED hanya saat tombol ditekan.',
    theory: [
      'digitalRead(pin) membaca HIGH atau LOW.',
      'INPUT_PULLUP menarik pin ke 5 V lewat resistor di dalam chip. Jadi tombol yang tersambung ke GND terbaca LOW saat ditekan.',
    ],
    steps: ['Pasang tombol antara D2 dan GND.', 'Pasang LED + resistor di D8.', 'Di loop(), baca tombol lalu atur LED.'],
    hint: 'if (digitalRead(tombol) == LOW) { ... } else { ... }',
    usesCode: true,
    starter: `const int tombol = 2;
const int ledPin = 8;

void setup() {
  pinMode(tombol, INPUT_PULLUP);
  pinMode(ledPin, OUTPUT);
}

void loop() {

}
`,
    solution: {
      code: `const int tombol = 2;
const int ledPin = 8;

void setup() {
  pinMode(tombol, INPUT_PULLUP);
  pinMode(ledPin, OUTPUT);
}

void loop() {
  if (digitalRead(tombol) == LOW) {
    digitalWrite(ledPin, HIGH);
  } else {
    digitalWrite(ledPin, LOW);
  }
}
`,
      parts: [
        wire('w1', 'ard:D2', 'b:j3', BLUE),
        part('s1', 'button', ['b:i3', 'b:i6']),
        wire('w2', 'b:j6', 'ard:GND3', BLACK),
        wire('w3', 'ard:D8', 'b:j12', YELLOW),
        part('r1', 'resistor', ['b:i12', 'b:i16'], { ohms: 220 }),
        part('l1', 'led', ['b:h16', 'b:h17'], { ledColor: 'biru' }),
        wire('w4', 'b:j17', 'ard:GND1', BLACK),
      ],
    },
    check: guard((parts, code, board) => {
      if (!has(parts, 'button') || !has(parts, 'led')) return no('Butuh tombol dan LED.');
      const pressed = setProps(parts, 'button', { pressed: true });
      const off = run(setProps(parts, 'button', { pressed: false }), code, 500, board);
      const on = run(pressed, code, 500, board);
      if (off.problem || on.problem) return no((off.problem || on.problem)!);
      const anyLit = (r: typeof on) => [...r.samples.at(-1)!.mA.values()].some(lit);
      if (anyLit(off)) return no('LED menyala padahal tombol dilepas.');
      if (!anyLit(on)) return no('LED tidak menyala saat tombol ditekan.');
      if (anyLit(run(pressed, EMPTY_SKETCH, 200, board))) return no('LED menyala tanpa program. Biarkan Arduino yang mengatur LED.');
      return ok('Arduino berhasil membaca tombolmu.');
    }),
  },
  {
    id: 'peredup',
    title: 'Peredup LED',
    goal: 'Atur terang LED dengan potensiometer.',
    theory: [
      'analogRead(A0) menghasilkan 0–1023 sesuai tegangan 0–5 V.',
      'analogWrite(pin, 0–255) menghasilkan PWM. Hanya pin 3, 5, 6, 9, 10, 11 yang mendukungnya.',
    ],
    steps: [
      'Potensiometer: kaki pinggir ke GND dan 5V, kaki tengah ke A0.',
      'LED + resistor di D9.',
      'Ubah nilai 0–1023 menjadi 0–255 lalu kirim ke LED.',
    ],
    hint: 'int terang = map(analogRead(A0), 0, 1023, 0, 255);',
    usesCode: true,
    starter: `const int ledPin = 9;

void setup() {
  pinMode(ledPin, OUTPUT);
}

void loop() {

}
`,
    solution: {
      code: `const int ledPin = 9;

void setup() {
  pinMode(ledPin, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int nilai = analogRead(A0);
  analogWrite(ledPin, map(nilai, 0, 1023, 0, 255));
  Serial.println(nilai);
  delay(100);
}
`,
      parts: [
        part('p1', 'pot', ['b:a5', 'b:a6', 'b:a7'], { pos: 0.5 }),
        wire('w1', 'b:b5', 'ard:GND1', BLACK),
        wire('w2', 'b:b7', 'ard:5V', RED),
        wire('w3', 'b:b6', 'ard:A0', BLUE),
        wire('w4', 'ard:D9', 'b:j12', YELLOW),
        part('r1', 'resistor', ['b:i12', 'b:i16'], { ohms: 220 }),
        part('l1', 'led', ['b:h16', 'b:h17'], { ledColor: 'kuning' }),
        wire('w5', 'b:j17', 'ard:GND3', BLACK),
      ],
    },
    check: guard((parts, code, board) => {
      if (!has(parts, 'pot') || !has(parts, 'led')) return no('Butuh potensiometer dan LED.');
      const levels: number[] = [];
      for (const pos of [0.05, 0.5, 0.95]) {
        const r = run(setProps(parts, 'pot', { pos }), code, 500, board);
        if (r.problem) return no(r.problem);
        levels.push(Math.max(0, ...r.samples.at(-1)!.mA.values()));
      }
      const [a, b, c] = levels;
      const rising = a < b && b < c, falling = a > b && b > c;
      if ((!rising && !falling) || Math.abs(c - a) < 5)
        return no('Terang LED belum mengikuti putaran potensiometer. Periksa kaki tengah ke A0 dan pakai analogWrite di pin PWM.');
      return ok('Potensiometer sudah mengatur terang LED.');
    }),
  },
  {
    id: 'alarm-gelap',
    title: 'Alarm ruang gelap',
    goal: 'Buzzer berbunyi saat sensor cahaya (LDR) kegelapan.',
    theory: [
      'Hambatan LDR kecil saat terang dan besar saat gelap.',
      'LDR yang diseri dengan resistor 10 kΩ membentuk pembagi tegangan. Tegangan di titik tengahnya berubah sesuai cahaya.',
    ],
    steps: [
      'LDR dari 5V ke A0, resistor 10 kΩ dari A0 ke GND.',
      'Buzzer (+) ke D8, kaki lainnya ke GND.',
      'Bunyikan buzzer bila nilai A0 kecil.',
    ],
    hint: 'Lihat nilai analogRead di Serial Monitor sambil menggeser cahaya LDR untuk menentukan batasnya.',
    usesCode: true,
    starter: `const int buzzer = 8;

void setup() {
  pinMode(buzzer, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int cahaya = analogRead(A0);
  Serial.println(cahaya);

  delay(200);
}
`,
    solution: {
      code: `const int buzzer = 8;
const int batas = 500;

void setup() {
  pinMode(buzzer, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int cahaya = analogRead(A0);
  Serial.println(cahaya);
  if (cahaya < batas) {
    tone(buzzer, 1000);
  } else {
    noTone(buzzer);
  }
  delay(200);
}
`,
      parts: [
        wire('w1', 'ard:5V', 'b:a5', RED),
        part('d1', 'ldr', ['b:b5', 'b:b9'], { light: 0.8 }),
        part('r1', 'resistor', ['b:c9', 'b:c13'], { ohms: 10000 }),
        wire('w2', 'b:a13', 'ard:GND1', BLACK),
        wire('w3', 'b:a9', 'ard:A0', BLUE),
        wire('w4', 'ard:D8', 'b:j20', YELLOW),
        part('z1', 'buzzer', ['b:h20', 'b:h23']),
        wire('w5', 'b:j23', 'ard:GND3', BLACK),
      ],
    },
    check: guard((parts, code, board) => {
      if (!has(parts, 'ldr') || !has(parts, 'buzzer')) return no('Butuh LDR dan buzzer.');
      const bright = run(setProps(parts, 'ldr', { light: 0.9 }), code, 1000, board);
      const dark = run(setProps(parts, 'ldr', { light: 0.05 }), code, 1000, board);
      if (bright.problem || dark.problem) return no((bright.problem || dark.problem)!);
      if (bright.samples.slice(5).some((s) => s.buzzer)) return no('Buzzer berbunyi padahal ruangan terang.');
      if (!dark.samples.some((s) => s.buzzer)) return no('Buzzer diam saat gelap. Periksa batas nilai A0 dan kaki (+) buzzer.');
      return ok('Alarm gelapmu bekerja.');
    }),
  },
  {
    id: 'servo',
    title: 'Menggerakkan servo',
    goal: 'Putar servo ke 0°, 90°, lalu 180° berulang-ulang.',
    theory: [
      'Servo adalah motor yang bisa diarahkan ke sudut tertentu, 0 sampai 180 derajat.',
      'Pakai library Servo: #include <Servo.h>, lalu servo.attach(pin) dan servo.write(sudut).',
    ],
    steps: ['Ambil Servo dari laci komponen, kelompok Keluaran.', 'SIG ke D9, VCC ke 5V, GND ke GND. Jalur + dan − memudahkan pembagian daya.', 'Tulis kode, beri jeda di tiap sudut.'],
    hint: 'Tiap servo.write() butuh delay() supaya sempat bergerak.',
    usesCode: true,
    starter: `#include <Servo.h>

Servo servo;

void setup() {
  servo.attach(9);
}

void loop() {

}
`,
    solution: {
      code: `#include <Servo.h>

Servo servo;

void setup() {
  servo.attach(9);
}

void loop() {
  servo.write(0);
  delay(1000);
  servo.write(90);
  delay(1000);
  servo.write(180);
  delay(1000);
}
`,
      parts: [...powerRails(), part('m1', 'servo', ['b:j5', 'b:j6', 'b:j7']), wire('s1', 'ard:D9', 'b:h5', YELLOW), ...feed('b:h6', 'b:h7', 6, 7)],
    },
    check: guard((parts, code, board) => {
      if (!has(parts, 'servo')) return no('Pasang servo di breadboard.');
      const r = run(parts, code, 7000, board);
      if (r.problem) return no(r.problem);
      const seen = r.samples.flatMap((s) => s.angles);
      if (!seen.length) return no('Servo belum mendapat daya. Periksa VCC dan GND.');
      if (seen.some((a) => a <= 10) && seen.some((a) => a >= 80 && a <= 100) && seen.some((a) => a >= 170))
        return ok('Servomu bergerak ke tiga posisi.');
      return no('Servo belum melewati 0°, 90°, dan 180°. Periksa kaki SIG dan servo.write().');
    }),
  },
  {
    id: 'palang',
    title: 'Palang parkir otomatis',
    goal: 'Palang (servo) terbuka 90° saat ada benda lebih dekat dari 20 cm.',
    theory: [
      'HC-SR04 mengirim bunyi ultrasonik lalu mengukur lama pantulannya.',
      'Beri pulsa HIGH 10 µs ke TRIG, lalu pulseIn(ECHO, HIGH). Jarak (cm) = lama / 58.',
    ],
    steps: ['TRIG ke D6, ECHO ke D7, servo SIG ke D9.', 'Beri VCC dan GND pada keduanya.', 'Buka palang bila jarak < 20, selain itu tutup (0°).'],
    hint: 'Klik sensor lalu geser jarak benda untuk menguji palangmu.',
    usesCode: true,
    starter: `#include <Servo.h>

const int trig = 6;
const int echo = 7;
Servo palang;

void setup() {
  pinMode(trig, OUTPUT);
  pinMode(echo, INPUT);
  palang.attach(9);
}

long jarak() {
  digitalWrite(trig, HIGH);
  delayMicroseconds(10);
  digitalWrite(trig, LOW);
  return pulseIn(echo, HIGH) / 58;
}

void loop() {

}
`,
    solution: {
      code: `#include <Servo.h>

const int trig = 6;
const int echo = 7;
Servo palang;

void setup() {
  pinMode(trig, OUTPUT);
  pinMode(echo, INPUT);
  palang.attach(9);
}

long jarak() {
  digitalWrite(trig, HIGH);
  delayMicroseconds(10);
  digitalWrite(trig, LOW);
  return pulseIn(echo, HIGH) / 58;
}

void loop() {
  if (jarak() < 20) {
    palang.write(90);
  } else {
    palang.write(0);
  }
  delay(100);
}
`,
      parts: [
        ...powerRails(),
        part('u1', 'ultrasonic', ['b:j3', 'b:j4', 'b:j5', 'b:j6'], { distance: 50 }),
        wire('s1', 'ard:D6', 'b:h4', YELLOW), wire('s2', 'ard:D7', 'b:h5', BLUE), ...feed('b:h3', 'b:h6', 3, 6),
        part('m1', 'servo', ['b:j16', 'b:j17', 'b:j18']), wire('s3', 'ard:D9', 'b:h16', YELLOW), ...feed('b:h17', 'b:h18', 17, 18),
      ],
    },
    check: guard((parts, code, board) => {
      if (!has(parts, 'servo') || !has(parts, 'ultrasonic')) return no('Butuh servo dan sensor ultrasonik.');
      const near = run(setProps(parts, 'ultrasonic', { distance: 10 }), code, 1500, board);
      const far = run(setProps(parts, 'ultrasonic', { distance: 100 }), code, 1500, board);
      if (near.problem || far.problem) return no((near.problem || far.problem)!);
      const open = near.samples.at(-1)!.angles, closed = far.samples.at(-1)!.angles;
      if (!open.some((a) => a >= 80 && a <= 100)) return no('Saat benda dekat, palang belum terbuka 90°. Periksa TRIG, ECHO, dan SIG.');
      if (!closed.some((a) => a <= 10)) return no('Saat benda jauh, palang harus kembali ke 0°.');
      return ok('Palang parkirmu bekerja.');
    }),
  },
  {
    id: 'lcd-suhu',
    title: 'Termometer LCD',
    goal: 'Tampilkan suhu dari DHT11 di layar LCD.',
    theory: [
      'LCD I2C hanya butuh empat kabel: GND, VCC, SDA ke A4, SCL ke A5.',
      'DHT11 mengukur suhu dan kelembapan. Bacalah dengan dht.readTemperature().',
    ],
    steps: ['DHT11: DATA ke D2.', 'LCD: SDA ke A4, SCL ke A5.', 'Panggil lcd.init() dan lcd.backlight(), lalu lcd.print() suhunya.'],
    hint: 'lcd.setCursor(0, 0); lcd.print("Suhu: "); lcd.print(dht.readTemperature());',
    usesCode: true,
    starter: `#include <LiquidCrystal_I2C.h>
#include <DHT.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);
DHT dht(2, DHT11);

void setup() {
  dht.begin();
  lcd.init();
  lcd.backlight();
}

void loop() {

}
`,
    solution: {
      code: `#include <LiquidCrystal_I2C.h>
#include <DHT.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);
DHT dht(2, DHT11);

void setup() {
  dht.begin();
  lcd.init();
  lcd.backlight();
}

void loop() {
  lcd.setCursor(0, 0);
  lcd.print("Suhu: ");
  lcd.print(dht.readTemperature(), 1);
  lcd.print(" C  ");
  lcd.setCursor(0, 1);
  lcd.print("Lembap: ");
  lcd.print(dht.readHumidity(), 0);
  lcd.print(" %  ");
  delay(1000);
}
`,
      parts: [
        ...powerRails(),
        part('d1', 'dht', ['b:j3', 'b:j4', 'b:j5'], { temperature: 28, humidity: 60 }),
        wire('s1', 'ard:D2', 'b:h4', YELLOW), ...feed('b:h3', 'b:h5', 3, 5),
        part('c1', 'lcd', ['b:j17', 'b:j18', 'b:j19', 'b:j20']),
        ...feed('b:h18', 'b:h17', 18, 17), wire('s2', 'ard:A4', 'b:h19', BLUE), wire('s3', 'ard:A5', 'b:h20', '#2b8a3e'),
      ],
    },
    check: guard((parts, code, board) => {
      if (!has(parts, 'lcd') || !has(parts, 'dht')) return no('Butuh LCD dan sensor DHT11.');
      for (const temperature of [24, 31]) {
        const r = run(setProps(parts, 'dht', { temperature, humidity: 55 }), code, 2500, board);
        if (r.problem) return no(r.problem);
        const screen = r.samples.at(-1)!.screen;
        if (!screen) return no('Layar belum menyala. Periksa daya, SDA/SCL, lcd.init(), dan lcd.backlight().');
        if (!screen.includes(String(temperature))) return no(`Saat suhu ${temperature} °C, layar belum menampilkan angkanya.`);
      }
      return ok('LCD menampilkan suhu dengan benar.');
    }),
  },
  {
    id: 'lampu-gerak',
    title: 'Lampu sensor gerak',
    goal: 'LED menyala hanya saat sensor PIR mendeteksi gerakan.',
    theory: ['PIR mendeteksi panas tubuh yang bergerak. Keluarannya HIGH saat ada gerakan.'],
    steps: ['PIR: OUT ke D2.', 'LED + resistor di D8.', 'Baca D2 lalu atur D8.'],
    hint: 'digitalWrite(8, digitalRead(2));',
    usesCode: true,
    starter: EMPTY_SKETCH,
    solution: {
      code: `void setup() {
  pinMode(2, INPUT);
  pinMode(8, OUTPUT);
}

void loop() {
  digitalWrite(8, digitalRead(2));
}
`,
      parts: [
        ...powerRails(),
        part('g1', 'pir', ['b:j3', 'b:j4', 'b:j5'], { motion: false }),
        wire('s1', 'ard:D2', 'b:h4', BLUE), ...feed('b:h3', 'b:h5', 3, 5),
        ...ledOnD8(),
      ],
    },
    check: guard((parts, code, board) => {
      if (!has(parts, 'pir') || !has(parts, 'led')) return no('Butuh sensor PIR dan LED.');
      return sensorLamp(parts, code, board, 'pir', { motion: true }, { motion: false }, 'Lampu gerakmu bekerja.');
    }),
  },
  {
    id: 'tanaman',
    title: 'Peringatan tanaman haus',
    goal: 'LED menyala saat tanah kering dan mati saat tanah basah.',
    theory: ['Sensor kelembapan tanah memberi tegangan analog. Makin kering tanahnya, makin besar nilai analogRead.'],
    steps: ['Sensor: AO ke A0.', 'LED + resistor di D8.', 'Tentukan batas nilai dari Serial Monitor.'],
    hint: 'Coba batas sekitar 600.',
    usesCode: true,
    starter: `const int ledPin = 8;

void setup() {
  pinMode(ledPin, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int tanah = analogRead(A0);
  Serial.println(tanah);

  delay(200);
}
`,
    solution: {
      code: `const int ledPin = 8;

void setup() {
  pinMode(ledPin, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int tanah = analogRead(A0);
  Serial.println(tanah);
  digitalWrite(ledPin, tanah > 600);
  delay(200);
}
`,
      parts: [
        ...powerRails(),
        part('h1', 'soil', ['b:j3', 'b:j4', 'b:j5'], { moisture: 0.5 }),
        ...feed('b:h3', 'b:h4', 3, 4), wire('s1', 'ard:A0', 'b:h5', BLUE),
        ...ledOnD8(),
      ],
    },
    check: guard((parts, code, board) => {
      if (!has(parts, 'soil') || !has(parts, 'led')) return no('Butuh sensor kelembapan tanah dan LED.');
      return sensorLamp(parts, code, board, 'soil', { moisture: 0.1 }, { moisture: 0.9 }, 'Peringatan tanamanmu bekerja.');
    }),
  },
  {
    id: 'kapasitor',
    title: 'Lampu yang padam perlahan',
    goal: 'LED tetap menyala sebentar setelah tombol dilepas, lalu padam.',
    theory: [
      'Kapasitor menyimpan muatan listrik. Saat tombol ditekan ia terisi, saat dilepas ia mengosongkan diri lewat LED.',
      'Lama nyalanya kira-kira sebanding dengan R × C. Dengan 1 kΩ dan 1000 µF, sekitar satu detik.',
      'Kapasitor elektrolit punya kutub: kaki + ke sisi tombol, kaki − ke GND.',
    ],
    steps: [
      'Susun 5V → tombol → sebuah kolom.',
      'Dari kolom itu, pasang kapasitor ke kolom GND (klik kaki + dulu).',
      'Dari kolom yang sama, pasang resistor 1 kΩ → LED → GND.',
      'Tekan Jalankan, tahan tombol sebentar, lalu lepas dan perhatikan LED.',
    ],
    hint: 'Kapasitor dipasang sejajar (paralel) dengan resistor dan LED, bukan seri.',
    usesCode: false,
    starter: EMPTY_SKETCH,
    solution: {
      code: EMPTY_SKETCH,
      parts: [
        wire('w1', 'ard:5V', 'b:a3', RED),
        part('s1', 'button', ['b:b3', 'b:b6']),
        part('k1', 'capacitor', ['b:c6', 'b:c9'], { capacitance: 1000 }),
        wire('w2', 'b:a9', 'ard:GND1', BLACK),
        part('r1', 'resistor', ['b:d6', 'b:d12'], { ohms: 1000 }),
        part('l1', 'led', ['b:c12', 'b:c13'], { ledColor: 'kuning' }),
        wire('w3', 'b:a13', 'ard:GND2', BLACK),
      ],
    },
    check: guard((parts, _code, board) => {
      if (!has(parts, 'capacitor') || !has(parts, 'button') || !has(parts, 'led')) return no('Butuh tombol, kapasitor, dan LED.');
      // tombol ditahan dari 0,2 sampai 1,2 detik
      const down = setProps(parts, 'button', { pressed: true }), up = setProps(parts, 'button', { pressed: false });
      const r = run(up, DELAY_SKETCH, 7000, board, (t) => (t === 200 ? down : t === 1200 ? up : null));
      if (r.problem) return no(r.problem);
      const litAt = (t: number) => [...r.samples.find((x) => x.t === t)!.mA.values()].some(lit);
      if (litAt(150)) return no('LED sudah menyala sebelum tombol ditekan.');
      if (!litAt(1150)) return no('LED belum menyala saat tombol ditahan.');
      if (!litAt(1400)) return no('LED langsung padam saat tombol dilepas. Pasang kapasitor yang cukup besar, sejajar dengan LED dan resistornya.');
      if (litAt(7000)) return no('LED tidak pernah padam. Pastikan tombol yang menjadi jalan dari 5V.');
      return ok('Kapasitormu menyimpan muatan dan membuat LED padam perlahan.');
    }),
  },
  {
    id: 'motor-transistor',
    title: 'Motor dengan transistor',
    goal: 'Motor berputar 1 detik dan berhenti 1 detik, diatur dari pin 9.',
    theory: [
      'Pin Arduino hanya sanggup 40 mA, sedangkan motor butuh jauh lebih banyak. Transistor NPN bekerja sebagai sakelar: arus kecil di basis (B) membuka arus besar dari kolektor (C) ke emitor (E).',
      'Basis selalu diberi resistor, sekitar 1 kΩ. Motor boleh memakai baterai, asalkan GND baterai disambung ke GND Arduino.',
      'Pada alat asli, pasang dioda terbalik di kaki motor untuk meredam lonjakan tegangan saat motor dimatikan.',
    ],
    steps: [
      'Transistor: kaki C, B, E di tiga kolom berurutan.',
      'Pin 9 → resistor 1 kΩ → B. E → GND.',
      'Motor: dari + baterai ke C. − baterai ke GND Arduino.',
      'Tulis kode yang menyalakan dan mematikan pin 9 tiap detik.',
    ],
    hint: 'digitalWrite(9, HIGH); delay(1000); digitalWrite(9, LOW); delay(1000);',
    usesCode: true,
    starter: `void setup() {
  pinMode(9, OUTPUT);
}

void loop() {

}
`,
    solution: {
      code: `void setup() {
  pinMode(9, OUTPUT);
}

void loop() {
  digitalWrite(9, HIGH);
  delay(1000);
  digitalWrite(9, LOW);
  delay(1000);
}
`,
      parts: [
        part('v1', 'battery', ['r:tp:1', 'r:tn:1']),
        wire('g1', 'r:tn:3', 'ard:GND3', BLACK),
        part('q1', 'transistor', ['b:j15', 'b:j16', 'b:j17']),
        wire('s1', 'ard:D9', 'b:j10', YELLOW),
        part('r1', 'resistor', ['b:h10', 'b:h16'], { ohms: 1000 }),
        wire('g2', 'b:h17', 'r:tn:17', BLACK),
        part('m1', 'motor', ['r:tp:14', 'b:h15']),
        part('d1', 'diode', ['b:g15', 'r:tp:19']),
      ],
    },
    check: guard((parts, code, board) => {
      if (!has(parts, 'motor') || !has(parts, 'transistor')) return no('Butuh motor DC dan transistor.');
      const r = run(parts, code, 4000, board);
      if (r.problem) return no(r.problem);
      const share = (test: (v: number) => boolean) => r.samples.filter((x) => test(x.motor)).length / r.samples.length;
      if (share((v) => v >= 4) < 0.2) return no('Motor belum berputar. Periksa urutan kaki C, B, E, resistor basis, dan sumber daya motor.');
      if (share((v) => v < 1.5) < 0.2) return no('Motor harus berhenti 1 detik di antara putarannya.');
      if (run(parts, DELAY_SKETCH, 500, board).samples.some((x) => x.motor > 1.5)) return no('Motor berputar tanpa program. Biarkan pin 9 yang mengatur lewat transistor.');
      return ok('Transistormu berhasil menggerakkan motor.');
    }),
  },
  {
    id: 'rgb',
    title: 'Tiga warna dalam satu LED',
    goal: 'LED RGB bergantian merah, hijau, lalu biru.',
    theory: [
      'LED RGB berisi tiga LED dalam satu kubah. Kaki GND dipakai bersama.',
      'Menyalakan dua warna sekaligus menghasilkan campuran, misalnya merah + biru menjadi ungu.',
    ],
    steps: [
      'Pasang LED RGB: urutan kakinya R, GND, G, B.',
      'R, G, B masing-masing lewat resistor 220 Ω ke pin 9, 10, 11.',
      'Nyalakan satu warna selama 1 detik, bergantian.',
    ],
    hint: 'Saat satu pin HIGH, buat dua pin lainnya LOW.',
    usesCode: true,
    starter: `void setup() {
  pinMode(9, OUTPUT);
  pinMode(10, OUTPUT);
  pinMode(11, OUTPUT);
}

void loop() {

}
`,
    solution: {
      code: `void setup() {
  pinMode(9, OUTPUT);
  pinMode(10, OUTPUT);
  pinMode(11, OUTPUT);
}

void warna(int merah, int hijau, int biru) {
  digitalWrite(9, merah);
  digitalWrite(10, hijau);
  digitalWrite(11, biru);
  delay(1000);
}

void loop() {
  warna(HIGH, LOW, LOW);
  warna(LOW, HIGH, LOW);
  warna(LOW, LOW, HIGH);
}
`,
      parts: [
        part('c1', 'rgb', ['b:j14', 'b:j15', 'b:j16', 'b:j17']),
        wire('g1', 'b:h15', 'ard:GND3', BLACK),
        wire('s1', 'ard:D9', 'b:j8', RED), part('r1', 'resistor', ['b:h8', 'b:h14'], { ohms: 220 }),
        wire('s2', 'ard:D10', 'b:j10', '#2b8a3e'), part('r2', 'resistor', ['b:g10', 'b:g16'], { ohms: 220 }),
        wire('s3', 'ard:D11', 'b:j12', BLUE), part('r3', 'resistor', ['b:f12', 'b:f17'], { ohms: 220 }),
      ],
    },
    check: guard((parts, code, board) => {
      if (!has(parts, 'rgb')) return no('Belum ada LED RGB di papan.');
      const r = run(parts, code, 6000, board);
      if (r.problem) return no(r.problem);
      const alone = (k: number) => r.samples.filter((x) => x.rgb.every((mA, i) => lit(mA) === (i === k))).length;
      const missing = ['merah', 'hijau', 'biru'].filter((_, k) => alone(k) < 8);
      if (missing.length) return no(`Warna ${missing.join(' dan ')} belum tampil sendirian selama sekitar 1 detik.`);
      return ok('LED RGB-mu berganti warna.');
    }),
  },
  {
    id: 'esp32-redup',
    title: 'ESP32: peredup lampu',
    goal: 'Atur terang LED dengan potensiometer memakai ESP32.',
    theory: [
      'ESP32 bekerja pada 3,3 V. Jangan beri 5 V ke pinnya, jadi potensiometer disambung ke 3V3.',
      'analogRead di ESP32 bernilai 0–4095 (12 bit), sedangkan analogWrite tetap 0–255.',
      'GPIO 34, 35, 36, dan 39 hanya bisa dipakai sebagai masukan.',
    ],
    steps: [
      'Pastikan Board yang dipilih ESP32.',
      'Potensiometer: kaki pinggir ke 3V3 dan GND, kaki tengah ke GPIO34.',
      'LED + resistor 220 Ω di GPIO23.',
      'Baca GPIO34, ubah ke 0–255 dengan map(), lalu analogWrite ke GPIO23.',
    ],
    hint: 'analogWrite(23, map(analogRead(34), 0, 4095, 0, 255));',
    usesCode: true,
    board: 'esp32',
    starter: `void setup() {
  pinMode(23, OUTPUT);
  Serial.begin(115200);
}

void loop() {

}
`,
    solution: {
      code: `void setup() {
  pinMode(23, OUTPUT);
  Serial.begin(115200);
}

void loop() {
  int nilai = analogRead(34);
  Serial.println(nilai);
  analogWrite(23, map(nilai, 0, 4095, 0, 255));
  delay(50);
}
`,
      parts: [
        wire('pv', 'ard:3V3', 'r:bp:1', RED), wire('pg', 'ard:GND2', 'r:bn:1', BLACK),
        part('p1', 'pot', ['b:j3', 'b:j4', 'b:j5'], { pos: 0.5 }),
        ...feed('b:h3', 'b:h5', 3, 5), wire('s1', 'ard:D34', 'b:h4', BLUE),
        wire('o1', 'ard:D23', 'b:j12', YELLOW),
        part('r1', 'resistor', ['b:i12', 'b:i16'], { ohms: 220 }),
        part('l1', 'led', ['b:h16', 'b:h17'], { ledColor: 'merah' }),
        wire('o2', 'b:j17', 'ard:GND1', BLACK),
      ],
    },
    check: guard((parts, code, board) => {
      if (board !== 'esp32') return no('Misi ini memakai ESP32. Ganti pilihan Board di daftar alat.');
      if (!has(parts, 'pot') || !has(parts, 'led')) return no('Butuh potensiometer dan LED.');
      const a = run(setProps(parts, 'pot', { pos: 0.1 }), code, 500, board);
      const b = run(setProps(parts, 'pot', { pos: 0.9 }), code, 500, board);
      if (a.problem || b.problem) return no((a.problem || b.problem)!);
      const level = (r: typeof a) => Math.max(0, ...r.samples.at(-1)!.mA.values());
      if (Math.abs(level(a) - level(b)) < 2) return no('Terang LED belum mengikuti putaran potensiometer. Periksa GPIO34, GPIO23, dan map() 0–4095.');
      return ok('Peredup lampu ESP32-mu bekerja.');
    }),
  },
  {
    id: 'lcd-jalan',
    title: 'Teks berjalan di LCD',
    goal: 'Buat tulisan yang bergeser di layar LCD.',
    theory: [
      'LCD menampilkan 16 huruf per baris. Untuk teks panjang, tampilkan potongannya lalu geser sedikit demi sedikit.',
      'Cara lain: lcd.scrollDisplayLeft() menggeser seluruh layar. lcd.createChar() membuat gambar kecil sendiri.',
    ],
    steps: ['LCD: VCC ke 5V, GND ke GND.', 'SDA ke A4, SCL ke A5.', 'Geser teksnya di dalam loop() dengan delay sekitar 300 ms.'],
    hint: 'lcd.setCursor(0, 0); lcd.print("Halo!"); lcd.scrollDisplayLeft(); delay(300);',
    usesCode: true,
    starter: `#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);

void setup() {
  lcd.init();
  lcd.backlight();
}

void loop() {

}
`,
    solution: {
      code: `#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);

byte hati[8] = {B00000, B01010, B11111, B11111, B01110, B00100, B00000, B00000};
String pesan = "                Halo! Selamat belajar elektronika                ";
int posisi = 0;

void setup() {
  lcd.init();
  lcd.backlight();
  lcd.createChar(0, hati);
}

void loop() {
  // teks berjalan: tampilkan 16 huruf, lalu geser satu huruf
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print(pesan.substring(posisi, posisi + 16));
  // animasi hati di baris kedua
  lcd.setCursor(posisi % 16, 1);
  lcd.write(byte(0));
  posisi++;
  if (posisi > pesan.length() - 16) posisi = 0;
  delay(300);
}
`,
      parts: [
        ...powerRails(),
        part('c1', 'lcd', ['b:j17', 'b:j18', 'b:j19', 'b:j20']),
        ...feed('b:h18', 'b:h17', 18, 17), wire('s2', 'ard:A4', 'b:h19', BLUE), wire('s3', 'ard:A5', 'b:h20', '#2b8a3e'),
      ],
    },
    check: guard((parts, code, board) => {
      if (!has(parts, 'lcd')) return no('Butuh layar LCD.');
      const r = run(parts, code, 4000, board);
      if (r.problem) return no(r.problem);
      const frames = r.samples.map((s) => s.screen.split('\n'));
      if (!frames.at(-1)![0]) return no('Layar belum menyala. Periksa daya, SDA/SCL, lcd.init(), dan lcd.backlight().');
      // bergeser: isi baris sama dengan sebelumnya, hanya pindah 1-3 huruf
      const moved = (a = '', b = '') => a !== b && !!a.trim() && !!b.trim()
        && [1, 2, 3].some((k) => b.slice(0, -k) === a.slice(k) || a.slice(0, -k) === b.slice(k));
      const shifts = frames.filter((f, i) => i && (moved(frames[i - 1][0], f[0]) || moved(frames[i - 1][1], f[1]))).length;
      if (shifts < 3) return no('Teksnya belum berjalan. Geser tulisannya sedikit demi sedikit di dalam loop().');
      return ok('Teks berjalanmu bekerja.');
    }),
  },
  {
    id: 'oled-animasi',
    title: 'Teks dan animasi di OLED',
    goal: 'Gambar teks dan benda bergerak di layar OLED 128x64.',
    theory: [
      'OLED 128x64 bisa menggambar titik, garis, kotak, lingkaran, dan teks berbagai ukuran.',
      'Animasi dibuat dengan mengulang: clearDisplay(), gambar di posisi baru, lalu display().',
    ],
    steps: ['OLED: VCC ke 5V, GND ke GND.', 'SDA ke A4, SCL ke A5.', 'Di loop(), ubah posisi gambar sedikit demi sedikit.'],
    hint: 'display.clearDisplay(); display.fillCircle(x, 32, 8, SSD1306_WHITE); display.display(); x += 4;',
    usesCode: true,
    starter: `#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

Adafruit_SSD1306 display(128, 64, &Wire, -1);

void setup() {
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  display.setTextColor(SSD1306_WHITE);
}

void loop() {

}
`,
    solution: {
      code: `#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

Adafruit_SSD1306 display(128, 64, &Wire, -1);

int teks = 128;
int x = 20;
int arah = 4;

void setup() {
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  display.setTextColor(SSD1306_WHITE);
  display.setTextWrap(false);
}

void loop() {
  display.clearDisplay();

  // teks berjalan
  display.setTextSize(2);
  display.setCursor(teks, 4);
  display.print("Halo ElektroLab!");

  // animasi bola memantul
  display.drawRect(0, 28, 128, 36, SSD1306_WHITE);
  display.fillCircle(x, 46, 8, SSD1306_WHITE);
  display.display();

  teks -= 4;
  if (teks < -192) teks = 128;
  x += arah;
  if (x > 116 || x < 12) arah = -arah;
  delay(50);
}
`,
      parts: [
        ...powerRails(),
        part('c1', 'oled', ['b:j17', 'b:j18', 'b:j19', 'b:j20']),
        ...feed('b:h18', 'b:h17', 18, 17), wire('s2', 'ard:A5', 'b:h19', '#2b8a3e'), wire('s3', 'ard:A4', 'b:h20', BLUE),
      ],
    },
    check: guard((parts, code, board) => {
      if (!has(parts, 'oled')) return no('Butuh layar OLED.');
      const r = run(parts, code, 3000, board);
      if (r.problem) return no(r.problem);
      const frames = new Set(r.samples.map((s) => s.oled).filter(Boolean));
      if (!frames.size) return no('Layar OLED masih kosong. Periksa daya, SDA/SCL, display.begin(), dan display.display().');
      if (frames.size < 5) return no('Gambarnya belum bergerak. Ubah posisinya di loop(), lalu panggil display.display().');
      return ok('Animasi OLED-mu bekerja.');
    }),
  },
];
