import { BLACK, BLUE, RED, YELLOW, part, powerRails, wire } from '../build.js';
import type { Project } from '../types.js';

export const lorong: Project = {
  id: 'lampu-lorong', title: 'Lampu lorong sensor gerak', level: 'Pemula', minutes: 30,
  summary: 'Lampu dinding yang menyala sendiri saat ada orang lewat di lorong dan mati saat sepi.',
  how: [
    'Sensor PIR (Passive Infrared) merasakan perubahan panas inframerah dari tubuh manusia yang bergerak. Saat ada gerakan, pin OUT-nya menjadi HIGH.',
    'Arduino membaca pin D2. Bila HIGH (ada orang), program menyalakan LED di pin D8 lewat resistor 220 Ω. Bila LOW (sepi), LED dimatikan.',
    'Pada rumah sungguhan, LED diganti lampu rumah lewat modul relay, tetapi cara kerja programnya sama persis.',
  ],
  tools: ['Laptop atau komputer dengan Arduino IDE', 'Obeng kecil', 'Lem tembak atau lakban dua sisi', 'Penggaris'],
  materials: [
    { name: 'Arduino Uno', qty: 1, use: 'Membaca sensor dan menyalakan lampu' },
    { name: 'Sensor gerak PIR HC-SR501', qty: 1, use: 'Mendeteksi orang lewat' },
    { name: 'LED putih atau kuning 5 mm', qty: 1, use: 'Lampu lorong' },
    { name: 'Resistor 220 Ω', qty: 1, use: 'Membatasi arus LED' },
    { name: 'Breadboard mini', qty: 1, use: 'Tempat resistor dan LED' },
    { name: 'Kabel jumper', qty: 7, use: 'Menyambung komponen' },
    { name: 'Papan atau kardus sebagai dinding lorong', qty: 1, use: 'Tempat memasang sensor dan lampu' },
    { name: 'Kabel USB A–B', qty: 1, use: 'Daya dan unggah program' },
  ],
  steps: [
    { title: 'Siapkan lorong dan dinding', text: 'Siapkan alas panjang sebagai lantai lorong dan papan tegak sebagai dinding di sisi belakangnya.' },
    { title: 'Pasang sensor PIR di dinding', text: 'Tempelkan PIR setinggi sekitar 14 cm dari lantai dengan kubah putihnya menghadap lorong. Beri jarak dari lampu agar panas lampu tidak terbaca.' },
    { title: 'Pasang lampu dinding', text: 'Pasang LED di bagian atas dinding, dekat tengah lorong, sebagai lampu lorong. Beri cangkang kecil dari plastik bening bila ada.' },
    { title: 'Letakkan Arduino dan breadboard', text: 'Taruh Arduino di bawah dinding. Pasang resistor 220 Ω pada kaki LED di breadboard mini.' },
    { title: 'Sambungkan kabel', text: 'PIR: VCC ke 5V, GND ke GND, OUT ke pin D2. LED: kaki panjang (+) lewat resistor ke pin D8 dan kaki pendek (−) ke GND.' },
    { title: 'Unggah program dan uji', text: 'Sambungkan USB ke komputer. Tekan Jalankan, lalu centang Ada orang di bawah layar untuk meniru orang yang lewat.' },
  ],
  tests: [
    'Tekan Jalankan. Lorong sepi, jadi lampu mati.',
    'Centang Ada orang. Orang berjalan mendekat dan lampu menyala.',
    'Hilangkan centang. Orang pergi dan lampu mati.',
    'Tambahkan delay(3000) setelah menyalakan LED agar lampu tidak langsung mati.',
  ],
  ideas: ['Tambahkan LDR agar lampu hanya menyala saat gelap.', 'Ganti LED dengan relay untuk menyalakan lampu rumah.', 'Tambahkan buzzer sebagai bel pintu.'],
  board: 'uno',
  parts: [
    ...powerRails(),
    part('pir', 'pir', ['b:j3', 'b:j4', 'b:j5'], { motion: false }),
    wire('s1', 'ard:D2', 'b:h4', BLUE),
    wire('v3', 'b:h3', 'r:bp:3', RED), wire('g5', 'b:h5', 'r:bn:5', BLACK),
    wire('o1', 'ard:D8', 'b:j12', YELLOW),
    part('r1', 'resistor', ['b:i12', 'b:i16'], { ohms: 220 }),
    part('l1', 'led', ['b:h16', 'b:h17'], { ledColor: 'kuning' }),
    wire('o2', 'b:j17', 'ard:GND3', BLACK),
  ],
  code: `const int pir = 2;
const int lampu = 8;

void setup() {
  pinMode(pir, INPUT);
  pinMode(lampu, OUTPUT);
}

void loop() {
  if (digitalRead(pir) == HIGH) {
    digitalWrite(lampu, HIGH);   // ada orang: lampu menyala
  } else {
    digitalWrite(lampu, LOW);    // sepi: lampu mati
  }
  delay(100);
}`,
  inputs: [{ part: 'pir', prop: 'motion', label: 'Ada orang', min: 0, max: 1, step: 1, unit: '', toggle: true }],
  view: { pos: [0, 30, 68], target: [0, 10, -2] },
};
