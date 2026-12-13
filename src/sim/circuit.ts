// Analisis simpul (nodal). Semua sumber dimodelkan sebagai sumber arus Norton
// sehingga rangkaian korslet pun tetap bisa dihitung.
import { stripKey } from './board.js';
import { LED_VF, ldrOhms, PART_NAME, type Part, type PartType, type PinState } from './types.js';

const GND = 'ard:GND';
const GMIN = 1e-9;
const R_SUPPLY = 0.5;
const R_PIN = 25;
const R_PULLUP = 35_000;
const R_INPUT = 100e6;
const R_LED = 15;
export const R_BUZZER = 200;

export interface Reading { v: number; i: number; peak: number }

/** modul: kaki daya, beban, tegangan minimum, dan (bila ada) kaki keluaran analog/digital */
const MODULES: Partial<Record<PartType, { vcc: number; gnd: number; load: number; min: number; out?: number }>> = {
  servo: { vcc: 1, gnd: 2, load: 500, min: 4.4 },
  lcd: { vcc: 1, gnd: 0, load: 250, min: 4.4 },
  ultrasonic: { vcc: 0, gnd: 3, load: 330, min: 4.4, out: 2 },
  dht: { vcc: 0, gnd: 2, load: 5000, min: 3 },
  pir: { vcc: 0, gnd: 2, load: 5000, min: 4.4, out: 1 },
  gas: { vcc: 0, gnd: 1, load: 100, min: 4.4, out: 2 },
  soil: { vcc: 0, gnd: 1, load: 1000, min: 3, out: 2 },
};
const R_OUT = 200;

/** tegangan keluaran sensor sebagai bagian dari VCC */
function outputLevel(part: Part): number {
  switch (part.type) {
    case 'pir': return part.props.motion ? 1 : 0;
    case 'gas': return 0.05 + (part.props.gas ?? 0.2) * 0.9;
    case 'soil': return 1 - (part.props.moisture ?? 0.5) * 0.8;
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
  /** nama jaringan listrik sebuah lubang; dua lubang tersambung bila namanya sama */
  net: (holeId: string) => string;
}

function gauss(A: number[][], b: number[]): number[] {
  const n = b.length;
  for (let k = 0; k < n; k++) {
    const piv = A[k][k];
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
    x[r] = s / A[r][r];
  }
  return x;
}

interface Branch { a: number; b: number; g: number; j: number } // i = g*(va-vb) + j

export function solve(parts: Part[], pins: PinState[], burned: ReadonlySet<string> = new Set()): Solution {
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

  const pinName = (n: number) => (n < 14 ? `D${n}` : `A${n - 14}`);
  const partBranches: { part: Part; branch: Branch; index: number }[] = [];
  const leds: { part: Part; a: number; b: number }[] = [];
  const modules: { part: Part; vcc: number; gnd: number; out: number | null; spec: NonNullable<(typeof MODULES)[PartType]> }[] = [];
  for (const part of parts) {
    if (part.type === 'wire') continue;
    const n = part.pins.map(hole);
    const spec = MODULES[part.type];
    if (spec) {
      fixed.push({ a: n[spec.vcc], b: n[spec.gnd], g: 1 / spec.load, j: 0 });
      modules.push({ part, vcc: n[spec.vcc], gnd: n[spec.gnd], out: spec.out === undefined ? null : n[spec.out], spec });
      continue;
    }
    const push = (a: number, b: number, r: number, idx = 0) => {
      const branch = { a, b, g: 1 / r, j: 0 };
      fixed.push(branch);
      partBranches.push({ part, branch, index: idx });
    };
    switch (part.type) {
      case 'resistor': push(n[0], n[1], part.props.ohms ?? 220); break;
      case 'buzzer': push(n[0], n[1], R_BUZZER); break;
      case 'ldr': push(n[0], n[1], ldrOhms(part.props.light ?? 0.7)); break;
      case 'button': if (part.props.pressed) push(n[0], n[1], 0.1); break;
      case 'pot': {
        const pos = part.props.pos ?? 0.5;
        push(n[0], n[1], pos * 10_000 + 1, 0);
        push(n[1], n[2], (1 - pos) * 10_000 + 1, 1);
        break;
      }
      case 'led': if (!burned.has(part.id)) leds.push({ part, a: n[0], b: n[1] }); break;
    }
  }
  const pinNodes = pins.map((_, i) => node(`ard:${pinName(i)}`));

  // 3. irisan waktu PWM: tiap irisan diselesaikan sendiri lalu dirata-rata
  const cuts = new Set([0, 1]);
  for (const p of pins) if (p.mode === 'OUTPUT' && p.pwm !== null) cuts.add(p.pwm);
  const times = [...cuts].sort((x, y) => x - y);

  const slices: { weight: number; V: number[]; branches: Map<string, { i: number; v: number }> }[] = [];
  const supplyI = new Map<string, number>();
  const powered = new Set<string>();
  const reversed = new Set<PartType>();
  const pinI = new Map<number, number>();

  for (let s = 0; s + 1 < times.length; s++) {
    const t = times[s], weight = times[s + 1] - t;
    const pinBranches: { pin: number; branch: Branch }[] = [];
    pins.forEach((p, i) => {
      const n = pinNodes[i];
      let branch: Branch;
      if (p.mode === 'OUTPUT') {
        const high = p.pwm !== null ? p.pwm > t : p.value === 1;
        branch = { a: n, b: -1, g: 1 / R_PIN, j: high ? -5 / R_PIN : 0 };
      } else if (p.mode === 'INPUT_PULLUP') {
        branch = { a: n, b: -1, g: 1 / R_PULLUP, j: -5 / R_PULLUP };
      } else {
        branch = { a: n, b: -1, g: 1 / R_INPUT, j: 0 };
      }
      pinBranches.push({ pin: i, branch });
    });

    const on = leds.map(() => false);
    let V: number[] = [];
    const supplyV = modules.map(() => 0); // tegangan daya modul (0 = mati)
    const vAt = (i: number) => (i < 0 ? 0 : V[i] ?? 0);
    for (let iter = 0; iter < 60; iter++) {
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
      leds.forEach((led, k) => {
        if (on[k]) {
          const vf = LED_VF[led.part.props.ledColor ?? 'merah'];
          stamp({ a: led.a, b: led.b, g: 1 / R_LED, j: -vf / R_LED });
        }
      });
      modules.forEach((m, k) => {
        if (supplyV[k] && m.out !== null)
          stamp({ a: m.out, b: m.gnd, g: 1 / R_OUT, j: -(outputLevel(m.part) * supplyV[k]) / R_OUT });
      });
      V = gauss(A, rhs);
      let changed = false;
      modules.forEach((m, k) => {
        const across = vAt(m.vcc) - vAt(m.gnd);
        const now = across >= m.spec.min ? Math.round(across * 10) / 10 : 0;
        if (now !== supplyV[k]) { supplyV[k] = now; changed = true; }
      });
      // ubah satu LED yang paling "salah" lalu hitung ulang
      let worst = -1, worstErr = 1e-6;
      leds.forEach((led, k) => {
        const err = (vAt(led.a) - vAt(led.b)) - LED_VF[led.part.props.ledColor ?? 'merah'];
        const bad = on[k] ? -err : err;
        if (bad > worstErr) { worst = k; worstErr = bad; }
      });
      if (worst >= 0) on[worst] = !on[worst];
      else if (!changed) break;
    }

    const current = ({ a, b, g, j }: Branch) => g * (vAt(a) - vAt(b)) + j;
    const readings = new Map<string, { i: number; v: number }>();
    for (const { part, branch, index: idx } of partBranches) {
      if (idx === 0) readings.set(part.id, { i: current(branch), v: vAt(branch.a) - vAt(branch.b) });
    }
    leds.forEach((led, k) => {
      const v = vAt(led.a) - vAt(led.b);
      const vf = LED_VF[led.part.props.ledColor ?? 'merah'];
      readings.set(led.part.id, { v, i: on[k] ? (v - vf) / R_LED : 0 });
    });
    modules.forEach((m, k) => {
      const v = vAt(m.vcc) - vAt(m.gnd);
      readings.set(m.part.id, { v, i: v / m.spec.load });
      if (supplyV[k]) powered.add(m.part.id);
      if (v < -3) reversed.add(m.part.type);
    });
    supplies.forEach((sup, k) => {
      const out = -current(fixed[k]);
      supplyI.set(sup.name, Math.max(supplyI.get(sup.name) ?? 0, out));
    });
    pinBranches.forEach(({ pin, branch }) =>
      pinI.set(pin, Math.max(pinI.get(pin) ?? 0, Math.abs(current(branch)))));
    slices.push({ weight, V, branches: readings });
  }

  const result = new Map<string, Reading>();
  for (const part of parts) {
    let v = 0, i = 0, peak = 0;
    for (const s of slices) {
      const r = s.branches.get(part.id);
      if (!r) continue;
      v += r.v * s.weight;
      i += r.i * s.weight;
      peak = Math.max(peak, Math.abs(r.i));
    }
    if (part.type !== 'wire') {
      // komponen tanpa arus (tombol lepas, LED putus) tetap punya tegangan
      if (!slices[0].branches.has(part.id)) {
        const a = hole(part.pins[0]), b = hole(part.pins[1]);
        v = slices.reduce((acc, s) => acc + ((a < 0 ? 0 : s.V[a] ?? 0) - (b < 0 ? 0 : s.V[b] ?? 0)) * s.weight, 0);
      }
      result.set(part.id, { v, i, peak });
    }
  }

  const warnings: string[] = [];
  for (const [name, amps] of supplyI)
    if (amps > 0.5) warnings.push(`Korsleting! Jalur ${name} tersambung langsung ke GND. Cabut kabel penyebabnya.`);
  for (const [pin, amps] of pinI)
    if (amps > 0.04) warnings.push(`Pin ${pinName(pin)} mengalirkan ${Math.round(amps * 1000)} mA (batas 40 mA). Tambahkan resistor.`);

  for (const type of reversed) warnings.push(`${PART_NAME[type]} terpasang terbalik: VCC dan GND tertukar.`);

  const volt = (id: string) => {
    const root = find(stripKey(id));
    if (root === gndRoot) return 0;
    const n = index.get(root);
    if (n === undefined) return 0;
    return slices.reduce((acc, s) => acc + (s.V[n] ?? 0) * s.weight, 0);
  };
  return { volt, parts: result, warnings, powered, net: (id) => find(stripKey(id)) };
}
