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
  const view = id === 'arduino' ? { pos: [0, 30, 26], min: 12 } : id === 'breadboard' ? { pos: [0, 32, 28], min: 12 } : { pos: [6, 7, 10], min: 5 };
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
            />
          )}
          <OrbitControls autoRotate={!calm} autoRotateSpeed={1.2} target={[0, item.part ? 0.8 : 0, 0]} minDistance={view.min} maxDistance={80} />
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
