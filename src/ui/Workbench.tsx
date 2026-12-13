// Bilah alat, inspektur ("multimeter"), dan pesan di atas meja 3D.
import { describePin } from '../sim/board';
import { R_BUZZER } from '../sim/circuit';
import { ldrOhms, type LedColor, type Part } from '../sim/types';
import { useRef, useState } from 'react';
import { PART_NAME, useParts, useStore, WIRE_COLORS, type Tool } from '../store';
import { MODULE_PINS, type PartProps, type PartType } from '../sim/types';
import { Bench } from '../three/Bench';
import { LED_HEX } from '../three/Parts';

const TOOL_GROUPS: { title: string; tools: [Tool, string][] }[] = [
  { title: 'Alat', tools: [['select', 'Pilih'], ['delete', 'Hapus']] },
  { title: 'Komponen', tools: [['wire', 'Kabel'], ['resistor', 'Resistor'], ['led', 'LED'], ['button', 'Tombol'], ['pot', 'Potensio'], ['buzzer', 'Buzzer'], ['ldr', 'LDR']] },
  { title: 'Sensor & modul', tools: [['servo', 'Servo'], ['lcd', 'LCD'], ['ultrasonic', 'Ultrasonik'], ['dht', 'Suhu'], ['pir', 'Gerak'], ['gas', 'Gas'], ['soil', 'Tanah']] },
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
  servo: moduleHelp('servo'), lcd: moduleHelp('lcd'), ultrasonic: moduleHelp('ultrasonic'), dht: moduleHelp('dht'),
  pir: moduleHelp('pir'), gas: moduleHelp('gas'), soil: moduleHelp('soil'),
};

function Options() {
  const { tool, ohms, ledColor, wireColor, setOption } = useStore();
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

function Inspector({ part }: { part: Part }) {
  const { patchPart, removePart, select, running, live } = useStore();
  const r = live.readings.get(part.id);
  const burned = live.burned.has(part.id);
  const ohms = part.type === 'resistor' ? part.props.ohms ?? 220 : part.type === 'buzzer' ? R_BUZZER : part.type === 'ldr' ? ldrOhms(part.props.light ?? 0.7) : null;
  return (
    <aside className="inspector" aria-label="Komponen terpilih">
      <header>
        <h3>{PART_NAME[part.type]}</h3>
        <button className="ghost" onClick={() => select(null)}>Tutup</button>
      </header>
      <p className="muted">
        {MODULE_PINS[part.type] ? part.pins.map((q, i) => `${MODULE_PINS[part.type]![i]} di ${q.slice(2)}`).join(', ') : part.pins.map(describePin).join(' ke ')}
      </p>
      {MODULE_PINS[part.type] && part.type !== 'pot' && (
        <p className={running && live.powered.has(part.id) ? 'power-on' : 'muted'}>
          {!running ? 'Jalankan untuk menyalakan' : live.powered.has(part.id) ? 'Modul mendapat daya' : 'Belum ada daya: periksa VCC dan GND'}
          {part.type === 'servo' && running && live.angles.has(part.id) ? `, sudut ${live.angles.get(part.id)}°` : ''}
        </p>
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
      {(!MODULE_PINS[part.type] || part.type === 'pot') && part.type !== 'wire' && (
        <div className="meter" aria-live="off">
          {running && r ? (
            <>
              <span>{r.v.toFixed(2)}<small> V</small></span>
              <span>{(part.type === 'pot' ? live.volt(part.pins[1]) : r.i * 1000).toFixed(part.type === 'pot' ? 2 : 1)}<small>{part.type === 'pot' ? ' V di tengah' : ' mA'}</small></span>
            </>
          ) : <span className="off">Jalankan untuk mengukur</span>}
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
      {part.type === 'pot' && (
        <label>Putaran {Math.round((part.props.pos ?? 0.5) * 100)}%
          <input type="range" min={0} max={1} step={0.01} value={part.props.pos ?? 0.5} onChange={(e) => patchPart(part.id, { pos: Number(e.target.value) })} />
        </label>
      )}
      {part.type === 'ldr' && (
        <label>Cahaya {Math.round((part.props.light ?? 0.7) * 100)}% ({formatOhms(ohms!)})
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

function Palette() {
  const { tool, setTool, resetView, clearBoard } = useStore();
  const parts = useParts();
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
    <div className="palette">
      <div className="kit" role="toolbar" aria-label="Alat">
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

export function Workbench({ narrow }: { narrow: boolean }) {
  const { tool, pending, hover, notice, running, live, codeError } = useStore();
  const help = HELP[tool][pending.length] ?? HELP[tool][0];
  const problem = live.warnings[0] ?? (live.burned.size ? 'Ada LED yang putus. Periksa resistornya.' : null) ?? codeError?.message ?? null;
  return (
    <section className="workbench" aria-label="Meja rangkaian">
      {/* semua panel berada di luar area 3D supaya tidak menutupi rangkaian */}
      <div className="bench">
        <div className="bar">
          <Options />
          <p className="help">{notice ?? help}</p>
        </div>
        <div className="stage"><Bench /></div>
        <div className="status">
          {problem && <p className="alert" role="alert">{problem}</p>}
          {hover ? <p className="probe">{describePin(hover)}{running ? `: ${live.volt(hover).toFixed(2)} V` : ''}</p>
            : !problem && <p className="muted">Seret untuk memutar, gulir atau cubit untuk zoom.</p>}
        </div>
        {narrow && <SelectedPart />}
        <Palette />
      </div>
    </section>
  );
}
