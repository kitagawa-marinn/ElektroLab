import { BLUE, powerRails, part, wire, RED, BLACK, YELLOW } from '../build.js';
import type { Project } from '../types.js';

export const tanaman: Project = {
  id: 'penyiram-tanaman', title: 'Penyiram tanaman otomatis', level: 'Menengah', minutes: 60,
  summary: 'Pompa air menyiram tanaman di pot sendiri saat tanahnya kering, lalu berhenti saat tanah sudah basah.',
  how: [
    'Sensor kelembapan tanah ditancapkan di pot. Makin kering tanahnya, makin besar angka yang dibaca Arduino di pin A0.',
    'Bila angkanya di atas batas, Arduino mengaktifkan modul relay. Relay menyambungkan baterai ke pompa kecil yang menyedot air dari botol lewat selang ke pot.',
    'Saat tanah sudah cukup basah, relay dimatikan dan pompa berhenti. Relay dipakai karena pin Arduino terlalu lemah untuk menjalankan pompa langsung.',
  ],
  tools: ['Laptop atau komputer dengan Arduino IDE', 'Gunting atau cutter (memotong selang)', 'Obeng kecil (terminal relay dan pompa)', 'Lakban atau kabel ties untuk merapikan kabel', 'Gelas atau botol untuk mengisi air'],
  materials: [
    { name: 'Arduino Uno', qty: 1, use: 'Otak yang membaca sensor dan mengatur relay' },
    { name: 'Modul relay 1 saluran 5V', qty: 1, use: 'Sakelar elektronik untuk menyalakan pompa' },
    { name: 'Pompa air mini 3–6V', qty: 1, use: 'Memindahkan air dari botol ke pot' },
    { name: 'Sensor kelembapan tanah', qty: 1, use: 'Mengukur kadar air di tanah' },
    { name: 'Selang silikon 5 mm, sekitar 60 cm', qty: 1, use: 'Jalur air dari botol ke pompa lalu ke pot' },
    { name: 'Pot kecil berisi tanaman', qty: 1, use: 'Tanaman yang disiram' },
    { name: 'Botol air bekas 1,5 liter', qty: 1, use: 'Tangki air' },
    { name: 'Baterai 9V dengan klip', qty: 1, use: 'Daya untuk pompa (atau 4 baterai AA bila pompa 6V)' },
    { name: 'Kabel jumper', qty: 10, use: 'Menghubungkan sensor, relay, dan Arduino' },
    { name: 'Papan dasar (triplek atau akrilik)', qty: 1, use: 'Alas supaya semua rapi dan stabil' },
    { name: 'Kabel USB A–B', qty: 1, use: 'Memberi daya dan mengunggah program' },
  ],
  steps: [
    { title: 'Siapkan alas, pot, dan tangki', text: 'Letakkan papan dasar di meja. Taruh pot berisi tanaman di sisi kiri dan botol air di belakangnya. Isi botol dengan air bersih.' },
    { title: 'Pasang Arduino, relay, dan baterai', text: 'Tempel Arduino, modul relay, dan klip baterai di papan dasar dengan lakban dua sisi atau baut kecil. Beri jarak dari air supaya listrik tidak basah.' },
    { title: 'Pasang pompa dan selang', text: 'Masukkan ujung selang pertama ke dalam botol sampai dekat dasar. Sambungkan ujung satunya ke pompa. Dari lubang keluar pompa, pasang selang kedua ke atas tanah di pot.' },
    { title: 'Tancapkan sensor tanah', text: 'Tancapkan bilah sensor ke tanah sedalam sekitar 5 cm, dekat akar tapi tidak menyentuhnya. Sambungkan VCC ke 5V, GND ke GND, dan AO ke pin A0 Arduino.' },
    { title: 'Sambungkan relay dan pompa', text: 'Relay: VCC ke 5V, GND ke GND, IN ke pin D7. Kabel positif baterai ke COM relay. NO relay ke kabel pompa pertama, dan kabel pompa kedua ke kutub negatif baterai.' },
    { title: 'Unggah program dan uji', text: 'Hubungkan Arduino ke komputer lewat USB. Program sudah terisi di panel Kode. Tekan Jalankan, lalu atur kadar air tanah dengan penggeser di bawah layar.' },
  ],
  tests: [
    'Tekan Jalankan. Tanah awalnya kering, jadi relay berbunyi klik dan pompa menyala. Air mengalir ke pot dan tanah makin basah.',
    'Setelah tanah cukup basah, pompa berhenti sendiri.',
    'Geser "Air di tanah" ke rendah untuk memaksa pompa menyala lagi.',
    'Ubah angka 700 pada kode menjadi 500 agar tanaman disiram lebih awal.',
  ],
  ideas: ['Tambahkan layar LCD yang menampilkan kelembapan tanah.', 'Tambahkan buzzer yang berbunyi saat air di botol habis.', 'Siram hanya pagi hari dengan modul jam RTC.'],
  board: 'uno',
  parts: [
    ...powerRails(),
    part('tanah', 'soil', ['b:j3', 'b:j4', 'b:j5'], { moisture: 0.2 }),
    wire('v3', 'b:h3', 'r:bp:3', RED), wire('g4', 'b:h4', 'r:bn:4', BLACK), wire('a0', 'ard:A0', 'b:h5', BLUE),
    part('relay', 'relay', ['b:j20', 'b:j21', 'b:j22', 'b:j23', 'b:j24', 'b:j25']),
    wire('v20', 'b:h20', 'r:bp:20', RED), wire('g21', 'b:h21', 'r:bn:21', BLACK), wire('in', 'ard:D7', 'b:h22', YELLOW),
    part('baterai', 'battery', ['r:tp:1', 'r:tn:1']),
    wire('com', 'b:h23', 'r:tp:23', RED),
    part('pompa', 'motor', ['b:g24', 'r:tn:26']),
  ],
  code: `const int sensor = A0;
const int relay = 7;
const int kering = 700;

void setup() {
  pinMode(relay, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int tanah = analogRead(sensor);
  Serial.println(tanah);
  if (tanah > kering) {
    digitalWrite(relay, HIGH);
  } else {
    digitalWrite(relay, LOW);
  }
  delay(500);
}`,
  inputs: [{ part: 'tanah', prop: 'moisture', label: 'Air di tanah', min: 0, max: 1, step: 0.01, unit: '%', scale: 100 }],
  view: { pos: [12, 46, 66], target: [-2, 6, -2] },
};
