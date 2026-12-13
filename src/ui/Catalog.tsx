import { OrbitControls } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { useState } from 'react';
import { ARD } from '../sim/board';
import type { Part, PartType } from '../sim/types';
import { ArduinoModel, Breadboard } from '../three/Boards';
import { bandColors, PartView } from '../three/Parts';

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
  { id: 'servo', name: 'Motor servo', use: 'Motor yang bisa diarahkan ke sudut tertentu.',
    facts: [['Sudut', '0–180°'], ['Kaki', 'SIG (jingga), VCC (merah), GND (cokelat)'], ['Kode', 'Servo.h: attach(), write()']],
    tip: 'Servo asli yang besar butuh sumber daya sendiri, jangan hanya dari pin 5V Arduino.', part: { type: 'servo', pins: [-1, 0, 1] } },
  { id: 'lcd', name: 'LCD 16x2 I2C', use: 'Layar dua baris, masing-masing 16 karakter.',
    facts: [['Kaki', 'GND, VCC, SDA, SCL'], ['Arduino Uno', 'SDA di A4, SCL di A5'], ['Kode', 'LiquidCrystal_I2C.h']],
    tip: 'Jangan lupa lcd.init() dan lcd.backlight(). Pada alat asli, alamatnya bisa 0x27 atau 0x3F.', part: { type: 'lcd', pins: [-1.5, -0.5, 0.5, 1.5] } },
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
];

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
  const item = ITEMS.find((i) => i.id === id)!;
  const view = id === 'arduino' ? { pos: [0, 30, 26], min: 12, y: 0 } : id === 'breadboard' ? { pos: [0, 32, 28], min: 12, y: 0 }
    : id === 'lcd' ? { pos: [8, 12, 27], min: 10, y: 3 } : id === 'ultrasonic' || id === 'servo' ? { pos: [9, 11, 16], min: 8, y: 1.5 }
    : ['dht', 'pir', 'gas', 'soil'].includes(id) ? { pos: [8, 9, 14], min: 7, y: 2 } : { pos: [6, 7, 10], min: 5, y: 0.8 };
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return (
    <main className="catalog">
      <nav aria-label="Daftar komponen">
        {ITEMS.map((i) => <button key={i.id} aria-pressed={i.id === id} onClick={() => setId(i.id)}>{i.name}</button>)}
      </nav>
      <div className="viewer" aria-label={`Model 3D ${item.name}. Seret untuk memutar.`}>
        <Canvas key={id} dpr={[1, 2]} camera={{ fov: 38, position: view.pos as [number, number, number] }}>
          <color attach="background" args={['#285a86']} />
          <hemisphereLight args={['#ffffff', '#33516b', 1.3]} />
          <directionalLight position={[8, 20, 12]} intensity={1.4} />
          {id === 'arduino' && <group position={[-ARD.x, 0, 0]}><ArduinoModel powered /></group>}
          {id === 'breadboard' && <Breadboard />}
          {item.part && (
            <PartView
              part={{ id: 'demo', type: item.part.type, pins: [], props: item.part.props ?? {} }}
              positions={item.part.pins.map((x, i) => [x, id === 'led' && i === 0 ? -2 : -1, 0])}
              current={id === 'led' ? 0.006 : 0}
              powered screen={{ lines: ['Halo, ElektroLab', 'Suhu: 28.0 C'], backlight: true }}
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
