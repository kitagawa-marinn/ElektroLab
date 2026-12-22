import { BLACK, BLUE, RED, YELLOW, part, powerRails, wire } from '../build.js';
import type { Project } from '../types.js';

export const kipas: Project = {
  id: 'kipas-otomatis', title: 'Kipas pendingin otomatis', level: 'Menengah', minutes: 60,
  summary: 'Kipas meja yang menyala sendiri saat suhu ruangan di atas 30 °C dan mati saat sudah sejuk.',
  how: [
    'Sensor DHT11 membaca suhu ruangan. Bila suhunya di atas batas 30 °C, Arduino menyalakan pin D9.',
    'Pin Arduino hanya kuat mengalirkan arus kecil, sedangkan motor kipas butuh arus lebih besar. Karena itu pin D9 hanya mengatur transistor, dan transistor yang membuka jalur arus besar dari baterai 9V ke motor.',
    'Dioda dipasang paralel dengan motor untuk menyerap lonjakan listrik saat motor dimatikan, supaya transistor tidak rusak. Saat kipas berputar, suhu ruangan perlahan turun sampai kipas mati lagi.',
  ],
  tools: ['Laptop atau komputer dengan Arduino IDE', 'Solder dan timah (atau breadboard kecil tanpa solder)', 'Penjepit atau gunting kecil', 'Lem tembak', 'Multimeter (opsional, mengecek tegangan baterai)'],
  materials: [
    { name: 'Arduino Uno', qty: 1, use: 'Membaca suhu dan mengatur kipas' },
    { name: 'Sensor suhu dan kelembapan DHT11', qty: 1, use: 'Mengukur suhu ruangan' },
    { name: 'Motor DC kecil 3–9V', qty: 1, use: 'Memutar baling-baling' },
    { name: 'Baling-baling plastik untuk motor DC', qty: 1, use: 'Mengalirkan angin' },
    { name: 'Transistor NPN (2N2222 atau BC547)', qty: 1, use: 'Sakelar arus motor' },
    { name: 'Resistor 1 kΩ', qty: 1, use: 'Membatasi arus ke kaki basis transistor' },
    { name: 'Dioda 1N4007', qty: 1, use: 'Melindungi transistor dari lonjakan arus motor' },
    { name: 'Baterai 9V dengan klip', qty: 1, use: 'Daya motor' },
    { name: 'Papan lubang kecil atau breadboard mini', qty: 1, use: 'Tempat transistor, resistor, dan dioda' },
    { name: 'Kabel jumper', qty: 8, use: 'Menyambung semua bagian' },
    { name: 'Pipa atau kayu untuk tiang kipas dan alas', qty: 1, use: 'Rangka kipas' },
    { name: 'Kabel USB A–B', qty: 1, use: 'Daya Arduino dan unggah program' },
  ],
  steps: [
    { title: 'Buat alas dan tiang kipas', text: 'Pasang tiang tegak di alas papan. Kipas akan menghadap ke arah kamu dan sensor suhu diletakkan di dekatnya.' },
    { title: 'Pasang motor dan baling-baling', text: 'Rekatkan motor DC di ujung atas tiang dengan poros menghadap depan. Pasang baling-baling di poros, lalu pasang pelindung kawat bila ada.' },
    { title: 'Pasang sensor DHT11', text: 'Taruh sensor di dekat kipas agar mengukur udara yang sama. Sambungkan VCC ke 5V, DATA ke pin D2, GND ke GND Arduino.' },
    { title: 'Letakkan Arduino, papan transistor, dan baterai', text: 'Taruh Arduino, papan kecil berisi transistor, resistor, dan dioda, serta baterai 9V di alas.' },
    { title: 'Sambungkan kabel', text: 'Pin D9 lewat resistor 1 kΩ ke kaki tengah (basis) transistor. Kaki bawah (emitor) ke GND baterai dan GND Arduino. Kaki atas (kolektor) ke salah satu kabel motor, kabel motor lainnya ke kutub + baterai. Dioda dipasang paralel motor dengan kaki bergaris menuju +.' },
    { title: 'Unggah program dan uji', text: 'Sambungkan USB ke komputer. Program sudah terisi di panel Kode. Tekan Jalankan, lalu geser Suhu ruangan di bawah layar.' },
  ],
  tests: [
    'Tekan Jalankan. Suhu awal 33 °C, jadi kipas berputar dan suhu turun pelan.',
    'Saat suhu turun sampai 30 °C, kipas mati. Lalu suhu naik pelan dan kipas menyala lagi.',
    'Geser Suhu ruangan ke 20 °C. Kipas langsung berhenti.',
    'Ubah angka 30 pada kode menjadi 28 supaya kipas menyala lebih cepat.',
  ],
  ideas: ['Atur kecepatan kipas sesuai suhu memakai analogWrite.', 'Tampilkan suhu di layar LCD.', 'Tambahkan LED merah yang menyala saat kipas bekerja.'],
  board: 'uno',
  parts: [
    ...powerRails(),
    part('dht', 'dht', ['b:j3', 'b:j4', 'b:j5'], { temperature: 33, humidity: 60 }),
    wire('s1', 'ard:D2', 'b:h4', YELLOW), wire('v3', 'b:h3', 'r:bp:3', RED), wire('g5', 'b:h5', 'r:bn:5', BLACK),
    part('baterai', 'battery', ['r:tp:1', 'r:tn:1']),
    wire('gnd', 'r:tn:3', 'ard:GND3', BLACK),
    part('q1', 'transistor', ['b:j15', 'b:j16', 'b:j17']),
    wire('sd9', 'ard:D9', 'b:j10', BLUE),
    part('r1', 'resistor', ['b:h10', 'b:h16'], { ohms: 1000 }),
    wire('em', 'b:h17', 'r:tn:17', BLACK),
    part('motor', 'motor', ['r:tp:14', 'b:h15']),
    part('dioda', 'diode', ['b:g15', 'r:tp:19']),
  ],
  code: `#include <DHT.h>

DHT dht(2, DHT11);
const int kipas = 9;
const int batas = 30;   // kipas menyala bila suhu di atas ini (°C)

void setup() {
  dht.begin();
  pinMode(kipas, OUTPUT);
}

void loop() {
  float suhu = dht.readTemperature();
  if (suhu > batas) {
    digitalWrite(kipas, HIGH);   // kipas menyala
  } else {
    digitalWrite(kipas, LOW);    // kipas mati
  }
  delay(500);
}`,
  inputs: [{ part: 'dht', prop: 'temperature', label: 'Suhu ruangan', min: 0, max: 50, step: 1, unit: '°C' }],
  view: { pos: [10, 40, 76], target: [2, 9, 0] },
};
