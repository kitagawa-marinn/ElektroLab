// Papan virtual: menjalankan sketch dan menghitung rangkaian pada waktu simulasi.
import { solve, type Solution } from '../sim/circuit.js';
import { defaultPins, type Part, type PinState } from '../sim/types.js';
import { compile, execute, type Host, type Run } from './interpreter.js';
import { SketchError } from './lexer.js';

const STEP_US = 2; // perkiraan waktu satu perintah
const MAX_STEPS = 20_000; // per panggilan step(), agar UI tidak macet

let deadline = Infinity;
/** Batas waktu nyata untuk penilaian di server. job harus sinkron. */
export function withTimeLimit<T>(ms: number, job: () => T): T {
  deadline = Date.now() + ms;
  try {
    return job();
  } finally {
    deadline = Infinity;
  }
}

export class Machine {
  pins: PinState[] = defaultPins();
  burned = new Set<string>();
  serial = '';
  time = 0; // mikrodetik
  error: SketchError | null = null;
  /** sudut tiap komponen servo */
  angles = new Map<string, number>();
  private servos: { pin: number | null; angle: number }[] = [];
  private screen = { lines: [' '.repeat(16), ' '.repeat(16)], col: 0, row: 0, ready: false, backlight: false };
  private triggered = new Map<number, boolean>();
  private wake = 0;
  private toneEnd = new Map<number, number>();
  private program: Run | null = null;
  private parts: Part[];
  private cache: Solution | null = null;

  constructor(parts: Part[], code: string) {
    this.parts = parts;
    this.program = execute(compile(code), this.host());
  }

  setParts(parts: Part[]) {
    if (parts !== this.parts) {
      this.parts = parts;
      this.cache = null;
    }
  }

  solution(): Solution {
    if (!this.cache) {
      let sol = solve(this.parts, this.pins, this.burned);
      let burnt = false;
      for (const p of this.parts) {
        if (p.type === 'led' && !this.burned.has(p.id) && (sol.parts.get(p.id)?.peak ?? 0) > 0.04) {
          this.burned.add(p.id);
          burnt = true;
        }
      }
      // peringatan korsleting/arus berlebih dihitung sebelum LED putus
      if (burnt) sol = { ...solve(this.parts, this.pins, this.burned), warnings: sol.warnings };
      this.cache = sol;
    }
    return this.cache;
  }

  step(ms: number) {
    const target = this.time + ms * 1000;
    let steps = 0;
    try {
      while (this.program && this.time < target) {
        if (Date.now() > deadline) throw new SketchError('Program terlalu berat untuk dinilai', 0);
        if (this.wake > this.time) {
          this.time = Math.min(this.wake, target);
          this.expireTones();
          continue;
        }
        const r = this.program.next();
        if (r.done) { this.program = null; break; }
        if (r.value > 0) {
          this.solution(); // keadaan sebelum jeda harus dihitung (LED bisa putus)
          this.wake = this.time + r.value;
        } else {
          this.time += STEP_US;
          if (++steps >= MAX_STEPS) break;
        }
      }
    } catch (err) {
      this.program = null;
      this.error = err instanceof SketchError ? err : new SketchError('Program berhenti karena kesalahan tak terduga', 0);
    }
    this.time = Math.max(this.time, target);
    this.expireTones();
    this.solution();
    this.moveServos();
  }

  private moveServos() {
    const sol = this.solution();
    for (const p of this.parts) {
      if (p.type !== 'servo' || !sol.powered.has(p.id)) continue;
      const signal = sol.net(p.pins[0]);
      const servo = this.servos.find((s) => s.pin !== null && sol.net(pinHole(s.pin)) === signal);
      if (servo) this.angles.set(p.id, servo.angle);
      else if (!this.angles.has(p.id)) this.angles.set(p.id, 90);
    }
  }

  /** isi layar tiap LCD yang menyala */
  screens(): Map<string, { lines: string[]; backlight: boolean }> {
    const sol = this.solution();
    const out = new Map<string, { lines: string[]; backlight: boolean }>();
    for (const p of this.parts) {
      if (p.type !== 'lcd' || !sol.powered.has(p.id)) continue;
      const wired = sol.net(p.pins[2]) === sol.net('ard:A4') && sol.net(p.pins[3]) === sol.net('ard:A5');
      const show = wired && this.screen.ready;
      out.set(p.id, { lines: show ? this.screen.lines : ['', ''], backlight: wired && this.screen.backlight });
    }
    return out;
  }

  /** petunjuk sambungan untuk modul yang sudah dipakai kode tetapi belum bekerja */
  hints(): string[] {
    if (!this.screen.ready) return [];
    const sol = this.solution();
    return this.parts.filter((p) => p.type === 'lcd').flatMap((p) => {
      if (!sol.powered.has(p.id)) return ['LCD belum dapat daya: sambungkan VCC ke 5V dan GND ke GND.'];
      const [sda, scl, a4, a5] = [p.pins[2], p.pins[3], 'ard:A4', 'ard:A5'].map(sol.net);
      if (sda === a4 && scl === a5) return [];
      if (sda === a5 && scl === a4) return ['Kabel LCD tertukar: SDA harus ke A4 dan SCL ke A5.'];
      const missing = [sda !== a4 && 'SDA ke A4', scl !== a5 && 'SCL ke A5'].filter(Boolean).join(' dan ');
      return [`LCD belum menerima data: sambungkan ${missing}.`];
    });
  }

  private lcd(method: string, args: number[], text: string) {
    const s = this.screen;
    const blank = () => { s.lines = [' '.repeat(16), ' '.repeat(16)]; s.col = 0; s.row = 0; };
    if (method === 'init' || method === 'begin') { blank(); s.ready = true; }
    else if (method === 'clear') blank();
    else if (method === 'home') { s.col = 0; s.row = 0; }
    else if (method === 'backlight') s.backlight = true;
    else if (method === 'noBacklight') s.backlight = false;
    else if (method === 'setCursor') { s.col = Math.max(0, Math.trunc(args[0])); s.row = args[1] ? 1 : 0; }
    else if (method === 'print') {
      text = text.replace(/[\u00df\uffdf]/g, '°'); // (char)223 di LCD asli adalah simbol derajat
      const line = s.lines[s.row];
      const put = text.replace(/\n/g, '').slice(0, Math.max(0, 16 - s.col));
      s.lines = s.lines.map((l, i) => (i === s.row ? line.slice(0, s.col) + put + line.slice(s.col + put.length) : l));
      s.col += text.length;
    }
  }

  private expireTones() {
    for (const [pin, end] of this.toneEnd) if (this.time >= end) this.stopTone(pin);
  }

  private stopTone(pin: number) {
    this.toneEnd.delete(pin);
    if (this.pins[pin].tone !== null) this.update(pin, { tone: null, pwm: null, value: 0 });
  }

  private update(pin: number, patch: Partial<PinState>) {
    const cur = this.pins[pin];
    if ((Object.keys(patch) as (keyof PinState)[]).every((k) => cur[k] === patch[k])) return;
    this.pins = this.pins.map((p, i) => (i === pin ? { ...p, ...patch } : p));
    this.cache = null;
  }

  private host(): Host {
    const valid = (pin: number) => {
      if (!Number.isInteger(pin) || pin < 0 || pin > 19) throw new SketchError(`Pin ${pin} tidak ada di Arduino Uno`, 0);
      return pin;
    };
    const analogPin = (p: number) => valid(p < 6 ? p + 14 : p);
    return {
      pinMode: (p, mode) =>
        this.update(valid(p), { mode: mode === 1 ? 'OUTPUT' : mode === 2 ? 'INPUT_PULLUP' : 'INPUT', pwm: null, tone: null }),
      digitalWrite: (p, v) => {
        const pin = this.pins[valid(p)];
        const value = v ? 1 : 0;
        if (pin.mode === 'OUTPUT' && pin.value === 1 && !value) this.triggered.set(p, true);
        if (pin.mode === 'OUTPUT') this.update(p, { value, pwm: null, tone: null });
        else this.update(p, { mode: value ? 'INPUT_PULLUP' : 'INPUT' });
      },
      digitalRead: (p) => (this.solution().volt(pinHole(valid(p))) > 2.5 ? 1 : 0),
      analogRead: (p) => {
        const v = this.solution().volt(pinHole(analogPin(p)));
        return Math.max(0, Math.min(1023, Math.round((v / 5) * 1023)));
      },
      analogWrite: (p, v) => {
        const duty = Math.max(0, Math.min(255, Math.trunc(v)));
        // hanya pin ~3,5,6,9,10,11 yang punya PWM
        const hasPwm = [3, 5, 6, 9, 10, 11].includes(valid(p));
        if (!hasPwm || duty === 0 || duty === 255)
          this.update(p, { mode: 'OUTPUT', pwm: null, tone: null, value: duty >= 128 ? 1 : 0 });
        else this.update(p, { mode: 'OUTPUT', pwm: duty / 255, tone: null });
      },
      tone: (p, freq, duration) => {
        this.update(valid(p), { mode: 'OUTPUT', pwm: 0.5, tone: freq });
        if (duration) this.toneEnd.set(p, this.time + duration * 1000);
        else this.toneEnd.delete(p);
      },
      noTone: (p) => this.stopTone(valid(p)),
      micros: () => this.time,
      print: (text) => { this.serial = (this.serial + text).slice(-4000); },
      pulseIn: (p) => {
        const sol = this.solution();
        const net = sol.net(pinHole(valid(p)));
        for (const part of this.parts) {
          if (part.type !== 'ultrasonic' || !sol.powered.has(part.id) || sol.net(part.pins[2]) !== net) continue;
          const trig = sol.net(part.pins[1]);
          const source = [...this.triggered.keys()].find((t) => sol.net(pinHole(t)) === trig);
          if (source === undefined) continue;
          this.triggered.delete(source);
          const cm = part.props.distance ?? 50;
          return cm <= 400 ? Math.round(Math.max(2, cm) * 58.2) : 0;
        }
        return 0;
      },
      dht: (p) => {
        const sol = this.solution();
        const net = sol.net(pinHole(valid(p)));
        const part = this.parts.find((q) => q.type === 'dht' && sol.powered.has(q.id) && sol.net(q.pins[1]) === net);
        return part ? { temperature: part.props.temperature ?? 28, humidity: part.props.humidity ?? 60 } : null;
      },
      servoCreate: () => {
        if (this.servos.length >= 12) throw new SketchError('Maksimal 12 servo', 0);
        return this.servos.push({ pin: null, angle: 90 }) - 1;
      },
      servoAttach: (h, pin) => { this.servos[h].pin = pin === null ? null : valid(pin); },
      servoWrite: (h, angle) => {
        this.servos[h].angle = Math.max(0, Math.min(180, Math.trunc(angle) || 0));
        this.moveServos();
      },
      servoRead: (h) => ({ angle: this.servos[h].angle, attached: this.servos[h].pin !== null }),
      lcd: (method, args, text) => this.lcd(method, args, text),
    };
  }
}

const pinHole = (pin: number) => `ard:${pin < 14 ? `D${pin}` : `A${pin - 14}`}`;
