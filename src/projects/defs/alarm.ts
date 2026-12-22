import { BLACK, BLUE, RED, YELLOW, part, wire } from '../build.js';
import type { Project } from '../types.js';

export const alarm: Project = {
  id: 'alarm-lemari', title: 'Alarm lemari rahasia', level: 'Pemula', minutes: 35,
  summary: 'Alarm yang berbunyi ketika pintu lemari dibuka dan cahaya masuk ke bagian dalamnya yang gelap.',
  how: [
    'LDR (Light Dependent Resistor) adalah resistor yang hambatannya berubah menurut cahaya: makin terang, makin kecil hambatannya. Bersama resistor 10 kΩ, LDR membentuk pembagi tegangan yang dibaca pin A0.',
    'Di dalam lemari yang tertutup gelap, nilai A0 kecil. Saat pintu dibuka dan cahaya masuk, nilai A0 naik melewati batas 500, lalu Arduino membunyikan buzzer di pin D8.',
    'Batas 500 bisa kamu ubah. Lihat nilai A0 di Serial Monitor saat pintu tertutup dan terbuka untuk menentukan batas yang cocok di ruanganmu.',
  ],
  tools: ['Laptop atau komputer dengan Arduino IDE', 'Gunting atau cutter', 'Lem tembak atau lakban', 'Penggaris'],
  materials: [
    { name: 'Arduino Uno', qty: 1, use: 'Membaca LDR dan membunyikan buzzer' },
    { name: 'LDR (fotoresistor)', qty: 1, use: 'Mendeteksi cahaya di dalam lemari' },
    { name: 'Resistor 10 kΩ', qty: 1, use: 'Pasangan LDR sebagai pembagi tegangan' },
    { name: 'Buzzer aktif atau pasif', qty: 1, use: 'Bunyi alarm' },
    { name: 'Breadboard mini', qty: 1, use: 'Tempat resistor dan sambungan' },
    { name: 'Kabel jumper', qty: 6, use: 'Menyambung komponen' },
    { name: 'Kotak kardus atau kotak kayu kecil dengan pintu', qty: 1, use: 'Lemari atau brankas mini' },
    { name: 'Kabel USB A–B', qty: 1, use: 'Daya dan unggah program' },
  ],
  steps: [
    { title: 'Siapkan lemari', text: 'Siapkan kotak berpintu sebagai lemari. Bagian dalamnya harus gelap saat pintu tertutup, jadi tutup celah-celah cahaya dengan lakban hitam.' },
    { title: 'Pasang pintu', text: 'Pasang pintu di sisi kiri dengan engsel atau lakban. Saat pintu dibuka, cahaya ruangan harus bisa masuk ke dalam lemari.' },
    { title: 'Pasang LDR di dalam lemari', text: 'Tempelkan LDR di dinding atas bagian dalam lemari menghadap ke arah pintu. Kedua kakinya dipanjangkan dengan kabel keluar lewat celah kecil.' },
    { title: 'Letakkan Arduino, buzzer, dan resistor', text: 'Letakkan Arduino, breadboard mini, dan buzzer di samping lemari. Pasang resistor 10 kΩ di breadboard.' },
    { title: 'Sambungkan kabel', text: 'Satu kaki LDR ke 5V. Kaki LDR yang lain ke pin A0 dan ke satu ujung resistor 10 kΩ. Ujung lain resistor ke GND. Buzzer: kaki (+) ke pin D8, kaki (−) ke GND.' },
    { title: 'Unggah program dan uji', text: 'Sambungkan USB ke komputer. Tekan Jalankan, lalu geser Cahaya yang masuk untuk membuka dan menutup pintu.' },
  ],
  tests: [
    'Tekan Jalankan. Pintu tertutup, cahaya hanya 5%, buzzer diam.',
    'Geser Cahaya yang masuk ke kanan. Pintu terbuka dan buzzer berbunyi.',
    'Geser kembali ke kiri. Pintu menutup dan buzzer berhenti.',
    'Ubah batas 500 menjadi 800 supaya alarm hanya berbunyi di cahaya yang lebih terang.',
  ],
  ideas: ['Tambahkan LED merah yang berkedip bersama alarm.', 'Buat alarm yang tetap berbunyi sampai tombol reset ditekan.', 'Tampilkan jumlah pintu dibuka di layar LCD.'],
  board: 'uno',
  parts: [
    wire('w1', 'ard:5V', 'b:a5', RED),
    part('ldr', 'ldr', ['b:b5', 'b:b9'], { light: 0.05 }),
    part('r1', 'resistor', ['b:c9', 'b:c13'], { ohms: 10000 }),
    wire('w2', 'b:a13', 'ard:GND1', BLACK),
    wire('w3', 'b:a9', 'ard:A0', BLUE),
    wire('w4', 'ard:D8', 'b:j20', YELLOW),
    part('z1', 'buzzer', ['b:h20', 'b:h23']),
    wire('w5', 'b:j23', 'ard:GND3', BLACK),
  ],
  code: `const int buzzer = 8;
const int batas = 500;   // di atas ini berarti ada cahaya masuk

void setup() {
  pinMode(buzzer, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int cahaya = analogRead(A0);
  Serial.println(cahaya);
  if (cahaya > batas) {
    tone(buzzer, 1000);   // alarm berbunyi
  } else {
    noTone(buzzer);       // diam
  }
  delay(200);
}`,
  inputs: [{ part: 'ldr', prop: 'light', label: 'Cahaya yang masuk', min: 0.05, max: 1, step: 0.05, unit: '%', scale: 100 }],
  view: { pos: [6, 36, 78], target: [2, 10, 0] },
};
