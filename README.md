# ElektroLab

Platform web untuk belajar elektronika dan Arduino (SMP/SMA/SMK): rangkai komponen 3D di breadboard,
tulis sketch, lalu lihat hasilnya. Simulasi berjalan di browser; akun kelas memakai satu fungsi server.

- Board 5 V: Arduino Uno, Nano, Mega 2560, Leonardo, dan ATtiny85 Digispark.
- Board 3,3 V (int 32 bit): ESP32 DevKit, ESP32-C3 Super Mini, NodeMCU ESP8266, Wemos D1 Mini,
  Raspberry Pi Pico (ditulis dengan sketch Arduino, bukan MicroPython), dan STM32 Blue Pill.
- Komponen: kabel, resistor, LED, LED RGB, tombol, sakelar geser, potensiometer, buzzer, LDR, kapasitor,
  dioda, transistor NPN dan PNP, MOSFET kanal N, induktor, baterai 9V, motor DC, modul relay, servo, LCD 16x2 I2C, ultrasonik HC-SR04,
  DHT11, DHT22, LM35, PIR, gas MQ-2, kelembapan tanah, halangan inframerah, api, suara, level air,
  magnet Hall, motor gearbox, driver motor L298N, penerima dan pemancar IR, sensor warna TCS3200,
  gyroscope MPU6050, LCD 20x4 I2C, sensor sentuh, garis, getar, hujan, dan joystick.
- 16 misi dengan penilaian otomatis dan meja bebas.
- Perangkat virtual: masukan Serial Monitor, sentuhan kaki ESP32, HP Bluetooth, dan browser untuk
  membuka web server buatan sendiri.
- Ekspor dan impor rangkaian beserta kodenya sebagai file JSON.
- Akun siswa (kode kelas, nama, PIN) dan rekap nilai untuk guru, bisa diunduh sebagai CSV.

## Menjalankan

Butuh Node.js 22 atau lebih baru.

```bash
npm install
npm run dev      # biasanya http://localhost:5173; data kelas hanya di memori
npm test         # uji simulasi, semua misi, dan server kelas
npm run build    # hasil: dist/index.html
```

`dist/index.html` bisa dibuka langsung tanpa server, tetapi menu Kelas tidak berfungsi di situ.

## Deploy (Vercel)

1. Hubungkan repo ke proyek Vercel. `api/kelas.ts` otomatis menjadi fungsi server.
2. Buat proyek Supabase, jalankan `supabase/skema.sql` di SQL Editor, lalu isi variabel lingkungan
   `SUPABASE_URL` (alamat proyek) dan `SUPABASE_SECRET_KEY` (kunci `sb_secret_...`, jangan pernah
   ditaruh di kode atau di browser) di proyek Vercel, lalu deploy ulang.
3. Buka `/api/kelas`. Jawaban `{"ok":true,...,"penyimpanan":"supabase"}` berarti penyimpanan bekerja.

Tanpa kedua variabel itu, penyimpanan memakai Vercel Blob privat (`"penyimpanan":"blob"`).
Jika keduanya ada bersama Blob store, data kelas lama di Blob disalin sekali ke Supabase saat pertama
kali dipakai. Salinan di Blob tidak diperbarui lagi; penghapusan siswa atau kelas menghapus keduanya.

### Kuota

- Paket gratis Supabase: database 500 MB, tanpa batas jumlah permintaan, tetapi proyek **dijeda setelah
  1 minggu tanpa aktivitas** (menu Kelas berhenti sampai proyek dipulihkan dari dashboard) dan tidak ada
  cadangan otomatis.
- Vercel Blob paket Hobby: 2.000 operasi tulis/daftar per bulan, kira-kira 4 kelas berisi 30 siswa.
- Batas permintaan di kode hanya berlaku per instance server.

## Isi proyek

| Folder | Isi |
|---|---|
| `src/sim` | geometri breadboard, analisis rangkaian (nodal), ekspor/impor |
| `src/arduino` | lexer, parser, dan penerjemah sketch Arduino |
| `src/lessons` | materi, contoh jawaban, dan penilaian otomatis |
| `src/three` | model 3D (breadboard, Arduino, komponen) |
| `src/ui` | panel misi, editor kode, inspektur, katalog, halaman kelas |
| `src/account` | sesi masuk dan panggilan ke server |
| `server`, `api` | akun kelas, penilaian ulang, penyimpanan |
| `supabase` | skema tabel penyimpanan |

## Data siswa

Yang disimpan hanya nama kelas, nama guru, nama siswa, misi yang lulus beserta tanggalnya, dan
hash sandi/PIN. Guru bisa menghapus satu siswa atau seluruh kelas. Minta siswa memakai nama
panggilan atau nama depan saja.

## Menambah misi

Tambahkan satu objek ke `LESSONS` di `src/lessons/lessons.ts`: teks materi, `starter`, `solution`,
dan fungsi `check`. Tes otomatis memastikan `solution` lulus dan papan kosong tidak lulus.

## Batasan versi ini

- Bahasa Arduino yang didukung: variabel, array 1 dan 2 dimensi, `#define`, fungsi, `if`, `for`, `while`, `do`,
  `switch`, `enum`, `struct`, `class` sederhana, pointer, referensi `&`, `attachInterrupt`, `String` dasar,
  `Serial`, `tone`, `millis`, `map`, `random`, `pulseIn`, serta `Servo`, `LiquidCrystal_I2C`, `DHT`,
  `Adafruit_SSD1306`, `IRremote`, `MPU6050_light`, dan `Wire` (termasuk pemindai alamat I2C dan membaca
  register MPU6050). Untuk ESP: `ledc`, `dacWrite`, `touchRead`, `BluetoothSerial`, `WiFi`, dan `WebServer`
  atau `ESP8266WebServer`. Belum ada library lain.
- Belum didukung: pewarisan class, lebih dari satu konstruktor atau fungsi bernama sama, nilai bawaan
  parameter, `new`/`delete`, dan pointer ke fungsi. `char *` diperlakukan sebagai `String`.
- Interrupt mengenal `RISING`, `FALLING`, dan `CHANGE` (mode `LOW` belum). Pin-nya mengikuti papan asli,
  contoh Uno dan Nano hanya D2 dan D3.
- Simulasi arus DC dengan pengisian kapasitor (langkah 2 ms). Induktor hanya
  mengalami perubahan arus yang lebih cepat dari yang tampak mata; lonjakannya diberi petunjuk.
- Transistor (NPN dan PNP), MOSFET kanal N, dan dioda memakai model sederhana; motor dianggap hambatan 40 Ω tanpa tegangan balik,
  sehingga lonjakan tegangan saat dimatikan tidak disimulasikan.
- ATtiny85 tidak punya Serial Monitor. Leonardo tidak bisa menjadi keyboard atau mouse USB di simulator.
- WiFi dan Bluetooth hanya tiruan di dalam browser: tidak ada jaringan sungguhan, sehingga HTTP client,
  MQTT, Blynk, dan layanan internet belum bisa. BLE, WebSocket, dan PIO belum didukung. JavaScript di halaman
  web buatan siswa tidak dijalankan; tautan, tombol `location.href`, form, dan `meta refresh` bekerja.
- Modul disederhanakan: sensor gas, tanah, suara, dan level air hanya keluaran analog (suara dianggap
  tingkat yang tetap, bukan gelombang); sensor halangan, api, dan magnet hanya keluaran digital (LOW saat
  mendeteksi); LCD dan MPU6050 di pin I2C
  bawaan board (SDA/SCL): Uno dan Nano A4/A5, Mega 20/21, ESP32 GPIO21/22, ESP32-C3 GPIO8/9,
  NodeMCU dan D1 Mini D2/D1, Pico GP4/GP5, Leonardo 2/3, ATtiny85 P0/P2, Blue Pill PB7/PB6.
- Inframerah hanya protokol NEC: tombol remote muncul di panel penerima IR, dan pemancar selalu sampai
  ke penerima. L298N
  menurunkan tegangan sekitar 1,4 V dan butuh GND bersama. Nilai `pulseIn` sensor warna hanya model,
  alat asli harus dikalibrasi.
- Pin `INPUT` yang tidak ditentukan apa pun (mengambang) terbaca acak, disertai petunjuk. Acaknya dibuat
  sama untuk waktu yang sama agar penilaian bisa diulang.
- Tiap LCD/OLED punya isi sendiri bila alamat I2C-nya berbeda (atur di panel modul). Maksimal 4 LCD,
  2 OLED, 250 komponen, dan 50.000 karakter kode.
- Tombol disederhanakan menjadi 2 kaki. Timing hanya perkiraan, tidak setara chip asli.
- Rekap guru menunjukkan rangkaian yang lulus uji, bukan bukti bahwa siswa mengerjakannya sendiri.
  Contoh jawaban bisa dilihat tanpa masuk. Kiriman yang rangkaian dan kodenya persis sama dengan contoh
  ditandai ≡ di rekap, tetapi perubahan kecil saja sudah lolos dari tanda itu. Anggap sebagai catatan
  latihan, bukan nilai ujian.
- Guru bisa mereset PIN siswa dari rekap. Kata sandi guru diganti dengan kode pemulihan yang tampil sekali
  saat kelas dibuat; tanpa kode itu dan tanpa sesi yang masih masuk, kelas tidak bisa dibuka lagi.
  Kelas lama belum punya kode: tekan "Buat kode pemulihan baru" di halaman guru.
- Maksimal 100 siswa per kelas.
