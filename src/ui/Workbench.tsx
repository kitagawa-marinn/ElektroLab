// Bilah alat, inspektur ("multimeter"), dan pesan di atas meja 3D.
import { describePin } from '../sim/board';
import { BOARD_IDS, BOARDS, type BoardId } from '../sim/boards';
import { R_BUZZER, R_MOTOR, type Reading } from '../sim/circuit';
import { ldrOhms, type LedColor, type Part } from '../sim/types';
import { useEffect, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { PART_NAME, useBoard, useParts, useStore, WIRE_COLORS, type Tool } from '../store';
import { MODULE_PINS, type PartProps, type PartType } from '../sim/types';
import { Bench } from '../three/Bench';
import { LED_HEX } from '../three/Parts';
import { ScreenView } from './ScreenView';

const TOOL_GROUPS: { title: string; tools: [Tool, string][] }[] = [
  { title: 'Alat', tools: [['select', 'Pilih'], ['delete', 'Hapus']] },
  { title: 'Komponen', tools: [['wire', 'Kabel'], ['resistor', 'Resistor'], ['led', 'LED'], ['rgb', 'LED RGB'], ['button', 'Tombol'], ['switch', 'Sakelar'], ['pot', 'Potensio'], ['buzzer', 'Buzzer'], ['ldr', 'LDR']] },
  { title: 'Elektronika', tools: [['capacitor', 'Kapasitor'], ['diode', 'Dioda'], ['transistor', 'Transistor'], ['battery', 'Baterai'], ['motor', 'Motor DC'], ['relay', 'Relay']] },
  { title: 'Sensor & modul', tools: [['servo', 'Servo'], ['lcd', 'LCD'], ['oled', 'OLED'], ['ultrasonic', 'Ultrasonik'], ['dht', 'Suhu'], ['pir', 'Gerak'], ['gas', 'Gas'], ['soil', 'Tanah']] },
];
const moduleHelp = (type: PartType): [string] => [`${PART_NAME[type]}: klik lubang paling kiri. Kaki: ${MODULE_PINS[type]!.join(', ')}.`];

/** penggeser untuk "dunia nyata" di sekitar sensor */
const CONTROLS: Partial<Record<PartType, { key: keyof PartProps; label: string; min: number; max: number; step: number; show: (v: number) => string }[]>> = {
  ultrasonic: [{ key: 'distance', label: 'Jarak benda', min: 2, max: 200, step: 1, show: (v) => `${v} cm` }],
  dht: [
    { key: 'temperature', label: 'Suhu', min: 0, max: 50, step: 1, show: (v) => `${v} °C` },
    { key: 'humidity', label: 'Kelembapan', min: 20, max: 90, step: 1, show: (v) => `${v}%` },
  ],
  gas: [{ key: 'gas', label: 'Kadar gas', min: 0, max: 1, step: 0.01, show: (v) => `${Math.round(v * 100)}%` }],
  soil: [{ key: 'moisture', label: 'Air di tanah', min: 0, max: 1, step: 0.01, show: (v) => `${Math.round(v * 100)}%` }],
};
export const RESISTORS = [100, 220, 330, 1000, 4700, 10000, 100000];
export const formatOhms = (r: number) => (r >= 1000 ? `${+(r / 1000).toFixed(1)} kΩ` : `${Math.round(r)} Ω`);
const CAPACITORS = [10, 100, 470, 1000];

const HELP: Record<Tool, [string, string?]> = {
  select: ['Klik komponen di papan untuk melihat dan mengaturnya.'],
  delete: ['Klik komponen atau kabel yang ingin dicabut.'],
  wire: ['Klik lubang awal.', 'Klik lubang tujuan.'],
  resistor: ['Klik lubang untuk kaki pertama.', 'Klik lubang untuk kaki kedua.'],
  led: ['Klik lubang untuk anoda (+, kaki panjang).', 'Klik lubang untuk katoda (−).'],
  button: ['Klik lubang untuk kaki pertama.', 'Klik lubang untuk kaki kedua.'],
  pot: ['Klik lubang paling kiri; potensiometer memakai 3 kolom.'],
  buzzer: ['Klik lubang untuk kaki (+).', 'Klik lubang untuk kaki (−).'],
  ldr: ['Klik lubang untuk kaki pertama.', 'Klik lubang untuk kaki kedua.'],
  servo: moduleHelp('servo'), lcd: moduleHelp('lcd'), oled: moduleHelp('oled'), ultrasonic: moduleHelp('ultrasonic'), dht: moduleHelp('dht'),
  pir: moduleHelp('pir'), gas: moduleHelp('gas'), soil: moduleHelp('soil'),
  rgb: moduleHelp('rgb'), switch: moduleHelp('switch'), relay: moduleHelp('relay'), transistor: moduleHelp('transistor'),
  capacitor: ['Klik lubang untuk kaki (+).', 'Klik lubang untuk kaki (−).'],
  diode: ['Klik lubang untuk anoda (+).', 'Klik lubang untuk katoda (−, sisi bergaris).'],
  battery: ['Klik lubang untuk kutub (+) baterai, misalnya jalur +.', 'Klik lubang untuk kutub (−).'],
  motor: ['Klik lubang untuk kabel pertama motor.', 'Klik lubang untuk kabel kedua.'],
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
      <div className="options">Warna kabel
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
  if (part.type === 'rgb') return ['merah', 'hijau', 'biru'].map((name, k) => [amps(r.channels?.[k] ?? 0), name]);
  if (part.type === 'switch') return [];
  // arus baterai keluar dari kutub +, jadi tandanya dibalik
  if (part.type === 'battery') return [[volts(r.v), ''], [amps(-r.i), 'keluar']];
  return [[volts(r.v), ''], [amps(r.i), '']];
}

function Inspector({ part }: { part: Part }) {
  const { patchPart, removePart, select, running } = useStore(useShallow((s) => ({ patchPart: s.patchPart, removePart: s.removePart, select: s.select, running: s.running })));
  const board = useBoard();
  // hanya keadaan komponen ini yang membuat panelnya digambar ulang
  const r = useStore((s) => s.live.readings.get(part.id));
  const burned = useStore((s) => s.live.burned.has(part.id));
  const powered = useStore((s) => s.live.powered.has(part.id));
  const engaged = useStore((s) => s.live.engaged.has(part.id));
  const angle = useStore((s) => s.live.angles.get(part.id));
  const screen = useStore((s) => s.live.screens.get(part.id));
  const names = MODULE_PINS[part.type];
  const isModule = !!names && !['pot', 'transistor', 'rgb', 'switch', 'relay'].includes(part.type);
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
      {CONTROLS[part.type]?.map((c) => (
        <label key={c.key}>{c.label}: {c.show(Number(part.props[c.key] ?? 0))}
          <input type="range" min={c.min} max={c.max} step={c.step} value={Number(part.props[c.key] ?? 0)}
            onChange={(e) => patchPart(part.id, { [c.key]: Number(e.target.value) })} />
        </label>
      ))}
      {part.type === 'pir' && (
        <label className="check"><input type="checkbox" checked={!!part.props.motion} onChange={(e) => patchPart(part.id, { motion: e.target.checked })} /> Ada gerakan di depan sensor</label>
      )}
      {meter && (
        <div className="meter" aria-live="off">
          {running && r ? measure(part, r, useStore.getState().live.volt).map(([value, note], i) => <span key={i}>{value}{note && <small> {note}</small>}</span>)
            : <span className="off">Jalankan untuk mengukur</span>}
        </div>
      )}
      {burned && <p className="bad">LED putus karena arus berlebih. Hapus lalu pasang lagi dengan resistor.</p>}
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
      {part.type === 'motor' && <p className="muted">Hambatan {formatOhms(R_MOTOR)}. Butuh sekitar 100–200 mA, terlalu besar untuk pin langsung.</p>}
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
  return part ? <Inspector part={part} /> : null;
}

function Palette({ inspect }: { inspect: boolean }) {
  const { tool, setTool, resetView, clearBoard, setBoard, selected } = useStore(useShallow((s) => ({ tool: s.tool, setTool: s.setTool, resetView: s.resetView, clearBoard: s.clearBoard, setBoard: s.setBoard, selected: s.selected })));
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => { if (inspect && selected) scroller.current?.scrollTo({ top: 0 }); }, [inspect, selected]);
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
    <div className="palette" ref={scroller}>
      {inspect && <SelectedPart />}
      <div className="kit" role="toolbar" aria-label="Alat">
        <div className="group board" role="group" aria-label="Board">
          <h3>Board</h3>
          <select value={board} aria-label="Jenis board" onChange={(e) => setBoard(e.target.value as BoardId)}>
            {BOARD_IDS.map((id) => <option key={id} value={id}>{BOARDS[id].short}</option>)}
          </select>
        </div>
        {TOOL_GROUPS.map((group) => (
          <div className="group" key={group.title} role="group" aria-label={group.title}>
            <h3>{group.title}</h3>
            {group.tools.map(([id, label]) => (
              <button key={id} aria-pressed={tool === id} title={id in PART_NAME ? PART_NAME[id as PartType] : label} onClick={() => setTool(id)}>{label}</button>
            ))}
          </div>
        ))}
      </div>
      <div className="group files" role="group" aria-label="Papan">
        <h3>Papan</h3>
        <button onClick={resetView} title="Atur ulang pandangan">Pusatkan</button>
        <button onClick={() => { if (parts.length && confirm('Cabut semua komponen dari papan?')) clearBoard(); }} title="Cabut semua komponen">Kosongkan</button>
        <button onClick={exportCircuit} title="Simpan rangkaian ke file">Ekspor</button>
        <button onClick={() => fileInput.current?.click()} title="Buka rangkaian dari file">Impor</button>
        <input ref={fileInput} type="file" accept=".json,application/json" hidden
          onChange={(e) => { void importCircuit(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
    </div>
  );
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
  const { tool, pending, hover, notice, running, codeError } = useStore(useShallow((s) => ({ tool: s.tool, pending: s.pending, hover: s.hover, notice: s.notice, running: s.running, codeError: s.codeError })));
  const warning = useStore((s) => s.live.warnings[0] ?? (s.live.burned.size ? 'Ada LED yang putus. Periksa resistornya.' : null));
  const probe = useStore((s) => (s.running && s.hover ? s.live.volt(s.hover).toFixed(2) : null));
  const board = useBoard();
  const help = HELP[tool][pending.length] ?? HELP[tool][0];
  const problem = warning ?? codeError?.message ?? null;
  return (
    <section className="workbench" aria-label="Meja rangkaian">
      {/* semua panel berada di luar area 3D supaya tidak menutupi rangkaian */}
      <div className="bench">
        <div className="bar">
          <PanelToggle side="lesson" open={panels.lesson} onClick={() => togglePanel('lesson')} />
          <div className="say">
            <Options />
            <p className="help">{notice ?? help}</p>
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
        {/* saat panel Kode tertutup, pengatur komponen pindah ke kolom alat */}
        <Palette inspect={!narrow && !panels.code} />
      </div>
    </section>
  );
}
