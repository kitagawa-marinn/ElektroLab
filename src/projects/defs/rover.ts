import { BLACK, BLUE, RED, YELLOW, part, powerRails, wire } from '../build.js';
import type { Project } from '../types.js';

export const rover: Project = {
  id: 'robot-penghindar', title: 'Robot penghindar rintangan', level: 'Lanjut', minutes: 90,
  summary: 'Robot roda dua yang berjalan lurus dan membelok sendiri saat sensor melihat dinding atau benda di depannya.',
  how: [
    'Sensor ultrasonik di depan robot mengukur jarak ke benda terdekat. Jika jaraknya lebih dari 25 cm, kedua motor menyala dan robot melaju lurus.',
    'Jika ada benda kurang dari 25 cm di depan, hanya motor kiri yang menyala sehingga robot berbelok ke kanan, sampai jalan di depannya kosong lagi.',
    'Setiap motor dihidupkan lewat satu transistor, seperti pada projek kipas. Pin D9 mengatur motor kiri dan pin D10 mengatur motor kanan. Daya motor berasal dari baterai 9V, bukan dari Arduino.',
  ],
  tools: ['Laptop atau komputer dengan Arduino IDE', 'Obeng kecil', 'Lem tembak', 'Solder dan timah', 'Gunting atau cutter', 'Penggaris'],
  materials: [
    { name: 'Arduino Uno', qty: 1, use: 'Otak robot' },
    { name: 'Sensor ultrasonik HC-SR04', qty: 1, use: 'Melihat rintangan di depan' },
    { name: 'Motor DC gearbox dengan roda', qty: 2, use: 'Menggerakkan robot (kiri dan kanan)' },
    { name: 'Roda bebas (caster)', qty: 1, use: 'Penyangga roda belakang' },
    { name: 'Rangka atau chassis akrilik', qty: 1, use: 'Dudukan semua bagian' },
    { name: 'Transistor NPN (2N2222 atau BC547)', qty: 2, use: 'Sakelar arus untuk tiap motor' },
    { name: 'Resistor 1 kΩ', qty: 2, use: 'Pembatas arus basis transistor' },
    { name: 'Dioda 1N4007', qty: 2, use: 'Pelindung dari lonjakan arus motor' },
    { name: 'Baterai 9V dengan klip dan sakelar', qty: 1, use: 'Daya motor' },
    { name: 'Papan lubang atau breadboard mini', qty: 1, use: 'Tempat rangkaian transistor' },
    { name: 'Kabel jumper', qty: 14, use: 'Menyambung bagian elektronik' },
    { name: 'Baut, mur, dan spacer', qty: 1, use: 'Memasang Arduino ke rangka' },
  ],
  steps: [
    { title: 'Siapkan arena dan rangka robot', text: 'Buat arena dari kardus atau papan dengan dinding keliling. Letakkan beberapa tabung atau kaleng sebagai rintangan. Siapkan rangka robot berukuran sekitar 15 × 10 cm.' },
    { title: 'Pasang motor, roda, dan roda belakang', text: 'Pasang dua motor gearbox di sisi kiri dan kanan rangka, lalu pasang rodanya. Pasang roda bebas di bagian belakang supaya robot seimbang.' },
    { title: 'Pasang sensor ultrasonik di depan', text: 'Tempelkan sensor di bagian depan rangka menghadap lurus ke depan, tinggi sensor sedikit di atas lantai.' },
    { title: 'Pasang Arduino, papan transistor, dan baterai', text: 'Pasang Arduino dengan baut, lalu letakkan papan kecil berisi dua transistor dan baterai 9V di atas rangka.' },
    { title: 'Sambungkan kabel', text: 'Sensor: VCC ke 5V, TRIG ke D6, ECHO ke D7, GND ke GND. Motor kiri lewat transistor ke D9 dan motor kanan lewat transistor ke D10, masing-masing dengan resistor 1 kΩ pada kaki tengah transistor. Semua GND disatukan, termasuk GND baterai.' },
    { title: 'Unggah program dan uji jalan', text: 'Unggah program dari panel Kode, lalu tekan Jalankan. Robot akan menjelajahi arena sendiri. Perhatikan serial monitor untuk melihat jarak yang dibaca sensor.' },
  ],
  tests: [
    'Tekan Jalankan. Robot melaju lurus karena di depannya kosong.',
    'Saat dekat dinding atau kaleng (kurang dari 25 cm), robot berbelok ke kanan.',
    'Setelah jalan terlihat kosong, robot melaju lurus lagi.',
    'Ubah angka 25 pada kode menjadi 40 supaya robot mulai berbelok lebih awal.',
  ],
  ideas: ['Belok kiri atau kanan secara acak agar tidak terjebak.', 'Tambahkan buzzer yang berbunyi saat berbelok.', 'Mundur sebentar sebelum berbelok.'],
  board: 'uno',
  parts: [
    ...powerRails(),
    part('ultra', 'ultrasonic', ['b:j3', 'b:j4', 'b:j5', 'b:j6'], { distance: 80 }),
    wire('trig', 'ard:D6', 'b:h4', YELLOW), wire('echo', 'ard:D7', 'b:h5', BLUE),
    wire('v3', 'b:h3', 'r:bp:3', RED), wire('g6', 'b:h6', 'r:bn:6', BLACK),
    part('baterai', 'battery', ['r:tp:1', 'r:tn:1']),
    wire('gnd', 'r:tn:3', 'ard:GND3', BLACK),
    // motor kiri
    part('q1', 'transistor', ['b:j15', 'b:j16', 'b:j17']),
    wire('s9', 'ard:D9', 'b:j10', BLUE),
    part('r1', 'resistor', ['b:h10', 'b:h16'], { ohms: 1000 }),
    wire('e1', 'b:h17', 'r:tn:17', BLACK),
    part('mkiri', 'motor', ['r:tp:14', 'b:h15']),
    part('d1', 'diode', ['b:g15', 'r:tp:19']),
    // motor kanan
    part('q2', 'transistor', ['b:j25', 'b:j26', 'b:j27']),
    wire('s10', 'ard:D10', 'b:j20', BLUE),
    part('r2', 'resistor', ['b:h20', 'b:h26'], { ohms: 1000 }),
    wire('e2', 'b:h27', 'r:tn:27', BLACK),
    part('mkanan', 'motor', ['r:tp:24', 'b:h25']),
    part('d2', 'diode', ['b:g25', 'r:tp:29']),
  ],
  code: `const int trig = 6;
const int echo = 7;
const int motorKiri = 9;
const int motorKanan = 10;
const int batas = 25;   // belok bila ada benda lebih dekat dari ini (cm)

void setup() {
  Serial.begin(9600);
  pinMode(trig, OUTPUT);
  pinMode(echo, INPUT);
  pinMode(motorKiri, OUTPUT);
  pinMode(motorKanan, OUTPUT);
}

long jarak() {
  digitalWrite(trig, HIGH);
  delayMicroseconds(10);
  digitalWrite(trig, LOW);
  return pulseIn(echo, HIGH) / 58;
}

void loop() {
  long d = jarak();
  Serial.println(d);
  if (d > batas) {
    digitalWrite(motorKiri, HIGH);    // lurus
    digitalWrite(motorKanan, HIGH);
  } else {
    digitalWrite(motorKiri, HIGH);    // belok kanan
    digitalWrite(motorKanan, LOW);
    delay(400);                       // terus belok sebentar
  }
  delay(60);
}`,
  inputs: [],
  view: { pos: [0, 92, 78], target: [0, 0, 4] },
};
