import { Oled } from '../arduino/display';
import { OrbitControls } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { useState } from 'react';
import { BOARDS, type BoardId } from '../sim/boards';
import type { Part, PartType } from '../sim/types';
import { ArduinoModel, Breadboard } from '../three/Boards';
import { Studio } from '../three/materials';
import { Throttle, canvasQuality, useLite } from '../three/quality';
import { bandColors, PartView } from '../three/Parts';
import { thumb } from './thumbs';

interface Item {
  id: string; name: string; use: string;
  facts: [string, string][];
  tip: string;
  part?: { type: PartType; pins: number[]; props?: Part['props'] };
}

const ITEMS: Item[] = [
  { id: 'arduino', name: 'Arduino Uno', use: 'Papan mikrokontroler yang menjalankan programmu.',
    facts: [['Tegangan kerja', '5 V'], ['Pin digital', '0–13, PWM di 3, 5, 6, 9, 10, 11'], ['Pin analog', 'A0–A5, resolusi 10 bit'], ['Arus per pin', 'maks. 40 mA, sebaiknya di bawah 20 mA']],
    tip: 'Hindari pin 0 dan 1 bila memakai Serial, karena keduanya jalur komunikasi ke komputer.' },
  { id: 'nano', name: 'Arduino Nano', use: 'Versi mungil Arduino Uno, bisa ditancapkan langsung ke breadboard.',
    facts: [['Tegangan kerja', '5 V'], ['Pin digital', '0–13, PWM di 3, 5, 6, 9, 10, 11'], ['Pin analog', 'A0–A7, A6 dan A7 hanya analog'], ['Chip', 'ATmega328P, sama dengan Uno']],
    tip: 'Kode untuk Uno umumnya langsung jalan di Nano. Di simulator, kakinya dihubungkan dengan kabel seperti Uno.' },
  { id: 'esp32', name: 'ESP32 DevKit', use: 'Mikrokontroler 32 bit yang cepat, dengan WiFi dan Bluetooth.',
    facts: [['Tegangan pin', '3,3 V, tidak tahan 5 V'], ['analogRead', '0–4095 (12 bit)'], ['I2C', 'SDA di GPIO21, SCL di GPIO22'], ['Hanya input', 'GPIO 34, 35, 36, 39'], ['LED di papan', 'GPIO2']],
    tip: 'Di ElektroLab, Bluetooth dicoba lewat HP virtual dan web server lewat browser virtual di bawah editor kode.' },
  { id: 'mega', name: 'Arduino Mega 2560', use: 'Arduino berukuran besar untuk projek yang butuh banyak pin.',
    facts: [['Tegangan kerja', '5 V'], ['Pin digital', '0–53, PWM di 2–13 dan 44–46'], ['Pin analog', 'A0–A15'], ['I2C', 'SDA di pin 20, SCL di pin 21']],
    tip: 'SDA dan SCL di Mega berbeda dengan Uno. Pindahkan kabel LCD atau OLED ke pin 20 dan 21.' },
  { id: 'esp32c3', name: 'ESP32-C3 Super Mini', use: 'ESP32 seukuran ibu jari dengan WiFi dan Bluetooth.',
    facts: [['Tegangan pin', '3,3 V, tidak tahan 5 V'], ['analogRead', 'GPIO0–4, 0–4095'], ['I2C', 'SDA di GPIO8, SCL di GPIO9'], ['LED di papan', 'GPIO8, menyala saat LOW']],
    tip: 'Web server bisa dicoba lewat browser virtual. Bluetooth papan ini hanya BLE, yang belum disimulasikan.' },
  { id: 'nodemcu', name: 'NodeMCU ESP8266', use: 'Papan WiFi murah yang populer untuk projek rumah pintar.',
    facts: [['Tegangan pin', '3,3 V, tidak tahan 5 V'], ['Nama pin', 'tulis D0–D8 di kode'], ['Pin analog', 'hanya A0, 0–1023'], ['I2C', 'SDA di D2, SCL di D1'], ['LED di papan', 'D4, menyala saat LOW']],
    tip: 'D3, D4, dan D8 ikut menentukan cara papan menyala. Untuk awal, pakai D1, D2, D5, D6, atau D7. Web server bisa dicoba lewat browser virtual.' },
  { id: 'pico', name: 'Raspberry Pi Pico', use: 'Mikrokontroler RP2040 yang bisa diprogram dengan Arduino IDE.',
    facts: [['Tegangan pin', '3,3 V, tidak tahan 5 V'], ['Pin digital', 'GP0–GP22 dan GP26–GP28'], ['Pin analog', 'A0–A2 (GP26–GP28)'], ['I2C', 'SDA di GP4, SCL di GP5'], ['LED di papan', 'GP25']],
    tip: 'Di simulator, Pico diprogram dengan sketch Arduino (bukan MicroPython).' },
  { id: 'leonardo', name: 'Arduino Leonardo', use: 'Seukuran Uno, tetapi chipnya punya USB sendiri.',
    facts: [['Chip', 'ATmega32U4, 16 MHz'], ['Tegangan pin', '5 V'], ['Pin digital', '0–13 dan A0–A5'], ['I2C', 'SDA di 2, SCL di 3'], ['PWM', '3, 5, 6, 9, 10, 11, 13']],
    tip: 'Papan asli bisa menjadi keyboard atau mouse USB. Fitur itu belum disimulasikan.' },
  { id: 'attiny85', name: 'ATtiny85 Digispark', use: 'Papan mungil untuk projek sederhana yang hemat tempat.',
    facts: [['Tegangan pin', '5 V'], ['Pin', 'P0–P5'], ['I2C', 'SDA di P0, SCL di P2'], ['analogRead', '0 = P5, 1 = P2, 2 = P4, 3 = P3'], ['PWM', 'P0, P1, P4'], ['LED di papan', 'P1']],
    tip: 'Tidak punya Serial Monitor. Perhatikan nomor analogRead: angkanya bukan nomor pin.' },
  { id: 'd1mini', name: 'Wemos D1 Mini', use: 'ESP8266 versi kecil dari NodeMCU.',
    facts: [['Tegangan pin', '3,3 V'], ['Pin digital', 'D0–D8'], ['Pin analog', 'A0'], ['I2C', 'SDA di D2, SCL di D1'], ['LED di papan', 'D4, menyala saat LOW']],
    tip: 'Kode untuk NodeMCU berjalan tanpa diubah, termasuk web server.' },
  { id: 'bluepill', name: 'STM32 Blue Pill', use: 'Papan ARM 32 bit yang murah dengan banyak pin.',
    facts: [['Chip', 'STM32F103C8, 72 MHz'], ['Tegangan pin', '3,3 V'], ['Nama pin', 'PA0, PB12, PC13, dan seterusnya'], ['Pin analog', 'PA0–PA7, PB0, PB1'], ['I2C', 'SDA di PB7, SCL di PB6'], ['LED di papan', 'PC13, menyala saat LOW']],
    tip: 'Sebagian pin asli tahan 5 V, tetapi simulator menganggap semuanya 3,3 V.' },
  { id: 'breadboard', name: 'Breadboard', use: 'Papan untuk merangkai tanpa solder.',
    facts: [['Kolom a–e', 'lima lubang tersambung'], ['Kolom f–j', 'lima lubang tersambung, terpisah dari a–e'], ['Jalur + dan −', 'tersambung mendatar']],
    tip: 'Dua kaki komponen di kolom yang sama berarti korslet, arus tidak melewati komponen itu.' },
  { id: 'resistor', name: 'Resistor', use: 'Membatasi arus dan membagi tegangan.',
    facts: [['Satuan', 'ohm (Ω)'], ['Polaritas', 'tidak ada, boleh dibalik'], ['Hukum Ohm', 'V = I × R']],
    tip: 'Untuk LED 5 V, nilai 220–330 Ω adalah pilihan aman.', part: { type: 'resistor', pins: [-3, 3] } },
  { id: 'led', name: 'LED', use: 'Dioda yang memancarkan cahaya.',
    facts: [['Kaki panjang', 'anoda (+)'], ['Kaki pendek', 'katoda (−)'], ['Tegangan maju', 'merah ±1,9 V, biru ±3 V'], ['Arus normal', '5–20 mA']],
    tip: 'Selalu pasang resistor seri. Tanpa itu LED cepat putus.', part: { type: 'led', pins: [-0.5, 0.5], props: { ledColor: 'merah' } } },
  { id: 'button', name: 'Tombol tekan', use: 'Sakelar yang tersambung selama ditekan.',
    facts: [['Keadaan lepas', 'terputus'], ['Ditekan', 'tersambung'], ['Di simulator', 'disederhanakan menjadi 2 kaki']],
    tip: 'Tombol asli berkaki empat: pasangan kakinya sudah tersambung dari dalam. Cek dengan multimeter.', part: { type: 'button', pins: [-1.5, 1.5] } },
  { id: 'pot', name: 'Potensiometer', use: 'Resistor yang nilainya bisa diputar.',
    facts: [['Nilai', '10 kΩ'], ['Kaki pinggir', 'ke 5V dan GND'], ['Kaki tengah', 'keluaran tegangan 0–5 V']],
    tip: 'Hubungkan kaki tengah ke pin analog untuk membaca posisi putaran.', part: { type: 'pot', pins: [-1, 0, 1], props: { pos: 0.7 } } },
  { id: 'buzzer', name: 'Buzzer aktif', use: 'Mengeluarkan bunyi saat diberi tegangan.',
    facts: [['Polaritas', 'kaki panjang (+)'], ['Tegangan', '3–5 V'], ['Kode', 'digitalWrite atau tone()']],
    tip: 'Buzzer pasif berbeda: ia hanya berbunyi bila diberi sinyal tone().', part: { type: 'buzzer', pins: [-1.5, 1.5] } },
  { id: 'ldr', name: 'LDR (sensor cahaya)', use: 'Resistor yang peka cahaya.',
    facts: [['Terang', 'hambatan kecil (ratusan Ω)'], ['Gelap', 'hambatan besar (ratusan kΩ)'], ['Rangkaian', 'pembagi tegangan dengan 10 kΩ']],
    tip: 'Nilai batas gelap tiap ruangan berbeda. Lihat angkanya di Serial Monitor dulu.', part: { type: 'ldr', pins: [-1, 1] } },
  { id: 'rgb', name: 'LED RGB', use: 'Tiga LED (merah, hijau, biru) dalam satu kubah.',
    facts: [['Kaki', 'R, GND, G, B'], ['Jenis', 'katoda bersama'], ['Resistor', 'satu untuk tiap warna']],
    tip: 'Atur campuran warna dengan analogWrite() di ketiga pin.', part: { type: 'rgb', pins: [-1.5, -0.5, 0.5, 1.5] } },
  { id: 'switch', name: 'Sakelar geser', use: 'Memilih sambungan dan tetap di posisinya.',
    facts: [['Kaki', '1, COM, 2'], ['Geser kiri', 'COM tersambung ke 1'], ['Geser kanan', 'COM tersambung ke 2']],
    tip: 'Untuk sakelar hidup/mati biasa, pakai COM dan salah satu kaki saja.', part: { type: 'switch', pins: [-1, 0, 1] } },
  { id: 'capacitor', name: 'Kapasitor', use: 'Menyimpan muatan listrik sebentar.',
    facts: [['Satuan', 'farad, biasanya µF'], ['Elektrolit', 'punya kutub, setrip menandai kaki −'], ['Waktu RC', 't = R × C'], ['Di simulator', '10, 100, 470, 1000 µF']],
    tip: 'Memasang kapasitor elektrolit terbalik pada alat asli bisa membuatnya menggembung atau meletus.', part: { type: 'capacitor', pins: [-0.5, 0.5], props: { capacitance: 1000 } } },
  { id: 'diode', name: 'Dioda', use: 'Melewatkan arus hanya ke satu arah.',
    facts: [['Anoda (+)', 'sisi tanpa garis'], ['Katoda (−)', 'sisi bergaris'], ['Tegangan maju', '±0,7 V']],
    tip: 'Dipasang terbalik di kaki motor atau relay, dioda meredam lonjakan tegangan.', part: { type: 'diode', pins: [-3, 3] } },
  { id: 'transistor', name: 'Transistor NPN', use: 'Sakelar atau penguat: arus kecil mengatur arus besar.',
    facts: [['Kaki', 'C, B, E (seperti BC547)'], ['Menyala', 'B sekitar 0,65 V di atas E'], ['Penguatan', '±100 kali'], ['Basis', 'selalu pakai resistor, ±1 kΩ']],
    tip: 'Urutan kaki transistor asli berbeda-beda. Cek datasheet tipe yang kamu pakai.', part: { type: 'transistor', pins: [-1, 0, 1] } },
  { id: 'pnp', name: 'Transistor PNP', use: 'Sakelar di sisi +: menyala saat basis ditarik rendah.',
    facts: [['Kaki', 'C, B, E (seperti BC557)'], ['Menyala', 'B sekitar 0,65 V di bawah E'], ['E', 'ke sisi +'], ['Basis', 'selalu pakai resistor, ±1 kΩ']],
    tip: 'Dengan pin Arduino, E harus di 5V (bukan 9V) supaya pin HIGH benar-benar mematikannya.', part: { type: 'pnp', pins: [-1, 0, 1] } },
  { id: 'mosfet', name: 'MOSFET N', use: 'Sakelar untuk arus besar yang diatur tegangan, hampir tanpa arus dari pin.',
    facts: [['Kaki', 'G, D, S (seperti IRLZ44N)'], ['Mulai terbuka', 'G sekitar 2 V di atas S'], ['Terbuka penuh', '±4 V'], ['Di dalamnya', 'ada dioda dari S ke D']],
    tip: 'Pilih tipe logic level, dan beri resistor 10 kΩ dari G ke GND supaya gerbangnya tidak mengambang.', part: { type: 'mosfet', pins: [-1, 0, 1] } },
  { id: 'inductor', name: 'Induktor', use: 'Kumparan kawat yang menahan perubahan arus.',
    facts: [['Satuan', 'henry, biasanya mH'], ['Saat stabil', 'seperti kawat biasa'], ['Saat diputus', 'muncul lonjakan tegangan'], ['Di simulator', '1, 10, 100 mH, dan 1 H']],
    tip: 'Pasang dioda paralel (flyback) pada kumparan, motor, atau relay yang diputus dengan transistor.', part: { type: 'inductor', pins: [-2, 2], props: { inductance: 100 } } },
  { id: 'battery', name: 'Baterai 9V', use: 'Sumber daya terpisah dari Arduino.',
    facts: [['Tegangan', '9 V'], ['Kutub', 'kabel merah +, hitam −'], ['Di simulator', 'memberi daya saat Jalankan ditekan']],
    tip: 'Bila dipakai bersama Arduino, sambungkan GND-nya. Jangan pernah sambungkan 9 V ke pin.', part: { type: 'battery', pins: [-1.5, 1.5] } },
  { id: 'motor', name: 'Motor DC', use: 'Mengubah listrik menjadi putaran.',
    facts: [['Arah', 'berbalik bila kabelnya ditukar'], ['Arus', '±100–200 mA'], ['Kendali', 'lewat transistor atau relay']],
    tip: 'Jangan sambungkan motor langsung ke pin Arduino; arusnya jauh di atas 40 mA.', part: { type: 'motor', pins: [-2, 2] } },
  { id: 'relay', name: 'Modul relay', use: 'Sakelar yang digerakkan listrik, untuk beban terpisah.',
    facts: [['Kaki', 'VCC, GND, IN, COM, NO, NC'], ['IN HIGH', 'COM tersambung ke NO'], ['IN LOW', 'COM tersambung ke NC']],
    tip: 'Sebagian modul asli aktif saat IN LOW. Jangan bereksperimen dengan listrik PLN tanpa pendamping.', part: { type: 'relay', pins: [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5] } },
  { id: 'servo', name: 'Motor servo', use: 'Motor yang bisa diarahkan ke sudut tertentu.',
    facts: [['Sudut', '0–180°'], ['Kaki', 'SIG (jingga), VCC (merah), GND (cokelat)'], ['Kode', 'Servo.h: attach(), write()']],
    tip: 'Servo asli yang besar butuh sumber daya sendiri, jangan hanya dari pin 5V Arduino.', part: { type: 'servo', pins: [-1, 0, 1] } },
  { id: 'lcd', name: 'LCD 16x2 I2C', use: 'Layar dua baris, masing-masing 16 karakter.',
    facts: [['Kaki', 'GND, VCC, SDA, SCL'], ['Arduino Uno', 'SDA di A4, SCL di A5'], ['Kode', 'LiquidCrystal_I2C.h']],
    tip: 'Jangan lupa lcd.init() dan lcd.backlight(). Pada alat asli, alamatnya bisa 0x27 atau 0x3F.', part: { type: 'lcd', pins: [-1.5, -0.5, 0.5, 1.5] } },
  { id: 'oled', name: 'OLED 128x64 I2C', use: 'Layar grafis kecil untuk teks, gambar, dan animasi.',
    facts: [['Kaki', 'GND, VCC, SCL, SDA'], ['Arduino Uno', 'SDA di A4, SCL di A5'], ['Kode', 'Adafruit_SSD1306.h']],
    tip: 'Gambar baru tampil setelah display.display(). Setel warna teks dengan setTextColor(SSD1306_WHITE).', part: { type: 'oled', pins: [-1.5, -0.5, 0.5, 1.5] } },
  { id: 'ultrasonic', name: 'Ultrasonik HC-SR04', use: 'Mengukur jarak dengan pantulan bunyi.',
    facts: [['Jangkauan', '2–400 cm'], ['Kaki', 'VCC, TRIG, ECHO, GND'], ['Rumus', 'jarak (cm) = lama pulsa µs / 58']],
    tip: 'Kirim pulsa 10 µs ke TRIG sebelum membaca ECHO dengan pulseIn().', part: { type: 'ultrasonic', pins: [-1.5, -0.5, 0.5, 1.5] } },
  { id: 'dht', name: 'Suhu DHT11', use: 'Mengukur suhu dan kelembapan udara.',
    facts: [['Suhu', '0–50 °C, ±2 °C'], ['Kelembapan', '20–90%'], ['Kode', 'DHT.h: readTemperature()']],
    tip: 'Baca paling cepat sekali tiap detik.', part: { type: 'dht', pins: [-1, 0, 1] } },
  { id: 'pir', name: 'Gerak PIR', use: 'Mendeteksi gerakan orang lewat panas tubuh.',
    facts: [['Kaki', 'VCC, OUT, GND'], ['Keluaran', 'HIGH saat ada gerakan'], ['Kode', 'digitalRead()']],
    tip: 'Sensor asli butuh waktu pemanasan sekitar satu menit.', part: { type: 'pir', pins: [-1, 0, 1] } },
  { id: 'gas', name: 'Gas MQ-2', use: 'Mendeteksi asap dan gas mudah terbakar.',
    facts: [['Kaki', 'VCC, GND, AO'], ['Keluaran', 'analog, naik saat gas bertambah'], ['Pemanas', 'boros arus, perlu pemanasan']],
    tip: 'Ini alat belajar, bukan pengganti detektor gas bersertifikat.', part: { type: 'gas', pins: [-1, 0, 1] } },
  { id: 'soil', name: 'Kelembapan tanah', use: 'Mengukur seberapa basah tanah.',
    facts: [['Kaki', 'VCC, GND, AO'], ['Tanah kering', 'nilai analog tinggi'], ['Tanah basah', 'nilai analog rendah']],
    tip: 'Elektrodanya cepat berkarat bila terus diberi daya. Nyalakan hanya saat membaca.', part: { type: 'soil', pins: [-1, 0, 1] } },
  { id: 'lm35', name: 'Suhu LM35', use: 'Mengukur suhu dengan keluaran tegangan.',
    facts: [['Kaki', 'VCC, OUT, GND'], ['Keluaran', '10 mV per 1 °C'], ['Daya', '4–30 V, pakai pin 5V'], ['Rumus (Uno)', 'suhu = analogRead × 500 / 1023']],
    tip: 'Di board 3,3 V rumusnya berbeda: ganti 500 menjadi 330, dan angka 1023 menjadi nilai ADC tertinggi board itu.', part: { type: 'lm35', pins: [-1, 0, 1] } },
  { id: 'dht22', name: 'Suhu DHT22', use: 'Seperti DHT11, tetapi lebih teliti dan jangkauannya lebih lebar.',
    facts: [['Suhu', '−40 sampai 80 °C, ±0,5 °C'], ['Kelembapan', '0–100%'], ['Kode', 'DHT dht(2, DHT22)']],
    tip: 'Baca paling cepat tiap 2 detik. Di simulator suhunya bisa diatur −10 sampai 60 °C.', part: { type: 'dht22', pins: [-1, 0, 1] } },
  { id: 'ir', name: 'Halangan inframerah', use: 'Mendeteksi benda dekat dengan pantulan cahaya inframerah.',
    facts: [['Kaki', 'VCC, GND, OUT'], ['Keluaran', 'LOW saat ada benda'], ['Jarak', '±2–30 cm, diatur lewat trimpot']],
    tip: 'Sering dipakai robot penghindar halangan. Benda hitam memantulkan sedikit cahaya sehingga sulit terdeteksi.', part: { type: 'ir', pins: [-1, 0, 1] } },
  { id: 'flame', name: 'Sensor api', use: 'Mendeteksi cahaya inframerah dari nyala api.',
    facts: [['Kaki', 'VCC, GND, DO'], ['Keluaran', 'LOW saat ada api'], ['Kode', 'digitalRead()']],
    tip: 'Ini alat belajar, bukan alarm kebakaran bersertifikat. Sinar matahari bisa membuatnya salah baca.', part: { type: 'flame', pins: [-1, 0, 1] } },
  { id: 'sound', name: 'Sensor suara', use: 'Mendeteksi kerasnya suara, misalnya tepukan.',
    facts: [['Kaki', 'VCC, GND, AO'], ['Keluaran', 'analog, naik saat suara keras'], ['Kode', 'analogRead()']],
    tip: 'Disederhanakan: sensor asli bergetar naik turun, jadi ambil nilai tertinggi dari beberapa pembacaan.', part: { type: 'sound', pins: [-1, 0, 1] } },
  { id: 'water', name: 'Level air', use: 'Mengukur seberapa jauh papan sensor terendam air.',
    facts: [['Kaki', 'S, VCC, GND'], ['Keluaran', 'analog, naik saat air naik'], ['Kering', 'mendekati 0']],
    tip: 'Jalur tembaganya mudah berkarat. Di alat asli, beri daya hanya saat membaca dan jangan rendam bagian komponennya.', part: { type: 'water', pins: [-1, 0, 1] } },
  { id: 'magnet', name: 'Magnet Hall', use: 'Mendeteksi magnet, misalnya untuk alarm pintu.',
    facts: [['Kaki', 'VCC, GND, DO'], ['Keluaran', 'LOW saat magnet dekat'], ['Kode', 'digitalRead()']],
    tip: 'Tempel magnet di daun pintu dan sensor di kusennya.', part: { type: 'magnet', pins: [-1, 0, 1] } },
  { id: 'gearmotor', name: 'Motor gearbox', use: 'Motor DC dengan roda gigi: lebih pelan tetapi tenaganya besar, cocok untuk roda robot.',
    facts: [['Tegangan', '3–6 V'], ['Arah', 'berbalik bila kabelnya ditukar'], ['Kendali', 'lewat driver seperti L298N']],
    tip: 'Jangan sambungkan langsung ke pin Arduino. Pakai driver motor dan baterai.', part: { type: 'gearmotor', pins: [-2, 2] } },
  { id: 'l298n', name: 'Driver motor L298N', use: 'Mengatur arah dan kecepatan dua motor DC dengan sinyal kecil dari Arduino.',
    facts: [['Daya motor', '5–12 V di VCC'], ['Arah', 'IN1 dan IN2 untuk motor kiri, IN3 dan IN4 untuk kanan'], ['Kecepatan', 'analogWrite() ke ENA dan ENB'], ['Keluaran', 'sekitar 1,4 V lebih rendah dari VCC']],
    tip: 'GND baterai, GND driver, dan GND Arduino harus tersambung jadi satu.', part: { type: 'l298n', pins: [-5.5, -4.5, -3.5, -2.5, -1.5, -0.5, 0.5, 1.5, 2.5, 3.5, 4.5, 5.5] } },
  { id: 'irrecv', name: 'Penerima IR', use: 'Menangkap sinyal remote inframerah.',
    facts: [['Kaki', 'OUT, VCC, GND'], ['Kode', 'IRremote.hpp: IrReceiver.decode()'], ['Protokol di simulator', 'NEC, remote 21 tombol']],
    tip: 'Setelah membaca kode, panggil IrReceiver.resume() supaya tombol berikutnya diterima.', part: { type: 'irrecv', pins: [-1, 0, 1] } },
  { id: 'irtx', name: 'Pemancar IR', use: 'Mengirim sinyal inframerah seperti remote TV.',
    facts: [['Kaki', 'SIG, VCC, GND'], ['Kode', 'IrSender.begin(3); IrSender.sendNEC()'], ['Cahaya', 'tidak terlihat mata']],
    tip: 'Kamera HP sering bisa melihat kedipan pemancar inframerah asli.', part: { type: 'irtx', pins: [-1, 0, 1] } },
  { id: 'color', name: 'Sensor warna TCS3200', use: 'Membedakan warna benda lewat saringan merah, hijau, dan biru.',
    facts: [['Kaki', 'VCC, GND, S0–S3, OUT'], ['Keluaran', 'gelombang kotak; pulsa makin pendek bila warnanya makin kuat'], ['S2 dan S3', 'LL merah, HH hijau, LH biru']],
    tip: 'Nilai tiap warna berbeda antar alat. Kalibrasi dulu dengan kertas putih dan hitam.', part: { type: 'color', pins: [-3, -2, -1, 0, 1, 2, 3] } },
  { id: 'mpu6050', name: 'Gyroscope MPU6050', use: 'Mengukur kemiringan, percepatan, dan kecepatan putar.',
    facts: [['Kaki', 'VCC, GND, SCL, SDA'], ['Arduino Uno', 'SDA di A4, SCL di A5'], ['Kode', 'MPU6050_light.h: update(), getAngleX()']],
    tip: 'Letakkan diam dan rata saat calcOffsets().', part: { type: 'mpu6050', pins: [-1.5, -0.5, 0.5, 1.5] } },
  { id: 'lcd2004', name: 'LCD 20x4 I2C', use: 'Layar empat baris, masing-masing 20 karakter.',
    facts: [['Kaki', 'GND, VCC, SDA, SCL'], ['Kode', 'LiquidCrystal_I2C lcd(0x27, 20, 4)'], ['Baris', 'setCursor(kolom, 0 sampai 3)']],
    tip: 'Teks yang melewati ujung baris 1 berlanjut ke baris 3, bukan baris 2. Atur posisi dengan setCursor().', part: { type: 'lcd2004', pins: [-1.5, -0.5, 0.5, 1.5] } },
  { id: 'touch', name: 'Sensor sentuh', use: 'Tombol tanpa ditekan: cukup disentuh jari.',
    facts: [['Kaki', 'VCC, GND, SIG'], ['Keluaran', 'HIGH saat disentuh'], ['Kode', 'digitalRead()']],
    tip: 'Bisa dipakai menggantikan tombol, tanpa resistor pull-up.', part: { type: 'touch', pins: [-1, 0, 1] } },
  { id: 'line', name: 'Sensor garis', use: 'Membedakan garis hitam dan lantai putih untuk robot line follower.',
    facts: [['Kaki', 'VCC, GND, DO'], ['Keluaran', 'HIGH di atas hitam'], ['Jarak', 'beberapa milimeter dari lantai']],
    tip: 'Modul asli punya trimpot, dan sebagian keluarannya terbalik. Cek dulu lewat Serial Monitor.', part: { type: 'line', pins: [-1, 0, 1] } },
  { id: 'vibration', name: 'Sensor getar', use: 'Mendeteksi guncangan, misalnya untuk alarm gempa sederhana.',
    facts: [['Kaki', 'VCC, GND, DO'], ['Keluaran', 'HIGH saat bergetar'], ['Kode', 'digitalRead()']],
    tip: 'Getaran asli sangat singkat. Simpan kejadiannya di variabel supaya tidak terlewat.', part: { type: 'vibration', pins: [-1, 0, 1] } },
  { id: 'rain', name: 'Sensor hujan', use: 'Mendeteksi tetes air di permukaan papan.',
    facts: [['Kaki', 'VCC, GND, AO'], ['Kering', 'nilai analog tinggi'], ['Basah', 'nilai analog rendah']],
    tip: 'Papan sensornya cepat berkarat bila terus diberi daya.', part: { type: 'rain', pins: [-1, 0, 1] } },
  { id: 'joystick', name: 'Joystick', use: 'Tuas dua arah dengan tombol, untuk mengendalikan robot atau permainan.',
    facts: [['Kaki', 'GND, VCC, VRx, VRy, SW'], ['Tengah', 'analogRead sekitar 512'], ['SW', 'LOW saat ditekan, pakai INPUT_PULLUP']],
    tip: 'Posisi tengah joystick asli tidak selalu pas 512. Beri rentang toleransi di kode.', part: { type: 'joystick', pins: [-2, -1, 0, 1, 2] } },
];

const LCD_DEMO = { lines: ['Halo, ElektroLab!', 'Suhu    : 28.0 C', 'Lembap  : 65 %', 'Status  : Aman'], backlight: true };
const OLED_DEMO = (() => {
  const oled = new Oled();
  const run = (method: string, args: number[] = [], text = '') => oled.command(method, args, text, undefined, 0);
  run('begin');
  run('setTextColor', [1]);
  run('setTextSize', [2]);
  run('setCursor', [16, 6]);
  run('print', [], 'Halo!');
  run('setTextSize', [1]);
  run('setCursor', [16, 28]);
  run('print', [], 'ElektroLab');
  run('drawRoundRect', [4, 0, 120, 42, 6, 1]);
  for (let i = 0; i < 5; i++) run('fillCircle', [24 + i * 20, 54, 2 + i, 1]);
  run('display');
  return oled.view(0);
})();

function ColorCode() {
  const [a, setA] = useState(2);
  const [b, setB] = useState(2);
  const [m, setM] = useState(1);
  const names = ['hitam', 'cokelat', 'merah', 'jingga', 'kuning', 'hijau', 'biru', 'ungu', 'abu-abu', 'putih'];
  const ohms = (a * 10 + b) * 10 ** m;
  const colors = bandColors(ohms);
  const pick = (label: string, value: number, set: (n: number) => void, max = 10, min = 0) => (
    <label>{label}
      <select value={value} onChange={(e) => set(Number(e.target.value))}>
        {names.slice(min, max).map((n, i) => <option key={n} value={i + min}>{n}</option>)}
      </select>
    </label>
  );
  return (
    <div className="colorcode">
      <h3>Hitung kode warna</h3>
      <div className="res" aria-hidden="true">{colors.map((c, i) => <i key={i} style={{ background: c }} />)}</div>
      <div className="row">{pick('Gelang 1', a, setA, 10, 1)}{pick('Gelang 2', b, setB)}{pick('Pengali', m, setM, 7)}</div>
      <p className="value">{ohms.toLocaleString('id-ID')} Ω ±5%</p>
    </div>
  );
}

export function Catalog() {
  const [id, setId] = useState('led');
  const lite = useLite();
  const item = ITEMS.find((i) => i.id === id)!;
  const boardId: BoardId | null = id === 'arduino' ? 'uno' : id in BOARDS ? (id as BoardId) : null;
  const wide = boardId ? BOARDS[boardId].body.w : 0;
  const view = boardId ? { pos: [0, 30, 26], min: 10, y: 0, far: wide > 30 ? 1.3 : wide < 18 ? 0.75 : 1 }
    : id === 'mosfet' ? { pos: [8, 10, 15], min: 7, y: 3.2 } : id === 'battery' ? { pos: [10, 13, 20], min: 10, y: 3 } : id === 'relay' || id === 'motor' || id === 'capacitor' || id === 'rgb' ? { pos: [7, 9, 13], min: 6, y: 1.8 } : id === 'breadboard' ? { pos: [0, 32, 28], min: 12, y: 0 }
    : id === 'lcd' ? { pos: [8, 12, 27], min: 10, y: 3 } : id === 'oled' ? { pos: [6, 11, 21], min: 8, y: 3.5 } : id === 'ultrasonic' || id === 'servo' ? { pos: [9, 11, 16], min: 8, y: 1.5 }
    : id === 'lcd2004' ? { pos: [9, 15, 32], min: 12, y: 5 } : id === 'l298n' ? { pos: [8, 17, 17], min: 10, y: 1.5 } : id === 'gearmotor' ? { pos: [7, 9, 17], min: 8, y: 2.5 }
    : id === 'joystick' || id === 'color' || id === 'rain' ? { pos: [9, 14, 15], min: 9, y: 2.5 }
    : ['dht', 'pir', 'gas', 'soil', 'dht22', 'ir', 'flame', 'sound', 'water', 'magnet', 'irrecv', 'irtx', 'mpu6050', 'touch', 'line', 'vibration'].includes(id) ? { pos: [8, 9, 14], min: 7, y: 2 } : { pos: [6, 7, 10], min: 5, y: 0.8 };
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return (
    <main className="catalog">
      <nav aria-label="Daftar komponen">
        {ITEMS.map((i) => (
          <button key={i.id} aria-pressed={i.id === id} onClick={() => setId(i.id)}>
            <img src={thumb(i.id === 'arduino' ? 'uno' : i.id)} alt="" />
            {i.name}
          </button>
        ))}
      </nav>
      <div className="viewer" aria-label={`Model 3D ${item.name}. Seret untuk memutar.`}>
        <Canvas key={`${id}${lite}`} {...canvasQuality(lite, false)} camera={{ fov: 38, position: view.pos.map((v) => v * ('far' in view ? view.far! : 1)) as [number, number, number] }}>
          <Throttle />
          <color attach="background" args={['#1f3a52']} />
          <Studio intensity={1.1} />
          <hemisphereLight args={['#dfeeff', '#2a3f52', 0.4]} />
          <directionalLight position={[8, 20, 12]} intensity={1.5} />
          {boardId && <group position={[-BOARDS[boardId].body.x, 0, -BOARDS[boardId].body.z]}><ArduinoModel board={boardId} powered /></group>}
          {id === 'breadboard' && <Breadboard />}
          {item.part && (
            <PartView
              part={{ id: 'demo', type: item.part.type, pins: [], props: item.part.props ?? {} }}
              positions={item.part.pins.map((x, i) => [x, id === 'led' && i === 0 ? -2 : -1, 0])}
              current={id === 'led' ? 0.006 : 0} channels={id === 'rgb' ? [0.006, 0, 0.006] : undefined}
              voltage={id === 'motor' || id === 'gearmotor' ? 5 : 0}
              powered screen={id === 'oled' ? OLED_DEMO : id === 'lcd2004' ? LCD_DEMO : { lines: ['Halo, ElektroLab', 'Suhu: 28.0 C'], backlight: true }}
            />
          )}
          <OrbitControls autoRotate={!calm} autoRotateSpeed={1.2} target={[0, view.y, 0]} minDistance={view.min} maxDistance={80} />
        </Canvas>
      </div>
      <article>
        <h2>{item.name}</h2>
        <p>{item.use}</p>
        <dl>{item.facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <p className="hint">{item.tip}</p>
        {id === 'resistor' && <ColorCode />}
      </article>
    </main>
  );
}
