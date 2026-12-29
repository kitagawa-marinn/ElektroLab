// Laci komponen: alat, pencarian, gambar tiap komponen, serta pengaturan papan.
import { useRef, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { BOARD_IDS, BOARDS, type BoardId } from '../sim/boards';
import type { PartType } from '../sim/types';
import { PART_NAME, useBoard, useParts, useStore } from '../store';
import { Icon } from './icons';
import { thumb } from './thumbs';

/** [jenis, nama di laci, kata kunci pencarian] */
type Item = [PartType, string, string];
const SHELVES: { title: string; items: Item[] }[] = [
  { title: 'Dasar', items: [
    ['resistor', 'Resistor', 'hambatan ohm'], ['led', 'LED', 'lampu cahaya'], ['rgb', 'LED RGB', 'lampu warna'],
    ['button', 'Tombol', 'push button tekan'], ['switch', 'Sakelar', 'saklar switch geser'], ['pot', 'Potensio', 'potensiometer putar volume'],
    ['joystick', 'Joystick', 'tuas analog game kendali ky-023'],
  ] },
  { title: 'Elektronika', items: [
    ['capacitor', 'Kapasitor', 'kondensator farad'], ['diode', 'Dioda', 'penyearah satu arah'], ['transistor', 'Transistor', 'npn penguat'],
    ['pnp', 'PNP', 'transistor pnp bc557 high side'], ['mosfet', 'MOSFET', 'mosfet fet irlz44n irf540 daya'], ['inductor', 'Induktor', 'kumparan lilitan coil henry'],
    ['relay', 'Relay', 'relai listrik'], ['l298n', 'Driver L298N', 'motor driver robot h-bridge'], ['battery', 'Baterai 9V', 'sumber daya'],
  ] },
  { title: 'Sensor', items: [
    ['ldr', 'LDR', 'cahaya gelap terang'], ['ultrasonic', 'Ultrasonik', 'jarak hc-sr04 parkir'], ['dht', 'Suhu', 'dht11 temperatur kelembapan udara'],
    ['pir', 'Gerak', 'pir orang maling'], ['gas', 'Gas', 'asap mq-2 kebocoran'], ['soil', 'Tanah', 'kelembapan siram tanaman air'],
    ['lm35', 'LM35', 'suhu temperatur panas analog'], ['dht22', 'DHT22', 'suhu temperatur kelembapan udara am2302'],
    ['ir', 'Halangan', 'inframerah infrared obstacle robot benda'], ['flame', 'Api', 'flame kebakaran'],
    ['sound', 'Suara', 'mikrofon tepuk bunyi ky-038'], ['water', 'Level air', 'hujan banjir tandon ketinggian'],
    ['magnet', 'Magnet', 'hall reed pintu jendela'],
    ['irrecv', 'Penerima IR', 'ir receiver remote inframerah tsop vs1838'], ['color', 'Warna', 'sensor warna color tcs3200'],
    ['mpu6050', 'Gyroscope', 'mpu6050 akselerometer kemiringan sudut'], ['line', 'Garis', 'line follower tcrt5000 robot'],
    ['touch', 'Sentuh', 'touch ttp223 kapasitif'], ['vibration', 'Getar', 'vibration sw-420 gempa guncangan'], ['rain', 'Hujan', 'rain tetes air cuaca'],
  ] },
  { title: 'Keluaran', items: [
    ['buzzer', 'Buzzer', 'bunyi suara alarm'], ['motor', 'Motor DC', 'kipas dinamo putar roda'], ['gearmotor', 'Gearbox', 'motor gearbox tt dc roda robot mobil'], ['irtx', 'Pemancar IR', 'ir transmitter remote inframerah'], ['servo', 'Servo', 'palang sudut motor'],
    ['lcd', 'LCD 16x2', 'layar teks i2c'], ['lcd2004', 'LCD 20x4', 'layar teks i2c 2004'], ['oled', 'OLED', 'layar gambar animasi'],
  ] },
];
const FILTERS = ['Semua', ...SHELVES.map((s) => s.title)];

function BoardBar() {
  const { resetView, clearBoard, setBoard } = useStore(useShallow((s) => ({ resetView: s.resetView, clearBoard: s.clearBoard, setBoard: s.setBoard })));
  const parts = useParts();
  const board = useBoard();
  const fileInput = useRef<HTMLInputElement>(null);
  const exportCircuit = () => {
    const { name, text } = useStore.getState().exportFile();
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const importCircuit = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 200_000) return useStore.setState({ notice: 'Impor gagal: file terlalu besar.' });
    if (parts.length && !confirm('Ganti rangkaian dan kode di papan dengan isi file?')) return;
    useStore.getState().importFile(await file.text());
  };
  return (
    <div className="boardbar" role="group" aria-label="Papan">
      <label className="board">
        <img src={thumb(board)} alt="" />
        <select value={board} aria-label="Jenis board" onChange={(e) => setBoard(e.target.value as BoardId)}>
          {BOARD_IDS.map((id) => <option key={id} value={id}>{BOARDS[id].short}</option>)}
        </select>
      </label>
      <div className="files">
        <button onClick={resetView} title="Atur ulang pandangan"><Icon name="center" />Pusatkan</button>
        <button onClick={() => { if (parts.length && confirm('Cabut semua komponen dari papan?')) clearBoard(); }} title="Cabut semua komponen"><Icon name="clear" />Kosongkan</button>
        <button onClick={exportCircuit} title="Simpan rangkaian ke file"><Icon name="save" />Ekspor</button>
        <button onClick={() => fileInput.current?.click()} title="Buka rangkaian dari file"><Icon name="open" />Impor</button>
      </div>
      <input ref={fileInput} type="file" accept=".json,application/json" hidden
        onChange={(e) => { void importCircuit(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}

/**
 * Di meja lebar, laci selalu tampil di kiri. Di meja sempit (HP) hanya bilah alat yang tampil
 * dan laci dibuka sebagai lembar dari bawah; semua diatur lewat CSS.
 */
export function Tray({ open, setOpen, inspector }: { open: boolean; setOpen: (open: boolean) => void; inspector: ReactNode }) {
  const { tool, setTool } = useStore(useShallow((s) => ({ tool: s.tool, setTool: s.setTool })));
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('Semua');
  const q = query.trim().toLowerCase();
  // saat mencari, semua kelompok ikut dicari
  const shelves = SHELVES
    .filter((s) => q || filter === 'Semua' || s.title === filter)
    .map((s) => ({ ...s, items: s.items.filter(([type, label, words]) => !q || `${label} ${PART_NAME[type]} ${words}`.toLowerCase().includes(q)) }))
    .filter((s) => s.items.length);
  const pick = (type: PartType) => { setTool(type); setOpen(false); setQuery(''); };
  return (
    <div className="tray">
      {inspector}
      <div className="dock" role="toolbar" aria-label="Alat">
        <button aria-pressed={tool === 'select'} onClick={() => setTool('select')} title="Pilih komponen di papan"><Icon name="pointer" />Pilih</button>
        <button aria-pressed={tool === 'wire'} onClick={() => setTool('wire')} title="Pasang kabel jumper"><img src={thumb('wire')} alt="" />Kabel</button>
        <button aria-pressed={tool === 'delete'} onClick={() => setTool('delete')} title="Cabut komponen atau kabel"><Icon name="trash" />Hapus</button>
        <button className="open-drawer" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="plus" />Komponen</button>
      </div>
      {open && <div className="backdrop" onClick={() => setOpen(false)} />}
      <div className={open ? 'drawer open' : 'drawer'} role="group" aria-label="Laci komponen">
        <div className="drawer-head">
          <h3>Komponen</h3>
          <button onClick={() => setOpen(false)}>Tutup</button>
        </div>
        <input type="search" className="find" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari: lampu, jarak…" aria-label="Cari komponen" />
        <div className="cats" role="group" aria-label="Kelompok komponen">
          {FILTERS.map((f) => <button key={f} aria-pressed={!q && filter === f} onClick={() => { setFilter(f); setQuery(''); }}>{f}</button>)}
        </div>
        <div className="shelves">
          {shelves.map((shelf) => (
            <section key={shelf.title} aria-label={shelf.title}>
              <h4>{shelf.title}</h4>
              <div className="cells">
                {shelf.items.map(([type, label]) => (
                  <button key={type} className="cell" aria-pressed={tool === type} title={PART_NAME[type]} onClick={() => pick(type)}>
                    <img src={thumb(type)} alt="" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </section>
          ))}
          {!shelves.length && <p className="muted none">Tidak ada komponen “{query}”. Coba kata lain, misalnya “lampu” atau “layar”.</p>}
        </div>
        <BoardBar />
      </div>
    </div>
  );
}
