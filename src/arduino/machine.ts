// Papan virtual: menjalankan sketch dan menghitung rangkaian pada waktu simulasi.
import { BOARDS, type BoardId, type BoardSpec } from '../sim/boards.js';
import { solve, type Solution } from '../sim/circuit.js';
import { defaultPins, MODULE_PINS, PART_NAME, type Part, type PartType, type PinState } from '../sim/types.js';
import { blankOled, Lcd, Oled, type Screen } from './display.js';
import { compile, execute, type Host, type Run } from './interpreter.js';
import { necFrame } from './ir.js';
import { SketchError } from './lexer.js';

const STEP_US = 5; // perkiraan waktu satu perintah (digitalWrite di Uno sekitar 4 µs)
const MAX_STEPS = 20_000; // per panggilan step(), agar UI tidak macet
const CAP_STEP_US = 2000; // langkah waktu pengisian kapasitor
const FLASH_US = 150_000; // lama lampu pemancar/penerima IR berkedip
const AXES = ['X', 'Y', 'Z'] as const;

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

const isScreen = (p: Part) => p.type === 'lcd' || p.type === 'lcd2004' || p.type === 'oled';

export class Machine {
  readonly board: BoardSpec;
  pins: PinState[];
  /** tegangan tiap kapasitor */
  private charge = new Map<string, number>();
  private chargedAt = 0;
  burned = new Set<string>();
  serial = '';
  time = 0; // mikrodetik
  error: SketchError | null = null;
  /** sudut tiap komponen servo */
  angles = new Map<string, number>();
  private servos: { pin: number | null; angle: number }[] = [];
  private lcd = new Lcd();
  private oled = new Oled();
  private ir = { receive: null as number | null, send: null as number | null, data: 0, pending: false, sending: false };
  private flash = new Map<string, number>();
  private motion = { at: -Infinity, angle: [0, 0, 0], rate: [0, 0, 0], temperature: 0, used: false };
  private triggered = new Map<number, boolean>();
  private wake = 0;
  private toneEnd = new Map<number, number>();
  private program: Run | null = null;
  private parts: Part[];
  private cache: Solution | null = null;

  constructor(parts: Part[], code: string, board: BoardId = 'uno') {
    this.board = BOARDS[board];
    this.pins = defaultPins(this.board.pinCount);
    this.parts = parts;
    this.program = execute(compile(code, this.board.constants), this.host());
  }

  setParts(parts: Part[]) {
    if (parts !== this.parts) {
      this.integrate(); // muatan dihitung dengan rangkaian lama dulu
      this.parts = parts;
      this.cache = null;
    }
  }

  private solve() {
    return solve(this.parts, this.pins, this.burned, { board: this.board.id, charge: this.charge, dt: CAP_STEP_US / 1e6 });
  }

  /** isi/kosongkan kapasitor sampai waktu sekarang */
  private integrate() {
    const caps = this.parts.filter((p) => p.type === 'capacitor');
    if (!caps.length) { this.chargedAt = this.time; return; }
    while (this.chargedAt < this.time) {
      if (Date.now() > deadline) throw new SketchError('Program terlalu berat untuk dinilai', 0);
      const us = Math.min(CAP_STEP_US, this.time - this.chargedAt);
      const sol = solve(this.parts, this.pins, this.burned, { board: this.board.id, charge: this.charge, dt: us / 1e6 });
      for (const p of caps) {
        const i = sol.parts.get(p.id)?.i ?? 0;
        this.charge.set(p.id, (this.charge.get(p.id) ?? 0) + (i * us) / (p.props.capacitance ?? 1000));
      }
      this.chargedAt += us;
      this.cache = null;
    }
  }

  solution(): Solution {
    if (!this.cache) {
      let sol = this.solve();
      let burnt = false;
      for (const p of this.parts) {
        if ((p.type === 'led' || p.type === 'rgb') && !this.burned.has(p.id) && (sol.parts.get(p.id)?.peak ?? 0) > 0.04) {
          this.burned.add(p.id);
          burnt = true;
        }
      }
      // peringatan korsleting/arus berlebih dihitung sebelum LED putus
      if (burnt) sol = { ...this.solve(), warnings: sol.warnings };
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
          this.integrate();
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
    this.integrate();
    this.solution();
    this.moveServos();
  }

  private moveServos() {
    const sol = this.solution();
    for (const p of this.parts) {
      if (p.type !== 'servo' || !sol.powered.has(p.id)) continue;
      const signal = sol.net(p.pins[0]);
      const servo = this.servos.find((s) => s.pin !== null && sol.net(`ard:${this.board.pinName(s.pin)}`) === signal);
      if (servo) this.angles.set(p.id, servo.angle);
      else if (!this.angles.has(p.id)) this.angles.set(p.id, 90);
    }
  }

  /** apakah SDA dan SCL sebuah layar tersambung ke pin I2C yang benar */
  private i2c(part: Part, sol: Solution) {
    const names = MODULE_PINS[part.type]!;
    const sda = sol.net(part.pins[names.indexOf('SDA')]), scl = sol.net(part.pins[names.indexOf('SCL')]);
    const a = sol.net(`ard:${this.board.sda}`), b = sol.net(`ard:${this.board.scl}`);
    return { ok: sda === a && scl === b, swapped: sda === b && scl === a, sda: sda === a, scl: scl === b };
  }

  /** isi tiap layar yang menyala */
  screens(): Map<string, Screen> {
    const sol = this.solution();
    const out = new Map<string, Screen>();
    for (const p of this.parts) {
      if (!isScreen(p) || !sol.powered.has(p.id)) continue;
      const wired = this.i2c(p, sol).ok;
      if (p.type === 'oled') out.set(p.id, wired && this.oled.ready ? this.oled.view(this.time) : blankOled());
      else {
        const [cols, rows] = p.type === 'lcd2004' ? [20, 4] : [16, 2];
        out.set(p.id, wired && this.lcd.ready ? this.lcd.view(this.time, cols, rows) : { lines: Array<string>(rows).fill(''), backlight: false });
      }
    }
    return out;
  }

  /** petunjuk untuk komponen yang sudah dipakai kode tetapi belum bekerja */
  hints(): string[] {
    const ir = this.ir.receive !== null || this.ir.sending;
    if (!this.lcd.ready && !this.oled.ready && !this.motion.used && !ir) return [];
    const sol = this.solution();
    const { sda, scl, pinLabel, pinName } = this.board;
    const sdaName = pinLabel(sda), sclName = pinLabel(scl);
    const out = this.parts.flatMap((p) => {
      const screen = isScreen(p) && (p.type === 'oled' ? this.oled.ready : this.lcd.ready);
      if (!screen && !(p.type === 'mpu6050' && this.motion.used)) return [];
      const name = p.type === 'oled' ? 'OLED' : p.type === 'mpu6050' ? 'MPU6050' : 'LCD';
      if (!sol.powered.has(p.id)) return [`${name} belum dapat daya: sambungkan VCC ke ${pinLabel('5V')} dan GND ke GND.`];
      const wire = this.i2c(p, sol);
      if (wire.swapped) return [`Kabel ${name} tertukar: SDA harus ke ${sdaName} dan SCL ke ${sclName}.`];
      if (!wire.ok) {
        const missing = [!wire.sda && `SDA ke ${sdaName}`, !wire.scl && `SCL ke ${sclName}`].filter(Boolean).join(' dan ');
        return [`${name} belum ${p.type === 'mpu6050' ? 'terhubung' : 'menerima data'}: sambungkan ${missing}.`];
      }
      if (p.type === 'oled' && this.time > 1_000_000) {
        if (this.oled.uncolored) return ['Teks OLED belum tampak: panggil display.setTextColor(SSD1306_WHITE).'];
        if (this.oled.drew && !this.oled.shown) return ['OLED masih kosong: panggil display.display() setelah menggambar.'];
      }
      return [];
    });
    const unwired = (type: PartType, pin: number) =>
      this.parts.some((p) => p.type === type) && !this.wired(type, pin)
        ? [`${PART_NAME[type]} belum tersambung ke ${pinLabel(pinName(pin))}: cek VCC, GND, dan kaki sinyalnya.`] : [];
    if (this.ir.receive !== null) out.push(...unwired('irrecv', this.ir.receive));
    if (this.ir.sending) out.push(...unwired('irtx', this.ir.send ?? 3));
    return out;
  }

  /** modul menyala yang kaki pertamanya (sinyal) tersambung ke `pin` */
  private wired(type: PartType, pin: number): Part | undefined {
    const sol = this.solution();
    const net = sol.net(`ard:${this.board.pinName(pin)}`);
    return this.parts.find((p) => p.type === type && sol.powered.has(p.id) && sol.net(p.pins[0]) === net);
  }

  private deliver(raw: number) {
    if (this.ir.receive === null || this.ir.pending) return; // library asli juga menunggu resume()
    const receiver = this.wired('irrecv', this.ir.receive);
    if (!receiver) return;
    this.ir.data = raw;
    this.ir.pending = true;
    this.flash.set(receiver.id, this.time + FLASH_US);
  }

  /** tombol remote ditekan ke arah penerima `id` */
  remote(id: string, command: number) {
    const part = this.parts.find((p) => p.id === id);
    if (part && this.ir.receive !== null && this.wired('irrecv', this.ir.receive)) this.deliver(necFrame(0, command));
  }

  /** komponen yang sedang berkedip */
  flashing(): string[] {
    return [...this.flash].filter(([, until]) => until > this.time).map(([id]) => id);
  }

  private gyro(method: string): number {
    this.motion.used = true;
    const sol = this.solution();
    const part = this.parts.find((p) => p.type === 'mpu6050' && sol.powered.has(p.id) && this.i2c(p, sol).ok);
    if (method === 'begin') return part ? 0 : 2; // kode galat Wire: tidak ada yang menjawab
    const m = this.motion;
    if (method === 'update' && part) {
      const angle = AXES.map((a) => part.props[`angle${a}`] ?? 0);
      const seconds = Math.max(0.1, (this.time - m.at) / 1e6);
      m.rate = m.at === -Infinity ? [0, 0, 0] : angle.map((v, k) => (v - m.angle[k]) / seconds);
      m.angle = angle;
      m.temperature = part.props.temperature ?? 28;
      m.at = this.time;
    }
    if (method === 'getTemp') return m.temperature;
    const axis = AXES.indexOf(method.slice(-1) as 'X');
    if (axis < 0) return 0;
    if (method.startsWith('getAngle')) return m.angle[axis];
    if (method.startsWith('getGyro')) return m.rate[axis];
    if (method.startsWith('getAcc')) {
      if (m.at === -Infinity) return 0;
      const [roll, pitch] = m.angle.map((v) => (v * Math.PI) / 180);
      return [-Math.sin(pitch), Math.sin(roll) * Math.cos(pitch), Math.cos(roll) * Math.cos(pitch)][axis];
    }
    return 0;
  }

  /** lama pulsa keluaran sensor warna TCS3200 yang tersambung ke jaringan `out` */
  private colorPulse(sol: Solution, out: string): number | null {
    const part = this.parts.find((p) => p.type === 'color' && sol.powered.has(p.id) && sol.net(p.pins[6]) === out);
    if (!part) return null;
    const ground = sol.volt(part.pins[1]);
    const [s0, s1, s2, s3] = [2, 3, 4, 5].map((k) => sol.volt(part.pins[k]) - ground > 2);
    // S0 dan S1 mengatur skala frekuensi: mati, 2%, 20%, atau 100%
    const scale = s0 ? (s1 ? 0.2 : 1) : s1 ? 10 : 0;
    const rgb = [1, 3, 5].map((k) => Number.parseInt((part.props.color ?? '#d62828').slice(k, k + 2), 16) / 255);
    // S2 dan S3 memilih saringan warna: merah, biru, tanpa saringan, atau hijau
    const clear = s2 && !s3;
    const light = clear ? (rgb[0] + rgb[1] + rgb[2]) / 3 : rgb[s2 ? 1 : s3 ? 2 : 0];
    return Math.round((clear ? 15 + (1 - light) * 90 : 25 + (1 - light) * 225) * scale);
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
    this.integrate();
    this.pins = this.pins.map((p, i) => (i === pin ? { ...p, ...patch } : p));
    this.cache = null;
  }

  private host(): Host {
    const board = this.board;
    const label = (pin: number) => board.pinLabel(board.pinName(pin));
    const valid = (pin: number) => {
      if (!board.io.includes(pin)) throw new SketchError(`Pin ${pin} tidak ada di ${board.name}`, 0);
      return pin;
    };
    const output = (pin: number) => {
      if (board.inputOnly.includes(valid(pin))) throw new SketchError(`${label(pin)} hanya bisa dipakai sebagai input`, 0);
      return pin;
    };
    // di Arduino analogRead(0) sama dengan analogRead(A0)
    const analogPin = (p: number) => {
      const [a0, channels] = board.analogAlias ?? [0, 0];
      // ATtiny85 memakai nomor kanal ADC yang tidak berurutan dengan nomor pinnya
      const pin = valid(board.analogChannels?.[p] ?? (p < channels ? p + a0 : p));
      if (!board.analog.includes(pin)) throw new SketchError(`${label(pin)} tidak bisa dipakai untuk analogRead`, 0);
      return pin;
    };
    const net = (sol: Solution, pin: number) => sol.net(`ard:${board.pinName(pin)}`);
    const volt = (pin: number) => this.solution().volt(`ard:${board.pinName(pin)}`);
    return {
      constants: board.constants,
      wideInt: board.wideInt,
      pinMode: (p, mode) => {
        const pin = mode === 1 ? output(p) : valid(p);
        const pullup = mode === 2 && !board.inputOnly.includes(pin) && !board.noPullup?.includes(pin);
        this.update(pin, { mode: mode === 1 ? 'OUTPUT' : pullup ? 'INPUT_PULLUP' : 'INPUT', pwm: null, tone: null });
      },
      digitalWrite: (p, v) => {
        const pin = this.pins[output(p)];
        const value = v ? 1 : 0;
        if (pin.mode === 'OUTPUT' && pin.value === 1 && !value) this.triggered.set(p, true);
        if (pin.mode === 'OUTPUT') this.update(p, { value, pwm: null, tone: null });
        else this.update(p, { mode: value ? 'INPUT_PULLUP' : 'INPUT' });
      },
      digitalRead: (p) => (volt(valid(p)) > board.logic / 2 ? 1 : 0),
      analogRead: (p) => {
        const v = volt(analogPin(p));
        return Math.max(0, Math.min(board.adcMax, Math.round((v / board.logic) * board.adcMax)));
      },
      analogWrite: (p, v) => {
        const duty = Math.max(0, Math.min(255, Math.trunc(v)));
        const hasPwm = board.pwm.includes(output(p));
        if (!hasPwm || duty === 0 || duty === 255)
          this.update(p, { mode: 'OUTPUT', pwm: null, tone: null, value: duty >= 128 ? 1 : 0 });
        else this.update(p, { mode: 'OUTPUT', pwm: duty / 255, tone: null });
      },
      tone: (p, freq, duration) => {
        this.update(output(p), { mode: 'OUTPUT', pwm: 0.5, tone: freq });
        if (duration) this.toneEnd.set(p, this.time + duration * 1000);
        else this.toneEnd.delete(p);
      },
      noTone: (p) => this.stopTone(valid(p)),
      micros: () => this.time,
      print: (text) => {
        if (board.noSerial) throw new SketchError(`${board.name} tidak punya Serial Monitor. Pakai LED atau layar untuk melihat hasil.`, 0);
        this.serial = (this.serial + text).slice(-4000);
      },
      pulseIn: (p) => {
        const sol = this.solution();
        const echo = net(sol, valid(p));
        const color = this.colorPulse(sol, echo);
        if (color !== null) return color;
        for (const part of this.parts) {
          if (part.type !== 'ultrasonic' || !sol.powered.has(part.id) || sol.net(part.pins[2]) !== echo) continue;
          const trig = sol.net(part.pins[1]);
          const source = [...this.triggered.keys()].find((t) => net(sol, t) === trig);
          if (source === undefined) continue;
          this.triggered.delete(source);
          const cm = part.props.distance ?? 50;
          return cm <= 400 ? Math.round(Math.max(2, cm) * 58.2) : 0;
        }
        return 0;
      },
      dht: (p) => {
        const sol = this.solution();
        const data = net(sol, valid(p));
        const part = this.parts.find((q) => (q.type === 'dht' || q.type === 'dht22') && sol.powered.has(q.id) && sol.net(q.pins[1]) === data);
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
      lcd: (method, args, text, data) => this.lcd.command(method, args, (method === 'print' ? text.replace(/[\u00df\uffdf]/g, '°') : text), data),
      oled: (method, args, text, data) => this.oled.command(method, args, text, data, this.time),
      textBounds: (text, x, y) => this.oled.bounds(text, x, y),
      irBegin: (role, pin) => {
        this.ir[role] = pin === null ? null : role === 'send' ? output(pin) : valid(pin);
        if (role === 'receive') this.ir.pending = false;
        else this.ir.sending = true;
      },
      irDecode: () => this.ir.pending,
      irData: () => this.ir.data,
      irResume: () => { this.ir.pending = false; },
      irSend: (raw) => {
        this.ir.sending = true;
        const sender = this.wired('irtx', this.ir.send ?? valid(3));
        if (!sender) return;
        this.flash.set(sender.id, this.time + FLASH_US);
        this.deliver(raw);
      },
      mpu: (method) => this.gyro(method),
    };
  }
}
