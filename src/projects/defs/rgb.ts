import { BLACK, BLUE, RED, YELLOW, part, powerRails, wire } from '../build.js';
import type { Project } from '../types.js';

export const rgb: Project = {
  id: 'lampu-rgb', title: 'Lampu hias warna-warni RGB', level: 'Pemula', minutes: 40,
  summary: 'Lampu meja bola yang warnanya bisa kamu campur sendiri dengan tiga knob: merah, hijau, dan biru.',
  how: [
    'LED RGB berisi tiga LED sekaligus dalam satu kubah: merah (R), hijau (G), dan biru (B). Jika ketiganya menyala dengan terang berbeda, warnanya bercampur, misalnya merah + hijau menjadi kuning, dan merah + biru menjadi ungu.',
    'Tiap warna diatur satu potensiometer (knob) yang dibaca pin A0, A1, dan A2. Nilainya 0–1023 dibagi 4 menjadi 0–255, lalu dikirim ke pin D9, D10, D11 lewat analogWrite() untuk mengatur terang tiap warna (PWM).',
    'Setiap kaki warna dipasangi resistor 220 Ω agar LED tidak kelebihan arus. Kaki GND dipakai bersama.',
  ],
  tools: ['Laptop atau komputer dengan Arduino IDE', 'Gunting atau cutter', 'Lem tembak', 'Penggaris'],
  materials: [
    { name: 'Arduino Uno', qty: 1, use: 'Mengatur terang tiap warna' },
    { name: 'LED RGB common cathode', qty: 1, use: 'Sumber cahaya tiga warna' },
    { name: 'Potensiometer 10 kΩ', qty: 3, use: 'Knob merah, hijau, dan biru' },
    { name: 'Resistor 220 Ω', qty: 3, use: 'Membatasi arus tiap warna' },
    { name: 'Breadboard mini', qty: 1, use: 'Tempat rangkaian' },
    { name: 'Kabel jumper', qty: 14, use: 'Menyambung komponen' },
    { name: 'Bola plastik buram atau lampion kertas', qty: 1, use: 'Penyebar cahaya' },
    { name: 'Kotak kecil untuk tiga knob', qty: 1, use: 'Panel kontrol' },
    { name: 'Kabel USB A–B', qty: 1, use: 'Daya dan unggah program' },
  ],
  steps: [
    { title: 'Buat alas dan tiang lampu', text: 'Siapkan alas papan dan tegakkan tiang lampu pendek dari pipa atau gulungan kardus di atasnya.' },
    { title: 'Pasang LED RGB dan bola penyebar cahaya', text: 'Pasang LED RGB di ujung tiang menghadap ke atas, lalu tutup dengan bola plastik buram supaya cahaya tersebar lembut.' },
    { title: 'Pasang panel tiga knob', text: 'Pasang tiga potensiometer pada kotak kecil: merah, hijau, dan biru berurutan dari kiri ke kanan.' },
    { title: 'Letakkan Arduino', text: 'Taruh Arduino dan breadboard di samping panel knob.' },
    { title: 'Sambungkan kabel', text: 'Setiap potensiometer: kaki kiri ke GND, kaki kanan ke 5V, kaki tengah ke A0 (merah), A1 (hijau), atau A2 (biru). LED RGB: R lewat resistor ke D9, G ke D10, B ke D11, dan GND ke GND.' },
    { title: 'Unggah program dan uji', text: 'Sambungkan USB ke komputer. Tekan Jalankan, lalu geser Merah, Hijau, dan Biru di bawah layar untuk mencampur warna.' },
  ],
  tests: [
    'Tekan Jalankan. Lampu menyala dengan warna campuran bawaan.',
    'Naikkan Merah dan Hijau ke maksimum, Biru ke 0. Lampu menjadi kuning.',
    'Naikkan Merah dan Biru saja. Lampu menjadi ungu.',
    'Turunkan semua ke 0. Lampu mati.',
  ],
  ideas: ['Buat lampu yang berganti warna otomatis tanpa knob.', 'Tambahkan tombol untuk menyimpan warna favorit.', 'Tambahkan sensor suara agar warna berubah mengikuti musik.'],
  board: 'uno',
  parts: [
    ...powerRails(),
    part('potr', 'pot', ['b:j3', 'b:j4', 'b:j5'], { pos: 0.8 }),
    wire('g3', 'b:h3', 'r:bn:3', BLACK), wire('v5', 'b:h5', 'r:bp:5', RED), wire('a0', 'ard:A0', 'b:h4', BLUE),
    part('potg', 'pot', ['b:j8', 'b:j9', 'b:j10'], { pos: 0.3 }),
    wire('g8', 'b:h8', 'r:bn:8', BLACK), wire('v10', 'b:h10', 'r:bp:10', RED), wire('a1', 'ard:A1', 'b:h9', BLUE),
    part('potb', 'pot', ['b:j13', 'b:j14', 'b:j15'], { pos: 0.6 }),
    wire('g13', 'b:h13', 'r:bn:13', BLACK), wire('v15', 'b:h15', 'r:bp:15', RED), wire('a2', 'ard:A2', 'b:h14', BLUE),
    part('led', 'rgb', ['b:j24', 'b:j25', 'b:j26', 'b:j27']),
    wire('gnd', 'b:h25', 'ard:GND3', BLACK),
    wire('s9', 'ard:D9', 'b:j18', RED), part('rr', 'resistor', ['b:h18', 'b:h24'], { ohms: 220 }),
    wire('s10', 'ard:D10', 'b:j20', YELLOW), part('rg', 'resistor', ['b:g20', 'b:g26'], { ohms: 220 }),
    wire('s11', 'ard:D11', 'b:j22', BLUE), part('rb', 'resistor', ['b:f22', 'b:f27'], { ohms: 220 }),
  ],
  code: `const int merah = 9;
const int hijau = 10;
const int biru = 11;

void setup() {
  pinMode(merah, OUTPUT);
  pinMode(hijau, OUTPUT);
  pinMode(biru, OUTPUT);
}

void loop() {
  // analogRead 0-1023, analogWrite 0-255, jadi dibagi 4
  analogWrite(merah, analogRead(A0) / 4);
  analogWrite(hijau, analogRead(A1) / 4);
  analogWrite(biru, analogRead(A2) / 4);
  delay(20);
}`,
  inputs: [
    { part: 'potr', prop: 'pos', label: 'Merah', min: 0, max: 1, step: 0.05, unit: '%', scale: 100 },
    { part: 'potg', prop: 'pos', label: 'Hijau', min: 0, max: 1, step: 0.05, unit: '%', scale: 100 },
    { part: 'potb', prop: 'pos', label: 'Biru', min: 0, max: 1, step: 0.05, unit: '%', scale: 100 },
  ],
  view: { pos: [0, 36, 62], target: [0, 10, 0] },
};
