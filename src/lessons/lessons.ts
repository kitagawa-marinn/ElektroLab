import { Machine } from '../arduino/machine.js';
import { SketchError } from '../arduino/lexer.js';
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
  solution: { parts: Part[]; code: string };
  check?: (parts: Part[], code: string) => CheckResult;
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

interface Sample { t: number; mA: Map<string, number>; buzzer: boolean; angles: number[]; screen: string }

/** Menjalankan rangkaian tanpa tampilan, dipakai untuk menilai jawaban. */
export function simulate(parts: Part[], code: string, ms: number, every = 50) {
  const m = new Machine(parts, code);
  const samples: Sample[] = [];
  for (let t = every; t <= ms; t += every) {
    m.step(every);
    const sol = m.solution();
    const mA = new Map<string, number>();
    let buzzer = false;
    for (const p of parts) {
      const r = sol.parts.get(p.id);
      if (p.type === 'led') mA.set(p.id, (r?.i ?? 0) * 1000);
      if (p.type === 'buzzer' && (r?.v ?? 0) > 1.5) buzzer = true;
    }
    const angles = [...m.angles.values()];
    const screen = [...m.screens().values()].flatMap((s) => (s.backlight ? s.lines : [])).join('\n');
    samples.push({ t, mA, buzzer, angles, screen });
    if (m.error) break;
  }
  return { samples, burned: m.burned, error: m.error, warnings: m.solution().warnings };
}

const setProps = (parts: Part[], type: PartType, props: PartProps) =>
  parts.map((p) => (p.type === type ? { ...p, props: { ...p.props, ...props } } : p));

const lit = (mA: number) => mA >= 1;
const has = (parts: Part[], type: PartType) => parts.some((p) => p.type === type);

/** Jalankan dan tolak lebih awal bila ada error, korsleting, atau LED putus. */
function run(parts: Part[], code: string, ms: number) {
  const res = simulate(parts, code, ms);
  let problem: string | null = null;
  if (res.error) problem = `Kode error di baris ${res.error.line}: ${res.error.message}`;
  else if (res.burned.size) problem = 'Ada LED yang putus karena arusnya terlalu besar. Pasang resistor secara seri.';
  else if (res.warnings.length) problem = res.warnings[0];
  return { ...res, problem };
}

const guard = (fn: (parts: Part[], code: string) => CheckResult) => (parts: Part[], code: string) => {
  try {
    return fn(parts, code);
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
function sensorLamp(parts: Part[], code: string, type: PartType, on: PartProps, off: PartProps, praise: string): CheckResult {
  const a = run(setProps(parts, type, on), code, 800);
  const b = run(setProps(parts, type, off), code, 800);
  if (a.problem || b.problem) return no((a.problem || b.problem)!);
  const anyLit = (r: typeof a) => [...r.samples.at(-1)!.mA.values()].some(lit);
  if (!anyLit(a)) return no('LED belum menyala saat seharusnya menyala.');
  if (anyLit(b)) return no('LED masih menyala saat seharusnya mati.');
  if (anyLit(run(setProps(parts, type, on), EMPTY_SKETCH, 200))) return no('LED menyala tanpa program. Biarkan Arduino yang mengatur LED.');
  return ok(praise);
}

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
    steps: ['Pilih komponen di bilah bawah.', 'Klik lubang untuk memasang kaki komponen.', 'Tekan Jalankan untuk memberi daya.'],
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
    check: guard((parts) => {
      if (!has(parts, 'led')) return no('Belum ada LED di papan.');
      if (!has(parts, 'resistor')) return no('Pasang resistor supaya arus LED terbatas.');
      const r = run(parts, EMPTY_SKETCH, 200);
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
    check: guard((parts) => {
      if (!has(parts, 'button') || !has(parts, 'led')) return no('Butuh satu tombol dan satu LED.');
      const off = run(setProps(parts, 'button', { pressed: false }), EMPTY_SKETCH, 200);
      const on = run(setProps(parts, 'button', { pressed: true }), EMPTY_SKETCH, 200);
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
    check: guard((parts, code) => {
      if (!has(parts, 'led')) return no('Pasang LED di breadboard.');
      const r = run(parts, code, 7000);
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
    check: guard((parts, code) => {
      const leds = parts.filter((p) => p.type === 'led');
      const colors = ['merah', 'kuning', 'hijau'];
      if (!colors.every((c) => leds.some((l) => (l.props.ledColor ?? 'merah') === c)))
        return no('Butuh LED merah, kuning, dan hijau.');
      const r = run(parts, code, 20000);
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
    check: guard((parts, code) => {
      if (!has(parts, 'button') || !has(parts, 'led')) return no('Butuh tombol dan LED.');
      const pressed = setProps(parts, 'button', { pressed: true });
      const off = run(setProps(parts, 'button', { pressed: false }), code, 500);
      const on = run(pressed, code, 500);
      if (off.problem || on.problem) return no((off.problem || on.problem)!);
      const anyLit = (r: typeof on) => [...r.samples.at(-1)!.mA.values()].some(lit);
      if (anyLit(off)) return no('LED menyala padahal tombol dilepas.');
      if (!anyLit(on)) return no('LED tidak menyala saat tombol ditekan.');
      if (anyLit(run(pressed, EMPTY_SKETCH, 200))) return no('LED menyala tanpa program. Biarkan Arduino yang mengatur LED.');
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
    check: guard((parts, code) => {
      if (!has(parts, 'pot') || !has(parts, 'led')) return no('Butuh potensiometer dan LED.');
      const levels: number[] = [];
      for (const pos of [0.05, 0.5, 0.95]) {
        const r = run(setProps(parts, 'pot', { pos }), code, 500);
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
    check: guard((parts, code) => {
      if (!has(parts, 'ldr') || !has(parts, 'buzzer')) return no('Butuh LDR dan buzzer.');
      const bright = run(setProps(parts, 'ldr', { light: 0.9 }), code, 1000);
      const dark = run(setProps(parts, 'ldr', { light: 0.05 }), code, 1000);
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
    steps: ['Ambil servo dari tombol Sensor & modul.', 'SIG ke D9, VCC ke 5V, GND ke GND. Jalur + dan − memudahkan pembagian daya.', 'Tulis kode, beri jeda di tiap sudut.'],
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
    check: guard((parts, code) => {
      if (!has(parts, 'servo')) return no('Pasang servo di breadboard.');
      const r = run(parts, code, 7000);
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
    check: guard((parts, code) => {
      if (!has(parts, 'servo') || !has(parts, 'ultrasonic')) return no('Butuh servo dan sensor ultrasonik.');
      const near = run(setProps(parts, 'ultrasonic', { distance: 10 }), code, 1500);
      const far = run(setProps(parts, 'ultrasonic', { distance: 100 }), code, 1500);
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
    check: guard((parts, code) => {
      if (!has(parts, 'lcd') || !has(parts, 'dht')) return no('Butuh LCD dan sensor DHT11.');
      for (const temperature of [24, 31]) {
        const r = run(setProps(parts, 'dht', { temperature, humidity: 55 }), code, 2500);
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
    check: guard((parts, code) => {
      if (!has(parts, 'pir') || !has(parts, 'led')) return no('Butuh sensor PIR dan LED.');
      return sensorLamp(parts, code, 'pir', { motion: true }, { motion: false }, 'Lampu gerakmu bekerja.');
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
    check: guard((parts, code) => {
      if (!has(parts, 'soil') || !has(parts, 'led')) return no('Butuh sensor kelembapan tanah dan LED.');
      return sensorLamp(parts, code, 'soil', { moisture: 0.1 }, { moisture: 0.9 }, 'Peringatan tanamanmu bekerja.');
    }),
  },
];
