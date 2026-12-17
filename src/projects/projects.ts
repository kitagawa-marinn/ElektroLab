// Ide projek: bahan, alat, langkah merakit, dan cara mengujinya di Lab.
// Rangkaian dan kodenya diambil dari contoh jawaban misi (LESSONS), jadi sudah terbukti jalan di simulator.
import { LESSONS, EMPTY_SKETCH } from '../lessons/lessons.js';
import { BOARDS, type BoardId } from '../sim/boards.js';
import { PART_NAME, type Part, type PartType } from '../sim/types.js';

export const PROJECT_PREFIX = 'proj:';
export const isProjectId = (id: string) => id.startsWith(PROJECT_PREFIX);

export interface BuildStep {
  title: string;
  text: string;
  /** id komponen yang dipasang pada langkah ini (lihat solution.parts) */
  add?: string[];
  /** pada langkah ini kode program mulai dipakai */
  code?: boolean;
}

export interface Project {
  id: string;
  title: string;
  level: 'Pemula' | 'Menengah' | 'Lanjut';
  minutes: number;
  summary: string;
  /** misi yang rangkaian dan kodenya dipakai */
  from: string;
  /** cara kerja dalam beberapa kalimat */
  how: string[];
  tools: string[];
  steps: BuildStep[];
  /** hal yang bisa dicoba setelah rangkaian jalan */
  tests: string[];
  /** ide untuk dikembangkan sendiri */
  ideas: string[];
}

export interface Material { name: string; qty: number; use: string }

const SCREWDRIVER = 'Obeng kecil (untuk memasang kabel ke terminal bila memakai modul)';
const LAPTOP = 'Laptop atau komputer dengan Arduino IDE';
const MULTIMETER = 'Multimeter (opsional, untuk memeriksa tegangan)';
const CUTTER = 'Penjepit atau gunting kecil (untuk merapikan kaki komponen)';

export const PROJECTS: Project[] = [
  {
    id: 'lalu-lintas', title: 'Lampu lalu lintas mini', level: 'Pemula', minutes: 25, from: 'lampu-lalu-lintas',
    summary: 'Tiga lampu merah, hijau, dan kuning yang bergantian seperti di perempatan.',
    how: [
      'Arduino menyalakan satu pin pada satu waktu. Setiap pin dihubungkan ke LED lewat resistor 220 Ω supaya arusnya aman.',
      'Urutannya merah 3 detik, hijau 3 detik, lalu kuning 1 detik, dan berulang terus.',
    ],
    tools: [LAPTOP, CUTTER],
    steps: [
      { title: 'Siapkan bahan', text: 'Letakkan papan percobaan (breadboard) melintang di depanmu. Arduino di sebelahnya. Cek semua bahan sudah ada.' },
      { title: 'Hubungkan GND', text: 'Kabel dari pin GND Arduino ke jalur − (biru) paling atas, kolom 1. Semua LED nanti kembali lewat jalur ini.', add: ['wg'] },
      { title: 'Lampu merah', text: 'Kabel dari pin D10 ke lubang J3. Resistor 220 Ω dari I3 ke I6. LED merah: kaki panjang (anoda) di H6 dan kaki pendek di H7. Kabel dari J7 ke jalur − atas.', add: ['w1a', 'r1', 'l1', 'w1b'] },
      { title: 'Lampu kuning', text: 'Kabel dari pin D9 ke J11. Resistor 220 Ω dari I11 ke I14. LED kuning: kaki panjang di H14 dan kaki pendek di H15. Kabel dari J15 ke jalur − atas.', add: ['w2a', 'r2', 'l2', 'w2b'] },
      { title: 'Lampu hijau', text: 'Kabel dari pin D8 ke J19. Resistor 220 Ω dari I19 ke I22. LED hijau: kaki panjang di H22 dan kaki pendek di H23. Kabel dari J23 ke jalur − atas.', add: ['w3a', 'r3', 'l3', 'w3b'] },
      { title: 'Unggah program', text: 'Salin program ke Arduino IDE lalu unggah. Di web ini program sudah terisi, tinggal tekan Jalankan.', code: true },
    ],
    tests: [
      'Tekan Jalankan: lampu merah, hijau, lalu kuning bergantian.',
      'Ubah angka 3000 pada kode menjadi 5000, lalu jalankan lagi. Lampu merah jadi lebih lama.',
      'Cabut resistor salah satu lampu (mode hapus). Perhatikan peringatan arus terlalu besar.',
    ],
    ideas: ['Tambah tombol penyeberang jalan yang membuat lampu merah lebih cepat.', 'Tambah buzzer yang berbunyi saat lampu hijau.'],
  },
  {
    id: 'alarm-gelap', title: 'Alarm ruang gelap', level: 'Pemula', minutes: 25, from: 'alarm-gelap',
    summary: 'Buzzer berbunyi saat ruangan menjadi gelap, misalnya lemari yang dibuka tengah malam.',
    how: [
      'Sensor cahaya (LDR) dan resistor 10 kΩ membentuk pembagi tegangan. Makin gelap, tegangan di pin A0 makin kecil.',
      'Program membaca A0. Bila nilainya di bawah 500, buzzer dibunyikan dengan tone().',
    ],
    tools: [LAPTOP, MULTIMETER],
    steps: [
      { title: 'Siapkan bahan', text: 'Pastikan LDR, resistor 10 kΩ, dan buzzer ada. Pada buzzer, tanda + menghadap kolom yang disambung ke pin D8.' },
      { title: 'Pasang sensor cahaya', text: 'Kabel dari 5V Arduino ke lubang A5. LDR dipasang dari B5 ke B9.', add: ['w1', 'd1'] },
      { title: 'Pasang pembagi tegangan', text: 'Resistor 10 kΩ dari C9 ke C13. Kabel dari A13 ke GND Arduino. Kabel dari A9 ke pin A0 sebagai jalur sinyal.', add: ['r1', 'w2', 'w3'] },
      { title: 'Pasang buzzer', text: 'Kabel dari pin D8 ke J20. Buzzer di H20 dan H23. Kabel dari J23 ke GND Arduino.', add: ['w4', 'z1', 'w5'] },
      { title: 'Unggah program', text: 'Program membaca A0 dan membunyikan buzzer saat nilainya di bawah batas.', code: true },
    ],
    tests: [
      'Tekan Jalankan, lalu klik LDR di papan dan turunkan slider Cahaya. Buzzer akan berbunyi.',
      'Naikkan cahaya lagi. Buzzer berhenti.',
      'Buka monitor serial di panel kode untuk melihat angka cahaya yang dibaca.',
    ],
    ideas: ['Tambahkan LED yang berkedip bersama buzzer.', 'Atur batas gelap dengan potensiometer.'],
  },
  {
    id: 'palang-parkir', title: 'Palang parkir otomatis', level: 'Menengah', minutes: 40, from: 'palang',
    summary: 'Palang terbuka sendiri saat ada kendaraan dalam jarak 20 cm.',
    how: [
      'Sensor ultrasonik mengirim bunyi dan mengukur waktu pantulannya. Arduino mengubah waktu itu menjadi jarak dalam sentimeter.',
      'Bila jarak kurang dari 20 cm, motor servo diputar ke 90° (palang naik). Bila tidak, kembali ke 0°.',
    ],
    tools: [LAPTOP, SCREWDRIVER, 'Penggaris (untuk memeriksa jarak sensor)'],
    steps: [
      { title: 'Siapkan bahan', text: 'Servo dan sensor ultrasonik memakai daya dari jalur + dan −. Siapkan kabel merah dan hitam supaya mudah dibedakan.' },
      { title: 'Alirkan daya', text: 'Kabel dari 5V Arduino ke jalur + bawah kolom 1. Kabel dari GND Arduino ke jalur − bawah kolom 1.', add: ['pv', 'pg'] },
      { title: 'Pasang sensor ultrasonik', text: 'Sensor menempati empat lubang J3 sampai J6 (VCC, TRIG, ECHO, GND). Kabel dari H3 ke jalur + bawah. Kabel dari H6 ke jalur − bawah. Kabel dari pin D6 ke H4 (TRIG) dan dari pin D7 ke H5 (ECHO).', add: ['u1', 'v3', 'g6', 's1', 's2'] },
      { title: 'Pasang motor servo', text: 'Servo menempati J16 sampai J18 (SIG, VCC, GND). Kabel dari H17 ke jalur + bawah. Kabel dari H18 ke jalur − bawah. Kabel dari pin D9 ke H16 sebagai sinyal.', add: ['m1', 'v17', 'g18', 's3'] },
      { title: 'Unggah program', text: 'Program mengukur jarak setiap 0,1 detik lalu menggerakkan servo.', code: true },
    ],
    tests: [
      'Tekan Jalankan. Klik sensor ultrasonik dan geser Jarak benda ke bawah 20 cm. Palang naik.',
      'Geser jaraknya menjauh. Palang turun lagi.',
      'Ubah angka 20 pada kode menjadi 10 supaya palang hanya terbuka bila kendaraan lebih dekat.',
    ],
    ideas: ['Tambahkan LED merah dan hijau sebagai tanda palang tertutup dan terbuka.', 'Tambahkan layar LCD yang menampilkan jarak.'],
  },
  {
    id: 'stasiun-cuaca', title: 'Stasiun cuaca mini', level: 'Menengah', minutes: 40, from: 'lcd-suhu',
    summary: 'Menampilkan suhu dan kelembapan ruangan di layar LCD 16x2.',
    how: [
      'Sensor DHT11 mengirim suhu dan kelembapan lewat satu kabel data ke pin D2.',
      'Layar LCD I2C hanya butuh dua kabel data, SDA dan SCL, ke pin A4 dan A5. Program menulis hasil bacaan ke dua baris layar.',
    ],
    tools: [LAPTOP, 'Kamera ponsel (untuk mengabadikan hasil)'],
    steps: [
      { title: 'Siapkan bahan', text: 'DHT11 dan LCD I2C sama-sama modul berkaki berurutan. Perhatikan nama kaki yang tercetak di modul.' },
      { title: 'Alirkan daya', text: 'Kabel dari 5V Arduino ke jalur + bawah kolom 1. Kabel dari GND Arduino ke jalur − bawah kolom 1.', add: ['pv', 'pg'] },
      { title: 'Pasang sensor DHT11', text: 'Sensor menempati J3 sampai J5 (VCC, DATA, GND). Kabel dari H3 ke jalur +. Kabel dari H5 ke jalur −. Kabel dari pin D2 ke H4 untuk data.', add: ['d1', 'v3', 'g5', 's1'] },
      { title: 'Pasang layar LCD', text: 'LCD menempati J17 sampai J20 (GND, VCC, SDA, SCL). Kabel dari H17 ke jalur − dan dari H18 ke jalur +. Kabel dari pin A4 ke H19 (SDA) dan dari pin A5 ke H20 (SCL).', add: ['c1', 'v18', 'g17', 's2', 's3'] },
      { title: 'Unggah program', text: 'Program memakai pustaka LiquidCrystal_I2C dan DHT lalu menulis suhu dan kelembapan setiap detik.', code: true },
    ],
    tests: [
      'Tekan Jalankan. Layar menampilkan suhu 28 C dan kelembapan 60 persen.',
      'Klik sensor DHT11 di papan lalu geser Suhu. Angka di layar ikut berubah.',
      'Jika layar kosong, periksa SDA dan SCL tidak tertukar.',
    ],
    ideas: ['Tambahkan buzzer yang berbunyi bila suhu di atas 35 C.', 'Tampilkan juga jam berjalan pada layar OLED.'],
  },
  {
    id: 'tanaman-haus', title: 'Pengingat tanaman haus', level: 'Pemula', minutes: 25, from: 'tanaman',
    summary: 'LED menyala saat tanah dalam pot terlalu kering dan perlu disiram.',
    how: [
      'Sensor kelembapan tanah memberi tegangan analog di pin A0. Tanah kering menghasilkan angka besar.',
      'Bila angkanya lebih dari 600, LED menyala sebagai pengingat.',
    ],
    tools: [LAPTOP, 'Gelas air kecil (untuk mencoba sensor sungguhan)'],
    steps: [
      { title: 'Siapkan bahan', text: 'Sensor tanah punya tiga kaki: VCC, GND, dan AO (sinyal analog). Siapkan LED dan resistor 220 Ω.' },
      { title: 'Alirkan daya', text: 'Kabel dari 5V Arduino ke jalur + bawah kolom 1. Kabel dari GND Arduino ke jalur − bawah kolom 1.', add: ['pv', 'pg'] },
      { title: 'Pasang sensor tanah', text: 'Sensor menempati J3 sampai J5 (VCC, GND, AO). Kabel dari H3 ke jalur +. Kabel dari H4 ke jalur −. Kabel dari pin A0 ke H5.', add: ['h1', 'v3', 'g4', 's1'] },
      { title: 'Pasang LED pengingat', text: 'Kabel dari pin D8 ke J12. Resistor 220 Ω dari I12 ke I16. LED merah: kaki panjang di H16 dan kaki pendek di H17. Kabel dari J17 ke GND Arduino.', add: ['o1', 'r1', 'l1', 'o2'] },
      { title: 'Unggah program', text: 'Program membaca A0 dan menyalakan LED bila tanah kering.', code: true },
    ],
    tests: [
      'Tekan Jalankan. Klik sensor tanah dan turunkan Air di tanah. LED menyala.',
      'Naikkan kelembapan. LED mati.',
      'Ubah angka 600 pada kode untuk membuat pengingat lebih cepat atau lebih lambat.',
    ],
    ideas: ['Ganti LED dengan modul relay untuk menyalakan pompa kecil.', 'Tampilkan kelembapan pada layar LCD.'],
  },
  {
    id: 'lampu-gerak', title: 'Lampu sensor gerak', level: 'Pemula', minutes: 20, from: 'lampu-gerak',
    summary: 'Lampu menyala sendiri saat ada orang lewat, seperti lampu lorong.',
    how: [
      'Sensor PIR mendeteksi perubahan panas tubuh dan mengeluarkan sinyal HIGH di pin OUT.',
      'Program cukup menyalin nilai pin D2 ke pin D8 tempat LED terpasang.',
    ],
    tools: [LAPTOP],
    steps: [
      { title: 'Siapkan bahan', text: 'Siapkan sensor PIR, LED, dan resistor 220 Ω. Sensor PIR nyata butuh sekitar 30 detik pemanasan.' },
      { title: 'Alirkan daya', text: 'Kabel dari 5V Arduino ke jalur + bawah kolom 1. Kabel dari GND Arduino ke jalur − bawah kolom 1.', add: ['pv', 'pg'] },
      { title: 'Pasang sensor PIR', text: 'Sensor menempati J3 sampai J5 (VCC, OUT, GND). Kabel dari H3 ke jalur +. Kabel dari H5 ke jalur −. Kabel dari pin D2 ke H4.', add: ['g1', 's1', 'v3', 'g5'] },
      { title: 'Pasang lampu', text: 'Kabel dari pin D8 ke J12. Resistor 220 Ω dari I12 ke I16. LED: kaki panjang di H16 dan kaki pendek di H17. Kabel dari J17 ke GND Arduino.', add: ['o1', 'r1', 'l1', 'o2'] },
      { title: 'Unggah program', text: 'Hanya tiga baris inti: baca pin 2 lalu tulis ke pin 8.', code: true },
    ],
    tests: [
      'Tekan Jalankan. Klik sensor PIR lalu centang "Ada gerakan di depan sensor". LED menyala.',
      'Hilangkan centang. LED mati.',
    ],
    ideas: ['Buat lampu tetap menyala 5 detik setelah gerakan berhenti memakai millis().', 'Tambahkan sensor cahaya supaya lampu hanya menyala saat gelap.'],
  },
  {
    id: 'teks-berjalan', title: 'Papan nama teks berjalan', level: 'Menengah', minutes: 30, from: 'lcd-jalan',
    summary: 'Tulisan bergeser di LCD dan sebuah hati kecil ikut berjalan di baris bawah.',
    how: [
      'LCD hanya muat 16 huruf per baris. Program memotong pesan panjang 16 huruf, lalu menggesernya satu huruf tiap 0,3 detik.',
      'Gambar hati dibuat sendiri dengan createChar() dari pola 5x8 titik.',
    ],
    tools: [LAPTOP],
    steps: [
      { title: 'Siapkan bahan', text: 'Hanya butuh Arduino, breadboard, dan satu LCD I2C. Projek ini paling cepat dirakit.' },
      { title: 'Alirkan daya', text: 'Kabel dari 5V Arduino ke jalur + bawah kolom 1. Kabel dari GND Arduino ke jalur − bawah kolom 1.', add: ['pv', 'pg'] },
      { title: 'Pasang layar LCD', text: 'LCD menempati J17 sampai J20 (GND, VCC, SDA, SCL). Kabel dari H17 ke jalur − dan dari H18 ke jalur +. Kabel dari pin A4 ke H19 (SDA) dan dari pin A5 ke H20 (SCL).', add: ['c1', 'v18', 'g17', 's2', 's3'] },
      { title: 'Unggah program', text: 'Ubah tulisan pada variabel pesan untuk membuat papan namamu sendiri.', code: true },
    ],
    tests: [
      'Tekan Jalankan dan lihat tulisan berjalan dari kanan ke kiri.',
      'Ubah isi pesan menjadi namamu. Jalankan lagi.',
      'Ubah delay(300) menjadi delay(100) agar tulisan lebih cepat.',
    ],
    ideas: ['Tampilkan pesan berbeda tiap tombol ditekan.', 'Buat animasi hati berdenyut dengan dua karakter khusus.'],
  },
  {
    id: 'animasi-oled', title: 'Layar OLED animasi', level: 'Lanjut', minutes: 45, from: 'oled-animasi',
    summary: 'Teks besar berjalan dan bola yang memantul di dalam kotak pada layar OLED 128x64.',
    how: [
      'OLED SSD1306 punya 128x64 titik yang digambar dengan pustaka Adafruit_GFX: teks, garis, kotak, dan lingkaran.',
      'Setiap putaran loop, layar dihapus, semua gambar digeser sedikit, lalu display() menampilkannya.',
    ],
    tools: [LAPTOP, 'Kaca pembesar (opsional, untuk melihat titik-titik OLED sungguhan)'],
    steps: [
      { title: 'Siapkan bahan', text: 'Urutan kaki OLED berbeda dengan LCD: GND, VCC, SCL, lalu SDA. Periksa tulisan di modulmu.' },
      { title: 'Alirkan daya', text: 'Kabel dari 5V Arduino ke jalur + bawah kolom 1. Kabel dari GND Arduino ke jalur − bawah kolom 1.', add: ['pv', 'pg'] },
      { title: 'Pasang layar OLED', text: 'OLED menempati J17 sampai J20 (GND, VCC, SCL, SDA). Kabel dari H17 ke jalur − dan dari H18 ke jalur +. Kabel dari pin A5 ke H19 (SCL) dan dari pin A4 ke H20 (SDA).', add: ['c1', 'v18', 'g17', 's2', 's3'] },
      { title: 'Unggah program', text: 'Program memakai Adafruit_SSD1306. Alamat layar 0x3C sudah benar untuk kebanyakan modul.', code: true },
    ],
    tests: [
      'Tekan Jalankan. Layar kecil di papan dan pratinjau besar menampilkan animasinya.',
      'Ubah angka arah (4) pada kode menjadi 8 untuk membuat bola lebih cepat.',
      'Ubah teks "Halo ElektroLab!" menjadi tulisanmu.',
    ],
    ideas: ['Tambahkan dua bola dengan kecepatan berbeda.', 'Tampilkan suhu dari DHT11 dengan angka besar.'],
  },
  {
    id: 'lampu-rgb', title: 'Lampu suasana RGB', level: 'Pemula', minutes: 25, from: 'rgb',
    summary: 'Satu LED yang berganti warna merah, hijau, dan biru.',
    how: [
      'LED RGB berisi tiga LED dalam satu rumah dengan kaki negatif bersama. Setiap warna diatur pinnya sendiri.',
      'Tiap warna perlu resistor sendiri supaya arusnya aman.',
    ],
    tools: [LAPTOP, CUTTER],
    steps: [
      { title: 'Siapkan bahan', text: 'LED RGB punya empat kaki. Kaki paling panjang adalah negatif bersama (GND).' },
      { title: 'Pasang LED RGB', text: 'LED menempati J14 sampai J17 (R, GND, G, B). Kabel dari H15 (GND) ke GND Arduino.', add: ['c1', 'g1'] },
      { title: 'Warna merah', text: 'Kabel dari pin D9 ke J8. Resistor 220 Ω dari H8 ke H14.', add: ['s1', 'r1'] },
      { title: 'Warna hijau', text: 'Kabel dari pin D10 ke J10. Resistor 220 Ω dari G10 ke G16.', add: ['s2', 'r2'] },
      { title: 'Warna biru', text: 'Kabel dari pin D11 ke J12. Resistor 220 Ω dari F12 ke F17.', add: ['s3', 'r3'] },
      { title: 'Unggah program', text: 'Fungsi warna() menerima tiga nilai HIGH atau LOW. Coba kombinasi lain.', code: true },
    ],
    tests: [
      'Tekan Jalankan. LED berganti merah, hijau, lalu biru tiap detik.',
      'Ubah satu panggilan menjadi warna(HIGH, HIGH, LOW) untuk mendapat kuning.',
    ],
    ideas: ['Ganti digitalWrite dengan analogWrite untuk campuran warna halus.', 'Atur warna dengan tiga potensiometer.'],
  },
  {
    id: 'kipas-mini', title: 'Kipas mini dengan transistor', level: 'Lanjut', minutes: 45, from: 'motor-transistor',
    summary: 'Motor DC yang butuh arus besar dikendalikan Arduino lewat transistor.',
    how: [
      'Pin Arduino hanya kuat mengalirkan sekitar 20 mA, sedangkan motor butuh lebih banyak. Transistor bekerja sebagai sakelar elektronik.',
      'Arduino mengalirkan arus kecil ke basis lewat resistor 1 kΩ, lalu transistor membuka jalur arus besar dari baterai ke motor. Dioda menyerap lonjakan saat motor mati.',
    ],
    tools: [LAPTOP, MULTIMETER, CUTTER],
    steps: [
      { title: 'Siapkan bahan', text: 'Motor dan baterai punya jalur daya sendiri. Dioda dipasang terbalik terhadap arus (kaki bergaris menuju +).' },
      { title: 'Pasang baterai', text: 'Baterai 9V: kutub + ke jalur + atas kolom 1 dan kutub − ke jalur − atas kolom 1. Kabel dari jalur − atas kolom 3 ke GND Arduino supaya tanah keduanya sama.', add: ['v1', 'g1'] },
      { title: 'Pasang transistor', text: 'Transistor menempati J15 sampai J17 (C, B, E). Kabel dari H17 (emitor) ke jalur − atas.', add: ['q1', 'g2'] },
      { title: 'Hubungkan basis', text: 'Kabel dari pin D9 ke J10. Resistor 1 kΩ dari H10 ke H16 (basis).', add: ['s1', 'r1'] },
      { title: 'Pasang motor dan dioda', text: 'Motor dari jalur + atas kolom 14 ke H15 (kolektor). Dioda dari G15 ke jalur + atas kolom 19, kaki bergaris ke jalur +.', add: ['m1', 'd1'] },
      { title: 'Unggah program', text: 'Program menyalakan pin 9 satu detik lalu mematikannya satu detik.', code: true },
    ],
    tests: [
      'Tekan Jalankan. Motor berputar satu detik, berhenti satu detik, berulang.',
      'Ubah delay(1000) menjadi delay(300) agar motor berputar lebih singkat dan lebih sering.',
    ],
    ideas: ['Atur kecepatan kipas dengan potensiometer.', 'Nyalakan kipas otomatis saat suhu DHT11 melewati 30 C.'],
  },
];

export const projectById = (id: string) => PROJECTS.find((p) => p.id === id);
const lessonOf = (p: Project) => LESSONS.find((l) => l.id === p.from)!;

/** papan yang dipakai projek ini */
export const boardOf = (p: Project): BoardId => lessonOf(p).board ?? 'uno';

/** daftar komponen dan kode setelah langkah ke-`step` (0 = langkah pertama) */
export function stateAt(p: Project, step: number): { parts: Part[]; code: string; board: BoardId } {
  const solution = lessonOf(p).solution;
  const ids = new Set(p.steps.slice(0, step + 1).flatMap((s) => s.add ?? []));
  const withCode = p.steps.slice(0, step + 1).some((s) => s.code);
  return {
    parts: structuredClone(solution.parts.filter((part) => ids.has(part.id))),
    code: withCode ? solution.code : EMPTY_SKETCH,
    board: boardOf(p),
  };
}

const FUNCTION: Partial<Record<PartType, string>> = {
  led: 'Lampu indikator', resistor: 'Membatasi arus', buzzer: 'Penghasil bunyi', ldr: 'Mendeteksi cahaya', servo: 'Penggerak palang',
  lcd: 'Menampilkan teks', oled: 'Menampilkan teks dan gambar', ultrasonic: 'Mengukur jarak', dht: 'Mengukur suhu dan kelembapan',
  pir: 'Mendeteksi gerakan', soil: 'Mengukur kelembapan tanah', transistor: 'Sakelar arus besar', battery: 'Sumber daya motor',
  motor: 'Penggerak kipas', diode: 'Pelindung dari lonjakan arus', rgb: 'Lampu tiga warna', button: 'Masukan manual', pot: 'Pengatur nilai',
  capacitor: 'Penyimpan muatan', gas: 'Mendeteksi gas', relay: 'Sakelar untuk beban besar', switch: 'Sakelar geser',
};

const ohms = (v: number) => (v >= 1000 ? `${v / 1000} kΩ` : `${v} Ω`);

/** daftar bahan, dihitung dari rangkaian sehingga selalu sama dengan yang dirakit */
export function materialsOf(p: Project): Material[] {
  const lesson = lessonOf(p);
  const parts = lesson.solution.parts;
  const board = BOARDS[boardOf(p)];
  const rows = new Map<string, Material>();
  const add = (name: string, use: string, qty = 1) => {
    const row = rows.get(name);
    if (row) row.qty += qty;
    else rows.set(name, { name, qty, use });
  };
  add(board.name, 'Otak rangkaian yang menjalankan program');
  if (parts.some((q) => q.pins.some((pin) => pin.startsWith('b:')))) add('Papan percobaan (breadboard)', 'Tempat merangkai tanpa solder');
  for (const part of parts) {
    if (part.type === 'wire') add('Kabel jumper', 'Menghubungkan komponen');
    else if (part.type === 'resistor') add(`Resistor ${ohms(part.props.ohms ?? 220)}`, FUNCTION.resistor!);
    else if (part.type === 'led') add(`LED ${part.props.ledColor ?? 'merah'}`, FUNCTION.led!);
    else add(PART_NAME[part.type], FUNCTION[part.type] ?? 'Bagian dari rangkaian');
  }
  add(board.id === 'esp32' ? 'Kabel USB micro' : 'Kabel USB A–B', 'Menghubungkan ke komputer dan memberi daya');
  return [...rows.values()];
}
