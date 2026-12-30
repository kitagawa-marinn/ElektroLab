// Analisis simpul (nodal). Semua sumber dimodelkan sebagai sumber arus Norton
// sehingga rangkaian korslet pun tetap bisa dihitung.
import { stripKey } from './board.js';
import { BOARDS, type BoardId } from './boards.js';
import { LED_VF, ldrOhms, PART_NAME, type Part, type PartType, type PinState } from './types.js';

const GND = 'ard:GND';
const GMIN = 1e-9;
const R_SUPPLY = 0.5;
const R_PIN = 25;
const R_PULLUP = 35_000;
const R_INPUT = 100e6;
const R_LED = 15;
export const R_BUZZER = 200;
export const R_MOTOR = 40;
export const BATTERY_V = 9;
const R_BATTERY = 2;
const DIODE_VF = 0.7;
const R_DIODE = 1;
/** transistor NPN kecil: tegangan basis-emitor, penguatan arus, keadaan jenuh */
const VBE = 0.65, R_BASE = 10, BETA = 100, VSAT = 0.1, R_SAT = 2;
/** MOSFET kanal N logic level: ambang gerbang, hambatan saat terbuka penuh, penguatan */
const VTH = 2, R_ON = 0.1, GM_MOS = 5;
/** induktor: hambatan lilitan, dan kebocoran paralel yang membatasi tinggi lonjakan */
const R_WINDING = 2, R_CORE = 10_000;
/** hambatan dalam kapasitor, juga membatasi lonjakan arus saat diisi */
const R_ESR = 10;
const R_RELAY_IDLE = 5000, R_RELAY_COIL = 70, R_RELAY_IN = 4700;
const RGB_VF = [2.0, 3.0, 3.0];
/** L298N: hambatan keluaran dan tegangan yang "hilang" di transistor dalamnya */
const R_DRIVE = 1, DRIVE_DROP = 1.4;
/** sambungan dengan hambatan sampai 20 MΩ masih menentukan tegangan; di atas itu dianggap mengambang */
const MIN_LINK = 1 / 20e6;

export interface Reading {
  v: number; i: number; peak: number;
  /** arus tiap warna LED RGB (merah, hijau, biru) */
  channels?: number[];
  /** arus basis transistor */
  ib?: number;
}

/** modul: kaki daya, beban, tegangan minimum, dan (bila ada) kaki keluaran analog/digital */
const MODULES: Partial<Record<PartType, { vcc: number; gnd: number; load: number; min: number; out?: number | number[]; max?: number }>> = {
  servo: { vcc: 1, gnd: 2, load: 500, min: 4.4 },
  lcd: { vcc: 1, gnd: 0, load: 250, min: 4.4 },
  oled: { vcc: 1, gnd: 0, load: 250, min: 3 },
  ultrasonic: { vcc: 0, gnd: 3, load: 330, min: 4.4, out: 2 },
  dht: { vcc: 0, gnd: 2, load: 5000, min: 3 },
  pir: { vcc: 0, gnd: 2, load: 5000, min: 4.4, out: 1 },
  gas: { vcc: 0, gnd: 1, load: 100, min: 4.4, out: 2 },
  soil: { vcc: 0, gnd: 1, load: 1000, min: 3, out: 2 },
  lm35: { vcc: 0, gnd: 2, load: 50_000, min: 4, out: 1 },
  dht22: { vcc: 0, gnd: 2, load: 5000, min: 3 },
  ir: { vcc: 0, gnd: 1, load: 250, min: 3, out: 2 },
  flame: { vcc: 0, gnd: 1, load: 330, min: 3, out: 2 },
  sound: { vcc: 0, gnd: 1, load: 1000, min: 3, out: 2 },
  water: { vcc: 1, gnd: 2, load: 1000, min: 3, out: 0 },
  magnet: { vcc: 0, gnd: 1, load: 500, min: 3, out: 2 },
  relay: { vcc: 0, gnd: 1, load: R_RELAY_IDLE, min: 4.4 },
  l298n: { vcc: 6, gnd: 7, load: 1000, min: 4.4, max: 12.6 },
  irrecv: { vcc: 1, gnd: 2, load: 5000, min: 3, out: 0 },
  irtx: { vcc: 1, gnd: 2, load: 1000, min: 3 },
  color: { vcc: 0, gnd: 1, load: 330, min: 3 },
  mpu6050: { vcc: 0, gnd: 1, load: 1300, min: 3 },
  lcd2004: { vcc: 1, gnd: 0, load: 200, min: 4.4 },
  touch: { vcc: 0, gnd: 1, load: 2000, min: 3, out: 2 },
  line: { vcc: 0, gnd: 1, load: 330, min: 3, out: 2 },
  vibration: { vcc: 0, gnd: 1, load: 1000, min: 3, out: 2 },
  rain: { vcc: 0, gnd: 1, load: 1000, min: 3, out: 2 },
  joystick: { vcc: 1, gnd: 0, load: 5000, min: 3, out: [2, 3] },
};
const R_OUT = 200;

/** tegangan keluaran sensor; `k`: keluaran ke berapa (joystick punya dua) */
function outputVolts(part: Part, supply: number, k: number): number {
  switch (part.type) {
    case 'pir': return part.props.motion ? Math.min(supply, 3.3) : 0; // keluaran PIR asli 3,3 V
    case 'gas': return (0.05 + (part.props.gas ?? 0.2) * 0.9) * supply;
    case 'soil': return (1 - (part.props.moisture ?? 0.5) * 0.8) * supply;
    case 'lm35': return Math.max(0, Math.min(supply, (part.props.temperature ?? 28) * 0.01)); // 10 mV per derajat
    case 'sound': return (0.05 + (part.props.sound ?? 0.1) * 0.9) * supply;
    case 'water': return (part.props.level ?? 0) * 0.7 * supply;
    // keluaran modul ini aktif LOW: 0 V saat mendeteksi sesuatu
    case 'ir': case 'flame': case 'magnet': return part.props.detected ? 0 : supply;
    case 'touch': case 'line': case 'vibration': return part.props.detected ? supply : 0;
    case 'rain': return (1 - (part.props.rain ?? 0) * 0.8) * supply;
    case 'joystick': return ((k ? part.props.y : part.props.x) ?? 0.5) * supply;
    case 'irrecv': return supply; // diam di HIGH; data dibaca lewat library IRremote
    default: return 0; // ECHO ultrasonik dibaca lewat pulseIn()
  }
}

export interface Solution {
  volt: (holeId: string) => number;
  /** arus & tegangan tiap komponen; arah positif dari pins[0] ke pins[1] */
  parts: Map<string, Reading>;
  warnings: string[];
  /** modul yang mendapat daya */
  powered: ReadonlySet<string>;
  /** relay yang sedang menarik */
  engaged: ReadonlySet<string>;
  /** nama jaringan listrik sebuah lubang; dua lubang tersambung bila namanya sama */
  net: (holeId: string) => string;
  /** tidak ada jalur ke GND atau sumber tegangan: tegangannya tidak menentu */
  floats: (holeId: string) => boolean;
}

export interface SolveOptions {
  board?: BoardId;
  /** muatan kapasitor (volt), arus induktor (ampere), dan langkah waktunya (detik); tanpa dt keduanya diabaikan */
  charge?: ReadonlyMap<string, number>;
  dt?: number;
}

/** Eliminasi Gauss dengan pivot sebagian (matriks transistor tidak simetris). */
function gauss(A: number[][], b: number[]): number[] {
  const n = b.length;
  for (let k = 0; k < n; k++) {
    let best = k;
    for (let r = k + 1; r < n; r++) if (Math.abs(A[r][k]) > Math.abs(A[best][k])) best = r;
    if (best !== k) {
      [A[k], A[best]] = [A[best], A[k]];
      [b[k], b[best]] = [b[best], b[k]];
    }
    const piv = A[k][k] || GMIN;
    for (let r = k + 1; r < n; r++) {
      const f = A[r][k] / piv;
      if (f === 0) continue;
      for (let c = k; c < n; c++) A[r][c] -= f * A[k][c];
      b[r] -= f * b[k];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    for (let c = r + 1; c < n; c++) s -= A[r][c] * x[c];
    x[r] = s / (A[r][r] || GMIN);
  }
  return x;
}

interface Branch { a: number; b: number; g: number; j: number } // i = g*(va-vb) + j
/** sambungan semikonduktor: menghantar dari a ke b bila tegangannya melewati vf */
interface Junction { part: Part; a: number; b: number; vf: number; r: number; channel: number }
/** `hi` -> `lo` jalur arus utama; arus itu diatur tegangan p terhadap n */
interface Transistor { part: Part; hi: number; lo: number; p: number; n: number; vf: number; gm: number; r: number; sat: number; base?: number }
type Collector = 'jenuh' | 'aktif' | 'buntu';

export function solve(parts: Part[], pins: PinState[], burned: ReadonlySet<string> = new Set(), options: SolveOptions = {}): Solution {
  const board = BOARDS[options.board ?? 'uno'];

  // 1. gabungkan lubang yang tersambung (strip breadboard + kabel jumper)
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    const p = parent.get(k);
    if (p === undefined || p === k) return k;
    const root = find(p);
    parent.set(k, root);
    return root;
  };
  const union = (x: string, y: string) => {
    const a = find(x), b = find(y);
    if (a !== b) parent.set(a, b);
  };
  for (const p of parts) if (p.type === 'wire') union(stripKey(p.pins[0]), stripKey(p.pins[1]));

  const index = new Map<string, number>();
  const gndRoot = find(GND);
  const node = (key: string) => {
    const root = find(key);
    if (root === gndRoot) return -1;
    let i = index.get(root);
    if (i === undefined) { i = index.size; index.set(root, i); }
    return i;
  };
  const hole = (id: string) => node(stripKey(id));

  // 2. daftar cabang tetap
  const fixed: Branch[] = [];
  const supplies: { n: number; volts: number; r: number; name: string }[] = [
    { n: node('ard:5V'), volts: 5, r: R_SUPPLY, name: '5V' },
    { n: node('ard:3V3'), volts: 3.3, r: R_SUPPLY, name: '3V3' },
  ];
  for (const s of supplies) fixed.push({ a: s.n, b: -1, g: 1 / s.r, j: -s.volts / s.r });

  const partBranches: { part: Part; branch: Branch }[] = [];
  const junctions: Junction[] = [];
  const transistors: Transistor[] = [];
  const relays: { part: Part; vcc: number; gnd: number; input: number; com: number; no: number; nc: number }[] = [];
  const modules: { part: Part; vcc: number; gnd: number; outs: number[]; spec: NonNullable<(typeof MODULES)[PartType]> }[] = [];
  const drivers: { part: Part; vcc: number; gnd: number; enable: number[]; inputs: number[]; outs: number[]; wired: boolean[] }[] = [];
  const batteries: { part: Part; branch: Branch }[] = [];
  for (const part of parts) {
    if (part.type === 'wire') continue;
    const n = part.pins.map(hole);
    const spec = MODULES[part.type];
    if (spec) {
      fixed.push({ a: n[spec.vcc], b: n[spec.gnd], g: 1 / spec.load, j: 0 });
      modules.push({ part, vcc: n[spec.vcc], gnd: n[spec.gnd], outs: [spec.out ?? []].flat().map((k) => n[k]), spec });
      if (part.type === 'joystick' && part.props.detected) fixed.push({ a: n[4], b: n[0], g: 0.1, j: 0 }); // tombol menarik SW ke GND
      if (part.type === 'l298n') {
        // tanpa kabel di ENA/ENB, jumper bawaan modul membuatnya selalu aktif
        const wired = [0, 5].map((k) => {
          const root = find(stripKey(part.pins[k]));
          return parts.some((q) => q.pins.some((h) => !(q === part && h === part.pins[k]) && find(stripKey(h)) === root));
        });
        drivers.push({ part, vcc: n[6], gnd: n[7], enable: [n[0], n[5]], inputs: n.slice(1, 5), outs: n.slice(8, 12), wired });
      }
      if (part.type === 'relay') {
        relays.push({ part, vcc: n[0], gnd: n[1], input: n[2], com: n[3], no: n[4], nc: n[5] });
        fixed.push({ a: n[2], b: n[1], g: 1 / R_RELAY_IN, j: 0 });
      }
      continue;
    }
    const push = (a: number, b: number, r: number, source = 0) => {
      const branch = { a, b, g: 1 / r, j: -source / r };
      fixed.push(branch);
      partBranches.push({ part, branch });
      return branch;
    };
    switch (part.type) {
      case 'resistor': push(n[0], n[1], part.props.ohms ?? 220); break;
      case 'buzzer': push(n[0], n[1], R_BUZZER); break;
      case 'motor': case 'gearmotor': push(n[0], n[1], R_MOTOR); break;
      case 'ldr': push(n[0], n[1], ldrOhms(part.props.light ?? 0.7)); break;
      case 'button': if (part.props.pressed) push(n[0], n[1], 0.1); break;
      case 'switch': fixed.push({ a: n[1], b: n[part.props.on ? 2 : 0], g: 10, j: 0 }); break;
      case 'battery': batteries.push({ part, branch: push(n[0], n[1], R_BATTERY, BATTERY_V) }); break;
      case 'inductor': {
        if (!options.dt) break;
        // Euler mundur: V = R.i + L.(i - i_lama)/dt
        const x = ((part.props.inductance ?? 100) * 1e-3) / options.dt;
        const g = 1 / (R_WINDING + x);
        const branch = { a: n[0], b: n[1], g, j: (options.charge?.get(part.id) ?? 0) * x * g };
        fixed.push(branch, { a: n[0], b: n[1], g: 1 / R_CORE, j: 0 });
        partBranches.push({ part, branch });
        break;
      }
      case 'capacitor': {
        const charge = options.charge?.get(part.id) ?? 0;
        if (options.dt) push(n[0], n[1], R_ESR + options.dt / ((part.props.capacitance ?? 1000) * 1e-6), charge);
        break;
      }
      case 'pot': {
        const pos = part.props.pos ?? 0.5;
        push(n[0], n[1], pos * 10_000 + 1);
        fixed.push({ a: n[1], b: n[2], g: 1 / ((1 - pos) * 10_000 + 1), j: 0 });
        break;
      }
      case 'led':
        if (!burned.has(part.id)) junctions.push({ part, a: n[0], b: n[1], vf: LED_VF[part.props.ledColor ?? 'merah'], r: R_LED, channel: 0 });
        break;
      case 'diode': junctions.push({ part, a: n[0], b: n[1], vf: DIODE_VF, r: R_DIODE, channel: 0 }); break;
      case 'rgb':
        if (!burned.has(part.id))
          [n[0], n[2], n[3]].forEach((a, channel) => junctions.push({ part, a, b: n[1], vf: RGB_VF[channel], r: R_LED, channel }));
        break;
      case 'transistor': case 'pnp': {
        const pnp = part.type === 'pnp';
        const [c, b, e] = n;
        const [p, q] = pnp ? [e, b] : [b, e];
        transistors.push({ part, hi: pnp ? e : c, lo: pnp ? c : e, p, n: q, vf: VBE, gm: BETA / R_BASE, r: R_SAT, sat: VSAT, base: junctions.length });
        junctions.push({ part, a: p, b: q, vf: VBE, r: R_BASE, channel: 0 });
        break;
      }
      case 'mosfet': {
        const [g, d, s] = n;
        transistors.push({ part, hi: d, lo: s, p: g, n: s, vf: VTH, gm: GM_MOS, r: R_ON, sat: 0 });
        junctions.push({ part, a: s, b: d, vf: DIODE_VF, r: R_DIODE, channel: 0 }); // dioda bawaan
        break;
      }
    }
  }
  // pin yang tidak disambung ke apa pun tidak ikut dihitung: matriksnya jadi jauh lebih kecil (penting untuk Mega)
  const touched = new Set<string>();
  for (const p of parts) for (const q of p.pins) touched.add(find(stripKey(q)));
  const pinNodes: { pin: number; n: number }[] = [];
  const floating = new Map<string, number>();
  for (const pin of board.io) {
    const key = `ard:${board.pinName(pin)}`;
    if (touched.has(find(key))) { pinNodes.push({ pin, n: node(key) }); continue; }
    const p = pins[pin];
    const duty = p.mode === 'OUTPUT' ? p.dac ?? p.pwm ?? p.value : p.mode === 'INPUT_PULLUP' ? 1 : 0;
    floating.set(find(key), duty * board.logic);
  }

  // input L298N dari pin Arduino hanya terbaca bila GND modul satu dengan GND Arduino
  const pinSet = new Set(pinNodes.map((p) => p.n));
  const noCommonGround = drivers.filter((d) => d.gnd !== -1 && [...d.inputs, ...d.enable].some((n) => pinSet.has(n)));

  // 3. irisan waktu PWM: tiap irisan diselesaikan sendiri lalu dirata-rata
  const cuts = new Set([0, 1]);
  for (const p of pins) if (p.mode === 'OUTPUT' && p.pwm !== null) cuts.add(p.pwm);
  const times = [...cuts].sort((x, y) => x - y);

  const slices: { weight: number; V: number[]; branches: Map<string, Omit<Reading, 'peak'> & { peak?: number }> }[] = [];
  const supplyI = new Map<string, number>();
  const powered = new Set<string>();
  const engaged = new Set<string>();
  const reversed = new Set<PartType>();
  const pinI = new Map<number, number>();
  const pinV = new Map<number, number>();
  const overvolt = new Map<PartType, number>();
  let batteryShort = false;
  let capacitorReversed = false;
  /** pasangan simpul yang tersambung oleh sesuatu yang menghantar */
  const links: [number, number][] = [];

  for (let s = 0; s + 1 < times.length; s++) {
    const t = times[s], weight = times[s + 1] - t;
    const pinBranches: { pin: number; output: boolean; branch: Branch }[] = pinNodes.map(({ pin, n }) => {
      const p = pins[pin];
      let branch: Branch;
      if (p.mode === 'OUTPUT') {
        const level = p.dac ?? (p.pwm !== null ? Number(p.pwm > t) : p.value);
        branch = { a: n, b: -1, g: 1 / R_PIN, j: (-level * board.logic) / R_PIN };
      } else if (p.mode === 'INPUT_PULLUP') {
        branch = { a: n, b: -1, g: 1 / R_PULLUP, j: -board.logic / R_PULLUP };
      } else {
        branch = { a: n, b: -1, g: 1 / R_INPUT, j: 0 };
      }
      return { pin, output: p.mode === 'OUTPUT', branch };
    });

    const on = junctions.map(() => false);
    const collector: Collector[] = transistors.map(() => 'jenuh');
    const relayOn = relays.map(() => false);
    /** gerbang MOSFET yang sudah melewati ambang */
    const gate = transistors.map(() => false);
    const active = (q: Transistor, k: number) => (q.base === undefined ? gate[k] : on[q.base]);
    /** keadaan tiap keluaran L298N: tinggi, rendah, atau lepas */
    const drive = drivers.map(() => ['', '', '', '']);
    let V: number[] = [];
    const supplyV = modules.map(() => 0); // tegangan daya modul (0 = mati)
    const vAt = (i: number) => (i < 0 ? 0 : V[i] ?? 0);
    const rounds = 40 + 4 * (junctions.length + transistors.length + relays.length + 4 * drivers.length);
    for (let iter = 0; iter < rounds; iter++) {
      const size = index.size;
      const A = Array.from({ length: size }, (_, r) => {
        const row = new Array<number>(size).fill(0);
        row[r] = GMIN;
        return row;
      });
      const rhs = new Array<number>(size).fill(0);
      const stamp = ({ a, b, g, j }: Branch) => {
        if (a >= 0) { A[a][a] += g; rhs[a] -= j; if (b >= 0) A[a][b] -= g; }
        if (b >= 0) { A[b][b] += g; rhs[b] += j; if (a >= 0) A[b][a] -= g; }
      };
      fixed.forEach(stamp);
      pinBranches.forEach((p) => stamp(p.branch));
      junctions.forEach((d, k) => {
        if (on[k]) stamp({ a: d.a, b: d.b, g: 1 / d.r, j: -d.vf / d.r });
      });
      transistors.forEach((q, k) => {
        if (!active(q, k) || collector[k] === 'buntu') return;
        if (collector[k] === 'jenuh') return stamp({ a: q.hi, b: q.lo, g: 1 / q.r, j: -q.sat / q.r });
        // aktif: arus utama sebanding dengan tegangan kendali di atas ambang
        for (const [row, sign] of [[q.hi, 1], [q.lo, -1]] as const) {
          if (row < 0) continue;
          if (q.p >= 0) A[row][q.p] += sign * q.gm;
          if (q.n >= 0) A[row][q.n] -= sign * q.gm;
          rhs[row] += sign * q.gm * q.vf;
        }
      });
      relays.forEach((r, k) => {
        if (relayOn[k]) stamp({ a: r.vcc, b: r.gnd, g: 1 / R_RELAY_COIL, j: 0 });
        stamp({ a: r.com, b: relayOn[k] ? r.no : r.nc, g: 10, j: 0 });
      });
      modules.forEach((m, k) => {
        if (supplyV[k])
          m.outs.forEach((out, n) => stamp({ a: out, b: m.gnd, g: 1 / R_OUT, j: -outputVolts(m.part, supplyV[k], n) / R_OUT }));
      });
      drivers.forEach((d, k) => {
        d.outs.forEach((out, n) => {
          if (drive[k][n] === 'H') stamp({ a: d.vcc, b: out, g: 1 / R_DRIVE, j: -DRIVE_DROP / R_DRIVE });
          if (drive[k][n] === 'L') stamp({ a: out, b: d.gnd, g: 1 / R_DRIVE, j: 0 });
        });
      });
      V = gauss(A, rhs);
      let changed = false;
      modules.forEach((m, k) => {
        const across = vAt(m.vcc) - vAt(m.gnd);
        const now = across >= m.spec.min ? Math.round(across * 10) / 10 : 0;
        if (now !== supplyV[k]) { supplyV[k] = now; changed = true; }
      });
      relays.forEach((r, k) => {
        const active = vAt(r.vcc) - vAt(r.gnd) >= 4.4 && vAt(r.input) - vAt(r.gnd) > 2;
        if (active !== relayOn[k]) { relayOn[k] = active; changed = true; }
      });
      drivers.forEach((d, k) => {
        const high = (n: number) => !noCommonGround.includes(d) && vAt(n) - vAt(d.gnd) > 2;
        const powered = vAt(d.vcc) - vAt(d.gnd) >= 4.4;
        d.inputs.forEach((input, n) => {
          const channel = n >> 1;
          const enabled = powered && (!d.wired[channel] || high(d.enable[channel]));
          const state = !enabled ? '' : high(input) ? 'H' : 'L';
          if (state !== drive[k][n]) { drive[k][n] = state; changed = true; }
        });
      });
      transistors.forEach((q, k) => {
        if (q.base !== undefined) return;
        const open = vAt(q.p) - vAt(q.n) > q.vf;
        // mulai dari daerah aktif supaya beban di sisi S tidak membuatnya buka-tutup terus
        if (open !== gate[k]) { gate[k] = open; collector[k] = 'aktif'; changed = true; }
      });
      // ubah satu sambungan yang paling "salah" lalu hitung ulang
      let worst = -1, worstErr = 1e-6;
      junctions.forEach((d, k) => {
        const err = vAt(d.a) - vAt(d.b) - d.vf;
        const bad = on[k] ? -err : err;
        if (bad > worstErr) { worst = k; worstErr = bad; }
      });
      if (worst >= 0) { on[worst] = !on[worst]; continue; }
      if (changed) continue;
      // sambungan sudah benar: periksa keadaan kolektor transistor
      const wrong = transistors.findIndex((q, k) => {
        if (!active(q, k)) return false;
        const vce = vAt(q.hi) - vAt(q.lo);
        const limit = q.gm * (vAt(q.p) - vAt(q.n) - q.vf);
        const state = collector[k];
        if (state === 'jenuh') {
          const ic = (vce - q.sat) / q.r;
          if (ic > limit + 1e-9) collector[k] = 'aktif';
          else if (ic < -1e-6) collector[k] = 'buntu';
        } else if (state === 'aktif' ? vce < q.sat - 1e-6 : vce > q.sat + 1e-6) collector[k] = 'jenuh';
        return collector[k] !== state;
      });
      if (wrong < 0) break;
    }

    for (const { a, b, g } of [...fixed, ...pinBranches.map((p) => p.branch)]) if (g >= MIN_LINK) links.push([a, b]);
    junctions.forEach((d, k) => { if (on[k]) links.push([d.a, d.b]); });
    transistors.forEach((q, k) => { if (active(q, k) && collector[k] !== 'buntu') links.push([q.hi, q.lo]); });
    relays.forEach((r, k) => { links.push([r.com, relayOn[k] ? r.no : r.nc]); if (relayOn[k]) links.push([r.vcc, r.gnd]); });
    // keluaran modul yang belum berdaya tetap tertahan di GND oleh dioda di dalam chipnya
    modules.forEach((m) => m.outs.forEach((out) => links.push([out, m.gnd])));
    drivers.forEach((d, k) => d.outs.forEach((out, n) => { if (drive[k][n]) links.push([out, drive[k][n] === 'H' ? d.vcc : d.gnd]); }));

    const current = ({ a, b, g, j }: Branch) => g * (vAt(a) - vAt(b)) + j;
    const readings = new Map<string, Omit<Reading, 'peak'> & { peak?: number }>();
    for (const { part, branch } of partBranches)
      readings.set(part.id, { i: current(branch), v: vAt(branch.a) - vAt(branch.b) });
    const junctionI = (d: Junction, k: number) => (on[k] ? (vAt(d.a) - vAt(d.b) - d.vf) / d.r : 0);
    junctions.forEach((d, k) => {
      const v = vAt(d.a) - vAt(d.b);
      const i = junctionI(d, k);
      if (d.part.type === 'transistor' || d.part.type === 'pnp' || d.part.type === 'mosfet') return;
      if (d.part.type !== 'rgb') return void readings.set(d.part.id, { v, i });
      const r = readings.get(d.part.id) ?? { v: 0, i: 0, peak: 0, channels: [0, 0, 0] };
      r.channels![d.channel] = i;
      r.i += i;
      r.v = Math.max(r.v, v);
      r.peak = Math.max(r.peak ?? 0, i);
      readings.set(d.part.id, r);
    });
    transistors.forEach((q, k) => {
      const vce = vAt(q.hi) - vAt(q.lo);
      const control = vAt(q.p) - vAt(q.n);
      const ic = !active(q, k) || collector[k] === 'buntu' ? 0
        : collector[k] === 'jenuh' ? (vce - q.sat) / q.r : q.gm * (control - q.vf);
      // `ib`: arus basis, atau tegangan gerbang untuk MOSFET
      readings.set(q.part.id, { v: vce, i: ic, ib: q.base === undefined ? control : junctionI(junctions[q.base], q.base) });
    });
    modules.forEach((m, k) => {
      const v = vAt(m.vcc) - vAt(m.gnd);
      readings.set(m.part.id, { v, i: v / m.spec.load });
      if (supplyV[k]) powered.add(m.part.id);
      if (v < -3) reversed.add(m.part.type);
      if (v > (m.spec.max ?? 5.6)) overvolt.set(m.part.type, v);
    });
    relays.forEach((r, k) => { if (relayOn[k]) engaged.add(r.part.id); });
    supplies.forEach((sup, k) => {
      const out = -current(fixed[k]);
      supplyI.set(sup.name, Math.max(supplyI.get(sup.name) ?? 0, out));
    });
    for (const b of batteries) if (Math.abs(current(b.branch)) > 1) batteryShort = true;
    for (const { part, branch } of partBranches)
      if (part.type === 'capacitor' && vAt(branch.a) - vAt(branch.b) < -1) capacitorReversed = true;
    pinBranches.forEach(({ pin, output, branch }) => {
      pinI.set(pin, Math.max(pinI.get(pin) ?? 0, Math.abs(current(branch))));
      const v = vAt(branch.a);
      if (!output && (v > board.logic + 0.4 || v < -0.6)) pinV.set(pin, v);
    });
    slices.push({ weight, V, branches: readings });
  }

  const result = new Map<string, Reading>();
  for (const part of parts) {
    if (part.type === 'wire') continue;
    let v = 0, i = 0, peak = 0, ib = 0;
    let channels: number[] | undefined;
    for (const s of slices) {
      const r = s.branches.get(part.id);
      if (!r) continue;
      v += r.v * s.weight;
      i += r.i * s.weight;
      if (r.ib !== undefined) ib += r.ib * s.weight;
      if (r.channels) channels = (channels ?? [0, 0, 0]).map((c, k) => c + r.channels![k] * s.weight);
      peak = Math.max(peak, r.peak ?? Math.abs(r.i));
    }
    // komponen tanpa arus (tombol lepas, LED putus) tetap punya tegangan
    if (!slices[0].branches.has(part.id)) {
      const a = hole(part.pins[0]), b = hole(part.pins[1]);
      v = slices.reduce((acc, s) => acc + ((a < 0 ? 0 : s.V[a] ?? 0) - (b < 0 ? 0 : s.V[b] ?? 0)) * s.weight, 0);
    }
    result.set(part.id, { v, i, peak, ...(channels && { channels }), ...((part.type === 'transistor' || part.type === 'pnp' || part.type === 'mosfet') && { ib }) });
  }

  const warnings: string[] = [];
  const volts = (v: number) => v.toFixed(1).replace('.', ',');
  const pinText = (pin: number) => board.pinLabel(board.pinName(pin));
  for (const [name, amps] of supplyI)
    if (amps > 0.5) warnings.push(`Korsleting! Jalur ${name} tersambung langsung ke GND. Cabut kabel penyebabnya.`);
  if (batteryShort) warnings.push('Arus baterai terlalu besar: kutubnya korslet atau tersambung ke 5V.');
  for (const [pin, amps] of pinI)
    if (amps > 0.04) warnings.push(`Pin ${pinText(pin)} mengalirkan ${Math.round(amps * 1000)} mA (batas 40 mA). Tambahkan resistor atau transistor.`);
  for (const [pin, v] of pinV)
    warnings.push(`Pin ${pinText(pin)} menerima ${volts(v)} V, padahal batasnya ${volts(board.logic)} V. Di alat asli pin bisa rusak.`);
  for (const [type, v] of overvolt)
    warnings.push(`${PART_NAME[type]} mendapat ${volts(v)} V, melebihi ${type === 'l298n' ? 12 : 5} V. Di alat asli bisa rusak.`);
  for (const type of reversed) warnings.push(`${PART_NAME[type]} terpasang terbalik: VCC dan GND tertukar.`);
  if (noCommonGround.length) warnings.push('Sambungkan GND L298N ke GND Arduino. Tanpa itu perintah IN dan EN tidak terbaca.');
  if (capacitorReversed) warnings.push('Kapasitor terpasang terbalik: kaki + harus di sisi tegangan yang lebih tinggi.');

  const volt = (id: string) => {
    const root = find(stripKey(id));
    if (root === gndRoot) return 0;
    const n = index.get(root);
    if (n === undefined) return floating.get(root) ?? 0;
    return slices.reduce((acc, s) => acc + (s.V[n] ?? 0) * s.weight, 0);
  };
  let grounded: Set<number> | null = null;
  const floats = (id: string) => {
    const root = find(stripKey(id));
    if (root === gndRoot) return false;
    const n = index.get(root);
    if (n === undefined) return true;
    if (!grounded) {
      const next = new Map<number, number[]>();
      for (const [a, b] of links)
        for (const [x, y] of [[a, b], [b, a]]) next.set(x, [...(next.get(x) ?? []), y]);
      grounded = new Set([-1]);
      const queue = [-1];
      for (let k = 0; k < queue.length; k++)
        for (const y of next.get(queue[k]) ?? []) if (!grounded.has(y)) { grounded.add(y); queue.push(y); }
    }
    return !grounded.has(n);
  };
  return { volt, parts: result, warnings, powered, engaged, net: (id) => find(stripKey(id)), floats };
}
