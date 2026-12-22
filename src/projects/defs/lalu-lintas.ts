import { BLACK, BLUE, RED, YELLOW, part, wire } from '../build.js';
import type { Project } from '../types.js';

const unit = (n: string, col: number, pin: string, color: 'merah' | 'kuning' | 'hijau', wireColor: string) => [
  wire(`w${n}a`, `ard:${pin}`, `b:j${col}`, wireColor),
  part(`r${n}`, 'resistor', [`b:i${col}`, `b:i${col + 3}`], { ohms: 220 }),
  part(`l${n}`, 'led', [`b:h${col + 3}`, `b:h${col + 4}`], { ledColor: color }),
  wire(`w${n}b`, `b:j${col + 4}`, `r:tn:${col + 4}`, BLACK),
];

export const lalu_lintas: Project = {
  id: 'lalu-lintas', title: 'Lampu lalu lintas perempatan mini', level: 'Pemula', minutes: 45,
  summary: 'Maket perempatan dengan lampu merah, hijau, dan kuning yang mengatur mobil mainan berhenti dan berjalan.',
  how: [
    'Tiga LED (merah, kuning, hijau) dihubungkan ke tiga pin Arduino. Tiap LED diberi resistor 220 Ω supaya arusnya aman.',
    'Program menyalakan satu lampu pada satu waktu: merah 3 detik, hijau 3 detik, lalu kuning 1 detik, dan berulang terus.',
    'Fungsi nyalakan() dibuat satu kali lalu dipakai tiga kali, sehingga kodenya pendek dan mudah diubah. Untuk mengubah lama lampu, cukup ganti angkanya.',
  ],
  tools: ['Laptop atau komputer dengan Arduino IDE', 'Solder dan timah (atau kabel jumper bila tanpa solder)', 'Gunting dan penggaris', 'Lem tembak atau lakban'],
  materials: [
    { name: 'Arduino Uno', qty: 1, use: 'Mengatur nyala ketiga lampu' },
    { name: 'LED 5 mm merah, kuning, hijau', qty: 3, use: 'Lampu lalu lintas' },
    { name: 'Resistor 220 Ω', qty: 3, use: 'Membatasi arus tiap LED' },
    { name: 'Kabel jumper', qty: 4, use: 'Pin Arduino ke LED, dan jalur GND' },
    { name: 'Pipa kecil atau sedotan untuk tiang', qty: 1, use: 'Tiang lampu' },
    { name: 'Kotak kardus kecil dicat hitam', qty: 1, use: 'Rumah lampu' },
    { name: 'Karton alas dan kertas hitam untuk jalan', qty: 1, use: 'Maket perempatan' },
    { name: 'Mobil mainan kecil', qty: 2, use: 'Berhenti dan berjalan mengikuti lampu' },
    { name: 'Kabel USB A–B', qty: 1, use: 'Daya dan unggah program' },
  ],
  steps: [
    { title: 'Buat maket perempatan', text: 'Alasi papan karton, lalu tempel dua jalur kertas hitam yang saling bersilang. Beri garis putih di tengah jalan. Letakkan dua mobil mainan di jalan utama.' },
    { title: 'Pasang tiang dan rumah lampu', text: 'Tegakkan tiang di sudut perempatan dekat garis berhenti. Pasang kotak hitam di ujung atasnya dengan sisi depan menghadap mobil yang datang.' },
    { title: 'Pasang tiga LED', text: 'Lubangi sisi depan kotak tiga kali. Pasang LED merah di atas, kuning di tengah, hijau di bawah. Kaki panjang (anoda) tiap LED disambung ke resistor 220 Ω, kaki pendek (katoda) saling disatukan menjadi satu kabel GND.' },
    { title: 'Letakkan Arduino', text: 'Taruh Arduino di alas kecil di luar jalan. Tarik kabel dari rumah lampu turun lewat tiang ke arah Arduino.' },
    { title: 'Sambungkan kabel', text: 'Resistor LED merah ke pin D10, kuning ke pin D9, hijau ke pin D8. Kabel GND bersama dari ketiga LED ke GND Arduino.' },
    { title: 'Unggah program dan uji', text: 'Sambungkan USB ke komputer. Program sudah terisi di panel Kode. Tekan Jalankan dan lihat mobil berhenti saat merah dan berjalan saat hijau.' },
  ],
  tests: [
    'Tekan Jalankan. Lampu merah menyala 3 detik dan mobil berhenti di garis.',
    'Saat hijau menyala, mobil berjalan lewat perempatan.',
    'Ubah angka 3000 pada kode menjadi 6000. Lampu merah jadi dua kali lebih lama.',
    'Buka Skema breadboard untuk melihat hubungan listrik yang sama.',
  ],
  ideas: ['Tambahkan lampu untuk jalan yang bersilangan dengan urutan sebaliknya.', 'Tambahkan tombol penyeberang jalan yang mempercepat lampu merah.', 'Tambahkan buzzer yang berbunyi saat lampu hijau akan habis.'],
  board: 'uno',
  parts: [
    ...unit('1', 3, 'D10', 'merah', RED),
    ...unit('2', 11, 'D9', 'kuning', YELLOW),
    ...unit('3', 19, 'D8', 'hijau', BLUE),
    wire('wg', 'r:tn:1', 'ard:GND3', BLACK),
  ],
  code: `const int merah = 10;
const int kuning = 9;
const int hijau = 8;

// menyalakan satu lampu selama beberapa milidetik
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
}`,
  inputs: [],
  view: { pos: [12, 62, 88], target: [-4, 2, 10] },
};
