import { BLACK, BLUE, RED, YELLOW, part, wire } from '../build.js';
import type { Project } from '../types.js';

export const palang: Project = {
  id: 'palang-parkir', title: 'Palang parkir otomatis', level: 'Menengah', minutes: 50,
  summary: 'Palang gerbang parkir terangkat sendiri saat ada mobil mendekat dalam jarak 20 cm.',
  how: [
    'Sensor ultrasonik HC-SR04 mengirim bunyi yang tidak terdengar telinga, lalu mengukur berapa lama pantulannya kembali. Dari waktu itu Arduino menghitung jarak benda di depan sensor dalam sentimeter.',
    'Bila jarak kurang dari 20 cm, program memerintahkan motor servo berputar ke 90° sehingga palang terangkat. Bila tidak ada benda dekat, servo kembali ke 0° dan palang menutup.',
    'Servo menerima sinyal lewat satu kabel (pin D9). Sensor memakai dua kabel sinyal: TRIG (pin D6) untuk memicu bunyi dan ECHO (pin D7) untuk membaca pantulan.',
  ],
  tools: ['Laptop atau komputer dengan Arduino IDE', 'Penggaris (mengukur jarak sensor)', 'Lem tembak atau lakban dua sisi', 'Gunting atau cutter (memotong kardus dan lengan palang)'],
  materials: [
    { name: 'Arduino Uno', qty: 1, use: 'Membaca sensor dan menggerakkan servo' },
    { name: 'Sensor ultrasonik HC-SR04', qty: 1, use: 'Mengukur jarak mobil' },
    { name: 'Motor servo SG90', qty: 1, use: 'Mengangkat dan menurunkan palang' },
    { name: 'Kabel jumper male–female', qty: 7, use: 'Menghubungkan sensor dan servo ke Arduino' },
    { name: 'Kardus tebal atau kayu untuk tiang', qty: 1, use: 'Rumah servo dan dudukan sensor' },
    { name: 'Stik kayu atau sedotan panjang 30 cm, dicat merah putih', qty: 1, use: 'Lengan palang' },
    { name: 'Mobil mainan kecil', qty: 1, use: 'Untuk menguji gerbang' },
    { name: 'Kabel USB A–B', qty: 1, use: 'Daya dan unggah program' },
  ],
  steps: [
    { title: 'Siapkan jalan dan mobil mainan', text: 'Letakkan alas atau jalan dari kertas karton sepanjang sekitar 1 meter. Siapkan tiang gerbang di sisi kiri jalan. Mobil mainan akan datang dari kanan menuju gerbang.' },
    { title: 'Pasang servo dan palang', text: 'Tempelkan servo di sisi tiang dengan poros menghadap ke arah jalan. Pasang lengan palang pada tuas servo sehingga saat servo di 0° palang rebah melintang di atas jalan.' },
    { title: 'Pasang sensor ultrasonik', text: 'Tempelkan sensor di bagian atas tiang menghadap jalan, sejajar arah datangnya mobil. Dua "mata" sensor harus mengarah lurus ke depan.' },
    { title: 'Letakkan Arduino', text: 'Taruh Arduino dan breadboard mini di dekat tiang, di luar jalur mobil. Beri jarak supaya kabel tidak terjepit roda.' },
    { title: 'Sambungkan kabel', text: 'Sensor: VCC ke 5V, TRIG ke pin D6, ECHO ke pin D7, GND ke GND. Servo: kabel merah ke 5V, cokelat atau hitam ke GND, oranye atau kuning (sinyal) ke pin D9.' },
    { title: 'Unggah program dan uji', text: 'Sambungkan USB ke komputer. Program sudah terisi di panel Kode. Tekan Jalankan lalu geser "Jarak mobil" di bawah layar.' },
  ],
  tests: [
    'Tekan Jalankan. Mobil berada 50 cm dari sensor, jadi palang tertutup.',
    'Geser "Jarak mobil" ke bawah 20 cm. Mobil mendekat dan palang terangkat.',
    'Geser menjauh lagi. Palang turun.',
    'Ubah angka 20 pada kode menjadi 40 agar palang terbuka dari jarak lebih jauh.',
  ],
  ideas: ['Tambahkan LED merah dan hijau sebagai tanda palang tertutup dan terbuka.', 'Tambahkan buzzer yang berbunyi saat palang bergerak.', 'Tampilkan jarak di layar LCD.'],
  board: 'uno',
  parts: [
    wire('pv', 'ard:5V', 'r:bp:1', RED), wire('pg', 'ard:GND1', 'r:bn:1', BLACK),
    part('ultra', 'ultrasonic', ['b:j3', 'b:j4', 'b:j5', 'b:j6'], { distance: 50 }),
    wire('trig', 'ard:D6', 'b:h4', YELLOW), wire('echo', 'ard:D7', 'b:h5', BLUE),
    wire('v3', 'b:h3', 'r:bp:3', RED), wire('g6', 'b:h6', 'r:bn:6', BLACK),
    part('servo', 'servo', ['b:j16', 'b:j17', 'b:j18']),
    wire('sig', 'ard:D9', 'b:h16', YELLOW), wire('v17', 'b:h17', 'r:bp:17', RED), wire('g18', 'b:h18', 'r:bn:18', BLACK),
  ],
  code: `#include <Servo.h>

const int trig = 6;
const int echo = 7;
Servo palang;

void setup() {
  pinMode(trig, OUTPUT);
  pinMode(echo, INPUT);
  palang.attach(9);
}

// mengukur jarak dalam sentimeter
long jarak() {
  digitalWrite(trig, HIGH);
  delayMicroseconds(10);
  digitalWrite(trig, LOW);
  return pulseIn(echo, HIGH) / 58;
}

void loop() {
  if (jarak() < 20) {
    palang.write(90);   // palang naik
  } else {
    palang.write(0);    // palang turun
  }
  delay(100);
}`,
  inputs: [{ part: 'ultra', prop: 'distance', label: 'Jarak mobil', min: 2, max: 100, step: 1, unit: 'cm' }],
  view: { pos: [24, 60, 108], target: [22, 2, 4] },
};
