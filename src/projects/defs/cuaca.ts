import { BLACK, BLUE, GREEN, RED, YELLOW, part, powerRails, wire } from '../build.js';
import type { Project } from '../types.js';

export const cuaca: Project = {
  id: 'stasiun-cuaca', title: 'Stasiun cuaca mini', level: 'Menengah', minutes: 50,
  summary: 'Kotak kecil yang menampilkan suhu dan kelembapan udara di layar LCD, seperti stasiun cuaca sungguhan.',
  how: [
    'Sensor DHT11 mengukur suhu dan kelembapan, lalu mengirim hasilnya lewat satu kabel data ke pin D2 Arduino.',
    'Layar LCD 16x2 versi I2C hanya butuh dua kabel data: SDA ke pin A4 dan SCL ke pin A5, ditambah daya 5V dan GND.',
    'Setiap satu detik program membaca sensor, lalu menulis suhu di baris pertama dan kelembapan di baris kedua. Sensor ditaruh di luar kotak, di bawah atap kecil, supaya terkena udara tetapi tidak terkena hujan.',
  ],
  tools: ['Laptop atau komputer dengan Arduino IDE', 'Gunting atau cutter', 'Lem tembak atau lakban dua sisi', 'Penggaris dan pensil (menandai lubang layar)'],
  materials: [
    { name: 'Arduino Uno', qty: 1, use: 'Membaca sensor dan mengatur layar' },
    { name: 'Sensor suhu dan kelembapan DHT11', qty: 1, use: 'Mengukur suhu dan kelembapan udara' },
    { name: 'Layar LCD 16x2 dengan modul I2C', qty: 1, use: 'Menampilkan hasil pengukuran' },
    { name: 'Kabel jumper male–female', qty: 7, use: 'Menghubungkan sensor dan layar ke Arduino' },
    { name: 'Kotak plastik atau kardus putih', qty: 1, use: 'Rumah layar' },
    { name: 'Pipa atau kayu kecil untuk tiang', qty: 1, use: 'Dudukan kotak' },
    { name: 'Papan dasar', qty: 1, use: 'Alas stasiun' },
    { name: 'Kabel USB A–B', qty: 1, use: 'Daya dan unggah program' },
  ],
  steps: [
    { title: 'Siapkan alas dan tiang', text: 'Letakkan papan dasar di meja dan berdirikan tiang pendek di tengahnya. Di belakang boleh diberi gambar matahari dan awan sebagai hiasan.' },
    { title: 'Pasang kotak dan layar LCD', text: 'Pasang kotak putih di atas tiang. Buat lubang persegi panjang di bagian depan, lalu tempel layar LCD dari dalam sehingga tulisannya terbaca dari luar.' },
    { title: 'Pasang sensor DHT11 di luar', text: 'Tempel sensor di sisi kotak, di bawah atap kecil dari karton. Kaki sensor menghadap ke bawah: VCC, DATA, GND dari kiri ke kanan bila sisi berlubang menghadap depan.' },
    { title: 'Letakkan Arduino', text: 'Taruh Arduino di papan dasar di sebelah tiang, dengan panjang kabel cukup untuk sampai ke sensor dan layar.' },
    { title: 'Sambungkan kabel', text: 'DHT11: VCC ke 5V, DATA ke pin D2, GND ke GND. LCD I2C: GND ke GND, VCC ke 5V, SDA ke pin A4, SCL ke pin A5.' },
    { title: 'Unggah program dan uji', text: 'Sambungkan USB ke komputer. Program sudah terisi di panel Kode. Tekan Jalankan, lalu geser Suhu dan Kelembapan di bawah layar.' },
  ],
  tests: [
    'Tekan Jalankan. Layar menampilkan "Suhu: 28.0 C" dan "Lembap: 60 %".',
    'Geser Suhu. Angka di layar dan ukuran matahari ikut berubah.',
    'Geser Kelembapan ke tinggi. Awan di belakang bertambah gelap dan angka kelembapan naik.',
    'Jika layar kosong di alat sungguhan, periksa kabel SDA dan SCL tidak tertukar.',
  ],
  ideas: ['Tambahkan buzzer yang berbunyi bila suhu di atas 35 °C.', 'Tampilkan ikon matahari atau awan di layar OLED.', 'Simpan suhu tertinggi hari ini dan tampilkan di layar.'],
  board: 'uno',
  parts: [
    ...powerRails(),
    part('dht', 'dht', ['b:j3', 'b:j4', 'b:j5'], { temperature: 28, humidity: 60 }),
    wire('s1', 'ard:D2', 'b:h4', YELLOW), wire('v3', 'b:h3', 'r:bp:3', RED), wire('g5', 'b:h5', 'r:bn:5', BLACK),
    part('lcd', 'lcd', ['b:j17', 'b:j18', 'b:j19', 'b:j20']),
    wire('v18', 'b:h18', 'r:bp:18', RED), wire('g17', 'b:h17', 'r:bn:17', BLACK),
    wire('s2', 'ard:A4', 'b:h19', BLUE), wire('s3', 'ard:A5', 'b:h20', GREEN),
  ],
  code: `#include <LiquidCrystal_I2C.h>
#include <DHT.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);
DHT dht(2, DHT11);

void setup() {
  dht.begin();
  lcd.init();
  lcd.backlight();
}

void loop() {
  // baris pertama: suhu
  lcd.setCursor(0, 0);
  lcd.print("Suhu: ");
  lcd.print(dht.readTemperature(), 1);
  lcd.print(" C  ");
  // baris kedua: kelembapan
  lcd.setCursor(0, 1);
  lcd.print("Lembap: ");
  lcd.print(dht.readHumidity(), 0);
  lcd.print(" %  ");
  delay(1000);
}`,
  inputs: [
    { part: 'dht', prop: 'temperature', label: 'Suhu', min: 0, max: 50, step: 1, unit: '°C' },
    { part: 'dht', prop: 'humidity', label: 'Kelembapan', min: 20, max: 90, step: 1, unit: '%' },
  ],
  view: { pos: [12, 38, 74], target: [2, 10, 2] },
};
