// Papan virtual: menjalankan sketch dan menghitung rangkaian pada waktu simulasi.
import { solve, type Solution } from '../sim/circuit';
import { defaultPins, type Part, type PinState } from '../sim/types';
import { compile, execute, type Host, type Run } from './interpreter';
import { SketchError } from './lexer';

const STEP_US = 2; // perkiraan waktu satu perintah
const MAX_STEPS = 20_000; // per panggilan step(), agar UI tidak macet

export class Machine {
  pins: PinState[] = defaultPins();
  burned = new Set<string>();
  serial = '';
  time = 0; // mikrodetik
  error: SketchError | null = null;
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
    };
  }
}

const pinHole = (pin: number) => `ard:${pin < 14 ? `D${pin}` : `A${pin - 14}`}`;
