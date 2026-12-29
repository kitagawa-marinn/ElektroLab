// Bilah alat, inspektur ("multimeter"), dan pesan di atas meja 3D.
import { REMOTE_KEYS } from '../arduino/ir';
import { describePin } from '../sim/board';
import { R_BUZZER, R_MOTOR, type Reading } from '../sim/circuit';
import { I2C_ADDRESSES, ldrOhms, type LedColor, type Part } from '../sim/types';
import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { PART_NAME, useBoard, useParts, useStore, WIRE_COLORS, type Tool } from '../store';
import { thumb } from './thumbs';
import { Tray } from './Tray';
import { MODULE_PINS, type PartProps, type PartType } from '../sim/types';
import { Bench } from '../three/Bench';
import { LED_HEX } from '../three/Parts';
import { ScreenView } from './ScreenView';

const moduleHelp = (type: PartType): [string] => [`Klik lubang paling kiri. Kaki: ${MODULE_PINS[type]!.join(', ')}.`];

const INVERTED = 'Keluarannya terbalik: LOW saat mendeteksi, HIGH saat tidak.';
/** kotak centang untuk sensor yang hanya tahu "ada" atau "tidak ada": [tulisan, catatan] */
const DETECT: Partial<Record<PartType, [string, string?]>> = {
  ir: ['Ada benda di depan sensor', INVERTED], flame: ['Ada api di dekat sensor', INVERTED], magnet: ['Magnet didekatkan ke sensor', INVERTED],
  touch: ['Sensor disentuh jari', 'HIGH saat disentuh.'], line: ['Sensor di atas garis hitam', 'HIGH di atas hitam, LOW di atas putih.'],
  vibration: ['Sensor diguncang', 'HIGH saat ada getaran.'], joystick: ['Tombol joystick ditekan', 'SW menarik ke GND: pakai pinMode INPUT_PULLUP.'],
};
/** keterangan tambahan di panel komponen */
const NOTES: Partial<Record<PartType, string>> = {
  l298n: 'VCC 5–12 V (boleh baterai 9V). GND harus satu dengan GND Arduino. Tanpa kabel di ENA/ENB, motor selalu aktif seperti memakai jumper.',
  irrecv: 'Di kode pakai library IRremote. Tombol remote bisa ditekan saat rangkaian berjalan.',
  irtx: 'Kirim dengan IrSender.sendNEC(). Sinyalnya sampai ke penerima IR yang ada di papan.',
  color: 'S0 dan S1 mengatur skala, S2 dan S3 memilih warna yang dibaca, lalu hasilnya diukur dengan pulseIn(OUT, LOW).',
  pnp: 'Kebalikan NPN: E ke sisi +, dan menyala saat B lebih rendah dari E (pin LOW). Selalu pakai resistor basis.',
  mosfet: 'Gerbang (G) diatur tegangan, bukan arus. Beban dipasang antara + dan D, S ke GND. Tambahkan resistor 10 kΩ dari G ke GND.',
  inductor: 'Menyimpan energi sebagai medan magnet dan menahan perubahan arus. Perubahannya lebih cepat dari yang bisa dilihat mata.',
  mpu6050: 'Di kode pakai library MPU6050_light. SDA dan SCL ke pin I2C board.',
};
const SURFACES: [string, string][] = [['#d62828', 'merah'], ['#2b9348', 'hijau'], ['#1d4ed8', 'biru'], ['#f2c200', 'kuning'], ['#f4f4f0', 'putih'], ['#14161a', 'hitam']];
const percent = (v: number) => `${Math.round(v * 100)}%`;
const degrees = (v: number) => `${v}°`;
/** penggeser untuk "dunia nyata" di sekitar sensor */
const CONTROLS: Partial<Record<PartType, { key: keyof PartProps; label: string; min: number; max: number; step: number; show: (v: number) => string }[]>> = {
  ultrasonic: [{ key: 'distance', label: 'Jarak benda', min: 2, max: 200, step: 1, show: (v) => `${v} cm` }],
  dht: [
    { key: 'temperature', label: 'Suhu', min: 0, max: 50, step: 1, show: (v) => `${v} °C` },
    { key: 'humidity', label: 'Kelembapan', min: 20, max: 90, step: 1, show: (v) => `${v}%` },
  ],
  gas: [{ key: 'gas', label: 'Kadar gas', min: 0, max: 1, step: 0.01, show: (v) => `${Math.round(v * 100)}%` }],
  soil: [{ key: 'moisture', label: 'Air di tanah', min: 0, max: 1, step: 0.01, show: (v) => `${Math.round(v * 100)}%` }],
  lm35: [{ key: 'temperature', label: 'Suhu', min: 0, max: 100, step: 1, show: (v) => `${v} °C` }],
  dht22: [
    { key: 'temperature', label: 'Suhu', min: -10, max: 60, step: 0.5, show: (v) => `${v} °C` },
    { key: 'humidity', label: 'Kelembapan', min: 0, max: 100, step: 0.5, show: (v) => `${v}%` },
  ],
  sound: [{ key: 'sound', label: 'Kerasnya suara', min: 0, max: 1, step: 0.01, show: (v) => `${Math.round(v * 100)}%` }],
  water: [{ key: 'level', label: 'Sensor terendam', min: 0, max: 1, step: 0.01, show: (v) => `${Math.round(v * 100)}%` }],
  rain: [{ key: 'rain', label: 'Air di sensor', min: 0, max: 1, step: 0.01, show: percent }],
  mpu6050: [
    { key: 'angleX', label: 'Miring X', min: -90, max: 90, step: 1, show: degrees },
    { key: 'angleY', label: 'Miring Y', min: -90, max: 90, step: 1, show: degrees },
    { key: 'angleZ', label: 'Putar Z', min: -180, max: 180, step: 1, show: degrees },
  ],
  joystick: [
    { key: 'x', label: 'Tuas kiri–kanan', min: 0, max: 1, step: 0.01, show: percent },
    { key: 'y', label: 'Tuas atas–bawah', min: 0, max: 1, step: 0.01, show: percent },
  ],
};
export const RESISTORS = [100, 220, 330, 1000, 4700, 10000, 100000];
export const formatOhms = (r: number) => (r >= 1000 ? `${+(r / 1000).toFixed(1)} kΩ` : `${Math.round(r)} Ω`);
const CAPACITORS = [10, 100, 470, 1000];
const INDUCTORS: [number, string][] = [[1, '1 mH'], [10, '10 mH'], [100, '100 mH'], [1000, '1 H']];

const HELP: Record<Tool, [string, string?]> = {
  select: ['Klik komponen di papan untuk melihat dan mengaturnya.'],
  delete: ['Klik komponen atau kabel yang ingin dicabut.'],
  wire: ['Klik lubang awal.', 'Klik lubang tujuan.'],
  resistor: ['Klik lubang untuk kaki pertama.', 'Klik lubang untuk kaki kedua.'],
  led: ['Klik lubang untuk anoda (+, kaki panjang).', 'Klik lubang untuk katoda (−).'],
  button: ['Klik lubang untuk kaki pertama.', 'Klik lubang untuk kaki kedua.'],
  pot: ['Klik lubang paling kiri. Memakai 3 kolom.'],
  buzzer: ['Klik lubang untuk kaki (+).', 'Klik lubang untuk kaki (−).'],
  ldr: ['Klik lubang untuk kaki pertama.', 'Klik lubang untuk kaki kedua.'],
  servo: moduleHelp('servo'), lcd: moduleHelp('lcd'), oled: moduleHelp('oled'), ultrasonic: moduleHelp('ultrasonic'), dht: moduleHelp('dht'),
  pir: moduleHelp('pir'), gas: moduleHelp('gas'), soil: moduleHelp('soil'),
  lm35: moduleHelp('lm35'), dht22: moduleHelp('dht22'), ir: moduleHelp('ir'), flame: moduleHelp('flame'), sound: moduleHelp('sound'),
  water: moduleHelp('water'), magnet: moduleHelp('magnet'),
  rgb: moduleHelp('rgb'), switch: moduleHelp('switch'), relay: moduleHelp('relay'), transistor: moduleHelp('transistor'),
  pnp: moduleHelp('pnp'), mosfet: moduleHelp('mosfet'), inductor: ['Klik lubang untuk kaki pertama.', 'Klik lubang untuk kaki kedua.'],
  capacitor: ['Klik lubang untuk kaki (+).', 'Klik lubang untuk kaki (−).'],
  diode: ['Klik lubang untuk anoda (+).', 'Klik lubang untuk katoda (−, sisi bergaris).'],
  battery: ['Klik lubang untuk kutub (+) baterai, misalnya jalur +.', 'Klik lubang untuk kutub (−).'],
  motor: ['Klik lubang untuk kabel pertama motor.', 'Klik lubang untuk kabel kedua.'],
  gearmotor: ['Klik lubang untuk kabel pertama motor.', 'Klik lubang untuk kabel kedua.'],
  l298n: moduleHelp('l298n'), irrecv: moduleHelp('irrecv'), irtx: moduleHelp('irtx'), color: moduleHelp('color'), mpu6050: moduleHelp('mpu6050'),
  lcd2004: moduleHelp('lcd2004'), touch: moduleHelp('touch'), line: moduleHelp('line'), vibration: moduleHelp('vibration'), rain: moduleHelp('rain'),
  joystick: moduleHelp('joystick'),
};

function Options() {
  const { tool, ohms, ledColor, wireColor, capacitance, setOption } = useStore(useShallow((s) => ({ tool: s.tool, ohms: s.ohms, ledColor: s.ledColor, wireColor: s.wireColor, capacitance: s.capacitance, setOption: s.setOption })));
  if (tool === 'capacitor')
    return (
      <label className="options">Nilai
        <select value={capacitance} onChange={(e) => setOption({ capacitance: Number(e.target.value) })}>
          {CAPACITORS.map((c) => <option key={c} value={c}>{c} µF</option>)}
        </select>
      </label>
    );
  if (tool === 'resistor')
    return (
      <label className="options">Nilai
        <select value={ohms} onChange={(e) => setOption({ ohms: Number(e.target.value) })}>
          {RESISTORS.map((r) => <option key={r} value={r}>{formatOhms(r)}</option>)}
        </select>
      </label>
    );
  if (tool === 'led')
    return (
      <div className="options">Warna
        {(Object.keys(LED_HEX) as LedColor[]).map((c) => (
          <button key={c} className="swatch" style={{ background: LED_HEX[c] }} aria-pressed={ledColor === c} aria-label={c} title={c} onClick={() => setOption({ ledColor: c })} />
        ))}
      </div>
    );
  if (tool === 'wire')
    return (
      <div className="options">Warna
        {WIRE_COLORS.map((c) => (
          <button key={c} className="swatch" style={{ background: c }} aria-pressed={wireColor === c} aria-label={`warna ${c}`} onClick={() => setOption({ wireColor: c })} />
        ))}
      </div>
    );
  return null;
}

const volts = (v: number) => `${v.toFixed(2)} V`;
const amps = (a: number) => `${(a * 1000).toFixed(1)} mA`;

/** angka "multimeter" tiap jenis komponen: [nilai, keterangan] */
function measure(part: Part, r: Reading, volt: (id: string) => number): string[][] {
  if (part.type === 'pot') return [[volts(r.v), ''], [volts(volt(part.pins[1])), 'di tengah']];
  if (part.type === 'transistor') return [[volts(r.v), 'C ke E'], [amps(r.i), 'kolektor'], [amps(r.ib ?? 0), 'basis']];
  if (part.type === 'pnp') return [[volts(r.v), 'E ke C'], [amps(r.i), 'kolektor'], [amps(r.ib ?? 0), 'basis']];
  if (part.type === 'mosfet') return [[volts(r.v), 'D ke S'], [amps(r.i), 'drain'], [volts(r.ib ?? 0), 'gerbang']];
  if (part.type === 'rgb') return ['merah', 'hijau', 'biru'].map((name, k) => [amps(r.channels?.[k] ?? 0), name]);
  if (part.type === 'switch') return [];
  // arus baterai keluar dari kutub +, jadi tandanya dibalik
  if (part.type === 'battery') return [[volts(r.v), ''], [amps(-r.i), 'keluar']];
  return [[volts(r.v), ''], [amps(r.i), '']];
}

function Inspector({ part }: { part: Part }) {
  const { patchPart, pressRemote, removePart, select, running } = useStore(useShallow((s) => ({ patchPart: s.patchPart, pressRemote: s.pressRemote, removePart: s.removePart, select: s.select, running: s.running })));
  const board = useBoard();
  // hanya keadaan komponen ini yang membuat panelnya digambar ulang
  const r = useStore((s) => s.live.readings.get(part.id));
  const burned = useStore((s) => s.live.burned.has(part.id));
  const powered = useStore((s) => s.live.powered.has(part.id));
  const engaged = useStore((s) => s.live.engaged.has(part.id));
  const angle = useStore((s) => s.live.angles.get(part.id));
  const screen = useStore((s) => s.live.screens.get(part.id));
  const names = MODULE_PINS[part.type];
  const isModule = !!names && !['pot', 'transistor', 'pnp', 'mosfet', 'rgb', 'switch', 'relay'].includes(part.type);
  const meter = part.type !== 'wire' && !isModule && part.type !== 'relay' && part.type !== 'switch';
  return (
    <aside className="inspector" aria-label="Komponen terpilih">
      <header>
        <h3>{PART_NAME[part.type]}</h3>
        <button className="ghost" onClick={() => select(null)}>Tutup</button>
      </header>
      <p className="muted">
        {names ? part.pins.map((q, i) => `${names[i]} di ${q.slice(2)}`).join(', ') : part.pins.map((q) => describePin(q, board)).join(' ke ')}
      </p>
      {(isModule || part.type === 'relay') && (
        <p className={running && powered ? 'power-on' : 'muted'}>
          {!running ? 'Jalankan untuk menyalakan' : powered ? 'Modul mendapat daya' : 'Belum ada daya: periksa VCC dan GND'}
          {part.type === 'servo' && running && angle !== undefined ? `, sudut ${angle}°` : ''}
          {part.type === 'relay' && running && powered ? (engaged ? ', COM tersambung ke NO' : ', COM tersambung ke NC') : ''}
        </p>
      )}
      {running && screen && <ScreenView screen={screen} />}
      {(I2C_ADDRESSES[part.type]?.length ?? 0) > 1 && (
        <label>Alamat I2C
          <select value={part.props.address ?? I2C_ADDRESSES[part.type]![0]} onChange={(e) => patchPart(part.id, { address: Number(e.target.value) })}>
            {I2C_ADDRESSES[part.type]!.map((a) => <option key={a} value={a}>0x{a.toString(16).toUpperCase()}</option>)}
          </select>
        </label>
      )}
      {CONTROLS[part.type]?.map((c) => (
        <label key={c.key}>{c.label}: {c.show(Number(part.props[c.key] ?? 0))}
          <input type="range" min={c.min} max={c.max} step={c.step} value={Number(part.props[c.key] ?? 0)}
            onChange={(e) => patchPart(part.id, { [c.key]: Number(e.target.value) })} />
        </label>
      ))}
      {part.type === 'pir' && (
        <label className="check"><input type="checkbox" checked={!!part.props.motion} onChange={(e) => patchPart(part.id, { motion: e.target.checked })} /> Ada gerakan di depan sensor</label>
      )}
      {DETECT[part.type] && (
        <>
          <label className="check"><input type="checkbox" checked={!!part.props.detected} onChange={(e) => patchPart(part.id, { detected: e.target.checked })} /> {DETECT[part.type]![0]}</label>
          <p className="muted">{DETECT[part.type]![1]}</p>
        </>
      )}
      {part.type === 'joystick' && <button className="btn" onClick={() => patchPart(part.id, { x: 0.5, y: 0.5 })}>Lepas tuas ke tengah</button>}
      {part.type === 'color' && (
        <div className="options">Warna benda
          {SURFACES.map(([hex, name]) => (
            <button key={hex} className="swatch" style={{ background: hex }} aria-pressed={part.props.color === hex} aria-label={name} title={name} onClick={() => patchPart(part.id, { color: hex })} />
          ))}
          <input type="color" aria-label="Warna lain" value={part.props.color ?? '#d62828'} onChange={(e) => patchPart(part.id, { color: e.target.value })} />
        </div>
      )}
      {part.type === 'irrecv' && (
        <div className="remote" role="group" aria-label="Remote inframerah">
          {REMOTE_KEYS.map(([label, code]) => (
            <button key={code} disabled={!running} onClick={() => pressRemote(part.id, code)}>{label}</button>
          ))}
        </div>
      )}
      {NOTES[part.type] && <p className="muted">{NOTES[part.type]}</p>}
      {meter && (
        <div className="meter" aria-live="off">
          {running && r ? measure(part, r, useStore.getState().live.volt).map(([value, note], i) => <span key={i}>{value}{note && <small> {note}</small>}</span>)
            : <span className="off">Jalankan untuk mengukur</span>}
        </div>
      )}
      {burned && <p className="bad">LED putus karena arus berlebih. Hapus lalu pasang lagi dengan resistor.</p>}
      {part.type === 'inductor' && (
        <label>Nilai
          <select value={part.props.inductance ?? 100} onChange={(e) => patchPart(part.id, { inductance: Number(e.target.value) })}>
            {INDUCTORS.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
          </select>
        </label>
      )}
      {part.type === 'resistor' && (
        <label>Nilai
          <select value={part.props.ohms} onChange={(e) => patchPart(part.id, { ohms: Number(e.target.value) })}>
            {RESISTORS.map((v) => <option key={v} value={v}>{formatOhms(v)}</option>)}
          </select>
        </label>
      )}
      {part.type === 'capacitor' && (
        <label>Nilai
          <select value={part.props.capacitance ?? 1000} onChange={(e) => patchPart(part.id, { capacitance: Number(e.target.value) })}>
            {CAPACITORS.map((v) => <option key={v} value={v}>{v} µF</option>)}
          </select>
        </label>
      )}
      {part.type === 'buzzer' && <p className="muted">Hambatan {formatOhms(R_BUZZER)}</p>}
      {(part.type === 'motor' || part.type === 'gearmotor') && <p className="muted">Hambatan {formatOhms(R_MOTOR)}. Butuh sekitar 100–200 mA, terlalu besar untuk pin langsung.</p>}
      {part.type === 'switch' && (
        <button className="btn" onClick={() => patchPart(part.id, { on: !part.props.on })}>
          COM tersambung ke {part.props.on ? '2' : '1'}. Geser
        </button>
      )}
      {part.type === 'pot' && (
        <label>Putaran {Math.round((part.props.pos ?? 0.5) * 100)}%
          <input type="range" min={0} max={1} step={0.01} value={part.props.pos ?? 0.5} onChange={(e) => patchPart(part.id, { pos: Number(e.target.value) })} />
        </label>
      )}
      {part.type === 'ldr' && (
        <label>Cahaya {Math.round((part.props.light ?? 0.7) * 100)}% ({formatOhms(ldrOhms(part.props.light ?? 0.7))})
          <input type="range" min={0} max={1} step={0.01} value={part.props.light ?? 0.7} onChange={(e) => patchPart(part.id, { light: Number(e.target.value) })} />
        </label>
      )}
      {part.type === 'button' && (
        <button className="btn" onPointerDown={() => patchPart(part.id, { pressed: true })}
          onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') patchPart(part.id, { pressed: true }); }}
          onKeyUp={() => patchPart(part.id, { pressed: false })}>
          Tahan untuk menekan
        </button>
      )}
      <button className="danger" onClick={() => removePart(part.id)}>Cabut komponen</button>
    </aside>
  );
}

/** Inspektur komponen yang sedang dipilih; kosong bila tidak ada. */
export function SelectedPart() {
  const selected = useStore((s) => s.selected);
  const part = useParts().find((p) => p.id === selected);
  return part ? <Inspector key={part.id} part={part} /> : null;
}

export type Panels = { lesson: boolean; code: boolean };

/** tombol di ujung bilah atas untuk membuka atau menutup panel samping (hanya di komputer) */
export function PanelToggle({ side, open, onClick }: { side: 'lesson' | 'code'; open: boolean; onClick: () => void }) {
  const name = side === 'lesson' ? 'Misi' : 'Kode';
  const arrow = (side === 'lesson') === open ? '‹' : '›';
  const title = `${open ? 'Sembunyikan' : 'Tampilkan'} panel ${name}`;
  return (
    <button className={`peek peek-${side}`} aria-expanded={open} aria-label={title} title={title} onClick={onClick}>
      {side === 'lesson' ? `${arrow} ${name}` : `${name} ${arrow}`}
    </button>
  );
}

export function Workbench({ narrow, panels, togglePanel }: { narrow: boolean; panels: Panels; togglePanel: (key: keyof Panels) => void }) {
  const { tool, setTool, pending, hover, notice, running, codeError } = useStore(useShallow((s) => ({ tool: s.tool, setTool: s.setTool, pending: s.pending, hover: s.hover, notice: s.notice, running: s.running, codeError: s.codeError })));
  const warning = useStore((s) => s.live.warnings[0] ?? (s.live.burned.size ? 'Ada LED yang putus. Periksa resistornya.' : null));
  const probe = useStore((s) => (s.running && s.hover ? s.live.volt(s.hover).toFixed(2) : null));
  const board = useBoard();
  const help = HELP[tool][pending.length] ?? HELP[tool][0];
  const problem = warning ?? codeError?.message ?? null;
  const part = tool === 'select' || tool === 'delete' ? null : tool;
  const [drawer, setDrawer] = useState(false);
  // Esc: tutup laci, lalu kembali ke alat Pilih (kecuali sedang mengetik)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || (e.target as HTMLElement).closest('textarea, select, input:not([type="search"])')) return;
      if (drawer) setDrawer(false);
      else useStore.getState().setTool('select');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);
  return (
    <section className="workbench" aria-label="Meja rangkaian">
      {/* semua panel berada di luar area 3D supaya tidak menutupi rangkaian */}
      <div className="bench">
        <div className="bar">
          <PanelToggle side="lesson" open={panels.lesson} onClick={() => togglePanel('lesson')} />
          <div className="say">
            {part && <img className="hand" src={thumb(part)} alt="" />}
            <div className="words">
              <p className="what">
                <b>{part ? PART_NAME[part] : tool === 'delete' ? 'Hapus' : 'Pilih'}</b>
                {HELP[tool].length === 2 && (
                  <span className="dots" role="img" aria-label={`Langkah ${pending.length + 1} dari 2`}>
                    <i className="on" /><i className={pending.length ? 'on' : ''} />
                  </span>
                )}
              </p>
              <p className={notice ? 'help warn' : 'help'} title={notice ?? help} aria-live="polite">{notice ?? help}</p>
            </div>
            <Options />
            {tool !== 'select' && <button className="cancel" onClick={() => setTool('select')} title="Batal (Esc)">Batal</button>}
          </div>
          <PanelToggle side="code" open={panels.code} onClick={() => togglePanel('code')} />
        </div>
        <div className="stage"><Bench /></div>
        <div className="status">
          {problem && <p className="alert" role="alert">{problem}</p>}
          {hover ? <p className="probe">{describePin(hover, board)}{running && probe !== null ? `: ${probe} V` : ''}</p>
            : !problem && <p className="muted">Seret untuk memutar, gulir atau cubit untuk zoom.</p>}
        </div>
        {narrow && <SelectedPart />}
        {/* saat panel Kode tertutup, pengatur komponen pindah ke atas laci */}
        <Tray open={drawer} setOpen={setDrawer} inspector={!narrow && !panels.code && <SelectedPart />} />
      </div>
    </section>
  );
}
