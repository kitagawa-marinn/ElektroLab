import { BLUE, part, powerRails, wire, RED, BLACK } from '../build.js';
import type { Project } from '../types.js';

export const papan_lcd: Project = {
  id: 'papan-lcd', title: 'Papan nama LCD berjalan', level: 'Menengah', minutes: 45,
  summary: 'Papan nama toko kecil dengan layar LCD yang menampilkan teks berjalan dan gambar hati bergerak.',
  how: [
    'Layar LCD 16×2 hanya muat 16 huruf per baris. Untuk teks yang lebih panjang, program menampilkan potongan 16 huruf, lalu menggesernya satu huruf setiap 300 milidetik sehingga terlihat berjalan.',
    'LCD memakai modul I2C sehingga hanya butuh dua kabel data: SDA ke A4 dan SCL ke A5, ditambah daya 5V dan GND.',
    'Baris kedua menampilkan gambar hati kecil buatan sendiri dengan createChar(). Gambar ini digambar dari 8 baris titik (bitmap 5×8).',
  ],
  tools: ['Laptop atau komputer dengan Arduino IDE', 'Gunting atau cutter', 'Lem tembak', 'Penggaris'],
  materials: [
    { name: 'Arduino Uno', qty: 1, use: 'Mengatur teks pada layar' },
    { name: 'LCD 16×2 dengan modul I2C', qty: 1, use: 'Papan tampilan' },
    { name: 'Kabel jumper male–female', qty: 4, use: 'VCC, GND, SDA, SCL' },
    { name: 'Kardus tebal atau papan kayu untuk tiang dan bingkai', qty: 1, use: 'Rangka papan nama' },
    { name: 'Kertas warna untuk hiasan atap', qty: 1, use: 'Hiasan' },
    { name: 'Kabel USB A–B', qty: 1, use: 'Daya dan unggah program' },
  ],
  steps: [
    { title: 'Buat alas dan dua tiang', text: 'Siapkan alas papan dan pasang dua tiang tegak berjarak sekitar 24 cm sebagai penyangga papan nama.' },
    { title: 'Pasang bingkai papan nama', text: 'Tempelkan papan melintang di antara kedua tiang sebagai bingkai. Buat lubang persegi panjang tempat layar LCD.' },
    { title: 'Pasang layar LCD', text: 'Tempelkan LCD pada lubang bingkai, tampilan menghadap ke depan. Modul I2C berada di bagian belakang.' },
    { title: 'Letakkan Arduino', text: 'Taruh Arduino di samping papan nama. Sisakan ruang untuk kabel.' },
    { title: 'Sambungkan kabel', text: 'Modul I2C: GND ke GND, VCC ke 5V, SDA ke A4, SCL ke A5.' },
    { title: 'Unggah program dan uji', text: 'Sambungkan USB ke komputer. Tekan Jalankan. Teks mulai berjalan di layar. Coba ganti kalimatnya di kode.' },
  ],
  tests: [
    'Tekan Jalankan. Teks muncul di baris pertama dan bergeser ke kiri.',
    'Perhatikan gambar hati bergerak di baris kedua.',
    'Ganti kalimat "Selamat datang..." dengan nama tokomu, lalu Berhenti dan Jalankan lagi.',
    'Ubah delay(300) menjadi delay(150) agar teks berjalan dua kali lebih cepat.',
  ],
  ideas: ['Tambahkan tombol untuk mengganti kalimat.', 'Tampilkan jam dengan millis().', 'Ganti LCD dengan layar OLED.'],
  board: 'uno',
  parts: [
    ...powerRails(),
    part('lcd', 'lcd', ['b:j17', 'b:j18', 'b:j19', 'b:j20']),
    wire('v18', 'b:h18', 'r:bp:18', RED), wire('g17', 'b:h17', 'r:bn:17', BLACK),
    wire('s2', 'ard:A4', 'b:h19', BLUE), wire('s3', 'ard:A5', 'b:h20', '#2b8a3e'),
  ],
  code: `#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);

byte hati[8] = {B00000, B01010, B11111, B11111, B01110, B00100, B00000, B00000};
// ubah kalimat di bawah ini dengan namamu atau nama tokomu
String pesan = "Selamat datang di Toko Elektro Sinar Jaya   ";
int posisi = 0;

void setup() {
  lcd.init();
  lcd.backlight();
  lcd.createChar(0, hati);
}

void loop() {
  String semua = pesan + pesan;
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print(semua.substring(posisi, posisi + 16));
  lcd.setCursor(posisi % 16, 1);     // hati berjalan di baris kedua
  lcd.write(byte(0));
  posisi++;
  if (posisi >= pesan.length()) posisi = 0;
  delay(300);
}`,
  inputs: [],
  view: { pos: [0, 34, 70], target: [0, 12, 0] },
};
