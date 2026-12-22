import { BLACK, BLUE, RED, part, powerRails, wire } from '../build.js';
import type { Project } from '../types.js';

export const oled: Project = {
  id: 'layar-oled', title: 'Gadget meja layar OLED', level: 'Menengah', minutes: 40,
  summary: 'Gadget meja kecil dengan layar OLED yang menampilkan teks berjalan dan bola yang memantul.',
  how: [
    'Layar OLED 128×64 terdiri dari titik-titik kecil yang bisa dinyalakan satu per satu. Program menggambar teks, kotak, dan lingkaran lewat library Adafruit_SSD1306.',
    'Animasi dibuat dengan mengulang tiga langkah: hapus layar (clearDisplay), gambar benda di posisi baru, lalu kirim ke layar (display). Posisi diubah sedikit setiap putaran sehingga tampak bergerak.',
    'Layar ini memakai I2C: dua kabel data SDA (A4) dan SCL (A5) saja, ditambah daya 5V dan GND.',
  ],
  tools: ['Laptop atau komputer dengan Arduino IDE', 'Gunting atau cutter', 'Lem tembak', 'Penggaris'],
  materials: [
    { name: 'Arduino Uno', qty: 1, use: 'Mengatur gambar di layar' },
    { name: 'Layar OLED 0,96 inci 128×64 I2C (SSD1306)', qty: 1, use: 'Tampilan gadget' },
    { name: 'Kabel jumper male–female', qty: 4, use: 'VCC, GND, SDA, SCL' },
    { name: 'Kotak kecil atau casing hasil cetak 3D', qty: 1, use: 'Rumah layar' },
    { name: 'Papan alas kecil', qty: 1, use: 'Dudukan gadget' },
    { name: 'Kabel USB A–B', qty: 1, use: 'Daya dan unggah program' },
  ],
  steps: [
    { title: 'Siapkan alas dan dudukan', text: 'Siapkan papan alas kecil di meja. Buat dudukan miring dari kardus tebal agar layar mudah dilihat.' },
    { title: 'Pasang casing layar', text: 'Rekatkan casing kecil di atas dudukan. Beri lubang persegi panjang untuk jendela layar dan lubang kecil untuk kabel.' },
    { title: 'Pasang layar OLED', text: 'Tempelkan OLED di casing dengan layar menghadap ke depan. Hati-hati, kaca layar mudah pecah.' },
    { title: 'Letakkan Arduino', text: 'Taruh Arduino di samping gadget, di luar casing.' },
    { title: 'Sambungkan kabel', text: 'GND ke GND, VCC ke 5V, SDA ke pin A4, SCL ke pin A5.' },
    { title: 'Unggah program dan uji', text: 'Sambungkan USB ke komputer. Tekan Jalankan. Kalimat bergerak dan bola memantul di dalam kotak.' },
  ],
  tests: [
    'Tekan Jalankan. Kalimat "Halo Dunia!" berjalan dari kanan ke kiri.',
    'Bola bergerak memantul di dalam kotak di bagian bawah layar.',
    'Ganti tulisan "Halo Dunia!" dengan namamu, lalu Berhenti dan Jalankan lagi.',
    'Ubah delay(50) menjadi delay(20) agar bola lebih cepat.',
  ],
  ideas: ['Tampilkan suhu dari sensor DHT11.', 'Gambar beberapa bola sekaligus.', 'Buat game sederhana dengan tombol.'],
  board: 'uno',
  parts: [
    ...powerRails(),
    part('oled', 'oled', ['b:j17', 'b:j18', 'b:j19', 'b:j20']),
    wire('v18', 'b:h18', 'r:bp:18', RED), wire('g17', 'b:h17', 'r:bn:17', BLACK),
    wire('s2', 'ard:A5', 'b:h19', '#2b8a3e'), wire('s3', 'ard:A4', 'b:h20', BLUE),
  ],
  code: `#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

Adafruit_SSD1306 display(128, 64, &Wire, -1);

int teks = 128;   // posisi tulisan
int x = 20;       // posisi bola
int arah = 4;     // kecepatan bola

void setup() {
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  display.setTextColor(SSD1306_WHITE);
  display.setTextWrap(false);
}

void loop() {
  display.clearDisplay();

  // tulisan berjalan
  display.setTextSize(2);
  display.setCursor(teks, 4);
  display.print("Halo Dunia!");

  // bola memantul di dalam kotak
  display.drawRect(0, 28, 128, 36, SSD1306_WHITE);
  display.fillCircle(x, 46, 8, SSD1306_WHITE);
  display.display();

  teks -= 4;
  if (teks < -140) teks = 128;
  x += arah;
  if (x > 116 || x < 12) arah = -arah;
  delay(50);
}`,
  inputs: [],
  view: { pos: [0, 30, 56], target: [0, 8, 0] },
};
