// Papan virtual: menjalankan sketch dan menghitung rangkaian pada waktu simulasi.
import { BOARDS, type BoardId, type BoardSpec } from '../sim/boards.js';
import { solve, type Solution } from '../sim/circuit.js';
import { defaultPins, I2C_ADDRESSES, MODULE_PINS, PART_NAME, type Part, type PartType, type PinState } from '../sim/types.js';
import { blankOled, Lcd, Oled, type Screen } from './display.js';
import { compile, execute, type Host, type Run } from './interpreter.js';
import { necFrame } from './ir.js';
import { SketchError } from './lexer.js';
import { AP_IP, Wifi, type WebResponse } from './esp.js';

const STEP_US = 5; // perkiraan waktu satu perintah (digitalWrite di Uno sekitar 4 µs)
const MAX_STEPS = 20_000; // per panggilan step(), agar UI tidak macet
const CAP_STEP_US = 2000; // langkah waktu pengisian kapasitor
const FLASH_US = 150_000; // lama lampu pemancar/penerima IR berkedip
const ISR_STEPS = 5_000; // fungsi interrupt yang lebih panjang dianggap macet
const AXES = ['X', 'Y', 'Z'] as const;
const WIFI_BOARDS: BoardId[] = ['esp32', 'esp32c3', 'nodemcu', 'd1mini'];
/** kaki sentuh bawaan ESP32 */
const TOUCH_PINS = [4, 2, 15, 13, 12, 14, 27, 33, 32];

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
const addressOfPart = (p: Part) => p.props.address ?? I2C_ADDRESSES[p.type]![0];
const hexByte = (v: number) => `0x${v.toString(16).toUpperCase().padStart(2, '0')}`;
const int16 = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v))) & 0xffff;

/** angka "acak" yang tetap sama untuk pin dan waktu yang sama, supaya penilaian bisa diulang */
function noise(pin: number, slot: number) {
  let h = Math.imul(pin + 1, 0x9e3779b1) ^ Math.imul(slot + 7, 0x5f356495);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
}

/** perangkat di luar rangkaian yang dipakai program: sentuhan, HP Bluetooth, dan browser */
export interface Virtual {
  serialInput: boolean;
  touch: { pin: number; label: string; on: boolean }[];
  bluetooth: { name: string; log: string } | null;
  web: { address: string | null; loading: boolean; response: WebResponse | null } | null;
}

export class Machine {
  readonly board: BoardSpec;
  pins: PinState[];
  /** waktu terakhir induktor menghasilkan lonjakan tegangan */
  private spiked = -Infinity;
  /** tegangan tiap kapasitor, arus tiap induktor */
  private charge = new Map<string, number>();
  private chargedAt = 0;
  burned = new Set<string>();
  serial = '';
  time = 0; // mikrodetik
  error: SketchError | null = null;
  /** sudut tiap komponen servo */
  angles = new Map<string, number>();
  private servos: { pin: number | null; angle: number }[] = [];
  private lcds: Lcd[] = [];
  private oleds: Oled[] = [];
  private bus = { address: 0, out: [] as number[], in: [] as number[] };
  private mpu = { pointer: 0, awake: false, gyroRange: 0, accRange: 0, asleepRead: false };
  /** pin yang baru saja dibaca saat mengambang -> waktunya */
  private unsure = new Map<number, number>();
  private ir = { receive: null as number | null, send: null as number | null, data: 0, pending: false, sending: false };
  private flash = new Map<string, number>();
  private motion = { at: -Infinity, angle: [0, 0, 0], rate: [0, 0, 0], temperature: 0, used: false };
  private triggered = new Map<number, boolean>();
  private wake = 0;
  private toneEnd = new Map<number, number>();
  private program: Run | null = null;
  private parts: Part[];
  private cache: Solution | null = null;
  /** interrupt yang terpasang, per pin */
  private isr = new Map<number, { mode: number; level: boolean; run: () => Run<unknown> }>();
  private pending = new Set<number>();
  private allowed = true;
  private inIsr = false;
  /** rangkaian berubah sejak tepi sinyal terakhir diperiksa */
  private changed = false;
  private isrDelayed = -Infinity;
  private inputs = { serial: [] as number[], bt: [] as number[] };
  private readsSerial = false;
  private bt: { name: string; log: string } | null = null;
  private wifi = new Wifi();
  private touchPins = new Set<number>();
  private touched = new Set<number>();
  private ledcPins = new Map<number, { freq: number; bits: number; channel: number | null }>();
  private ledcChannels = new Map<number, { freq: number; bits: number }>();

  constructor(parts: Part[], code: string, board: BoardId = 'uno') {
    this.board = BOARDS[board];
    this.pins = defaultPins(this.board.pinCount);
    this.parts = parts;
    const program = compile(code, this.board.constants);
    this.checkLibraries(program.includes);
    this.program = execute(program, this.host());
  }

  private checkLibraries(includes: ReadonlySet<string>) {
    const { id, name } = this.board;
    const fail = (message: string) => { throw new SketchError(message, 0); };
    if (includes.has('BluetoothSerial.h') && id !== 'esp32')
      fail(id === 'esp32c3' ? 'ESP32-C3 hanya punya BLE, yang belum disimulasikan. Pakai board ESP32 DevKit.' : `${name} tidak punya Bluetooth. Pilih board ESP32 DevKit.`);
    const esp32 = includes.has('WiFi.h') || includes.has('WebServer.h');
    const esp8266 = includes.has('ESP8266WiFi.h') || includes.has('ESP8266WebServer.h');
    if (!esp32 && !esp8266) return;
    if (!WIFI_BOARDS.includes(id)) fail(`${name} tidak punya WiFi. Pilih board ESP32 atau NodeMCU.`);
    const is8266 = id === 'nodemcu' || id === 'd1mini';
    if (is8266 && esp32) fail(`Untuk ${name} pakai <ESP8266WiFi.h> dan <ESP8266WebServer.h>.`);
    if (!is8266 && esp8266) fail(`Untuk ${name} pakai <WiFi.h> dan <WebServer.h>.`);
  }

  /** teks yang diketik pengguna di Serial Monitor atau HP virtual, diakhiri baris baru */
  send(port: 'serial' | 'bt', text: string) {
    const queue = this.inputs[port], line = text.slice(0, 200);
    const bytes = [...`${line}\n`].map((c) => c.charCodeAt(0) & 255);
    queue.push(...bytes.slice(0, Math.max(0, 1000 - queue.length)));
    if (port === 'bt' && this.bt) this.bt.log = `${this.bt.log}> ${line}\n`.slice(-2000);
  }

  touch(pin: number, on: boolean) {
    if (on) this.touched.add(pin);
    else this.touched.delete(pin);
  }

  /** buka alamat di browser virtual */
  browse(url: string, method = 1) {
    if (this.wifi.server && this.wifi.address(this.time)) this.wifi.open(url, this.time, method);
  }

  virtual(): Virtual {
    const { wifi } = this;
    return {
      serialInput: this.readsSerial,
      touch: [...this.touchPins].map((pin) => ({ pin, label: this.board.pinLabel(this.board.pinName(pin)), on: this.touched.has(pin) })),
      bluetooth: this.bt && { ...this.bt },
      web: wifi.server && { address: wifi.address(this.time), loading: wifi.request !== null, response: wifi.response },
    };
  }

  setParts(parts: Part[]) {
    if (parts !== this.parts) {
      this.integrate(); // muatan dihitung dengan rangkaian lama dulu
      this.parts = parts;
      this.invalidate();
      this.edges(); // tombol yang ditekan lalu dilepas sebelum step() tetap tercatat
    }
  }

  private invalidate() {
    this.cache = null;
    this.changed = true;
  }

  private level(pin: number) {
    return this.solution().volt(`ard:${this.board.pinName(pin)}`) > this.board.logic / 2;
  }

  /** catat pin ber-interrupt yang tegangannya baru berubah sesuai modenya */
  private edges() {
    if (!this.changed || !this.isr.size) return;
    this.changed = false;
    for (const [pin, isr] of this.isr) {
      if (this.floating(pin)) { this.unsure.set(pin, this.time); continue; }
      const level = this.level(pin);
      if (level === isr.level) continue;
      isr.level = level;
      // 1 = CHANGE, 2 = FALLING, 3 = RISING
      if (isr.mode === 1 || (isr.mode === 3) === level) this.pending.add(pin);
    }
  }

  private interrupt() {
    this.edges();
    while (this.allowed && this.pending.size) {
      const pin = this.pending.values().next().value!;
      this.pending.delete(pin);
      const isr = this.isr.get(pin);
      if (!isr) continue;
      const run = isr.run();
      this.inIsr = true;
      for (let steps = 0, r = run.next(); !r.done; steps++, r = run.next()) {
        if (r.value > 0) this.isrDelayed = this.time;
        if (steps > ISR_STEPS) throw new SketchError('Fungsi interrupt berjalan terlalu lama. Buat singkat: cukup ubah variabel, lalu olah di loop().', 0);
        this.time += STEP_US;
      }
      this.inIsr = false;
      this.edges();
    }
  }

  private solve() {
    return solve(this.parts, this.pins, this.burned, { board: this.board.id, charge: this.charge, dt: CAP_STEP_US / 1e6 });
  }

  /** majukan isi kapasitor dan arus induktor sampai waktu sekarang */
  private integrate() {
    const stores = this.parts.filter((p) => p.type === 'capacitor' || p.type === 'inductor');
    if (!stores.length) { this.chargedAt = this.time; return; }
    while (this.chargedAt < this.time) {
      if (Date.now() > deadline) throw new SketchError('Program terlalu berat untuk dinilai', 0);
      const us = Math.min(CAP_STEP_US, this.time - this.chargedAt);
      const sol = solve(this.parts, this.pins, this.burned, { board: this.board.id, charge: this.charge, dt: us / 1e6 });
      for (const p of stores) {
        const reading = sol.parts.get(p.id);
        const i = reading?.i ?? 0;
        if (p.type === 'inductor') {
          this.charge.set(p.id, i);
          if (Math.abs(reading?.v ?? 0) > 30) this.spiked = this.time;
        } else this.charge.set(p.id, (this.charge.get(p.id) ?? 0) + (i * us) / (p.props.capacitance ?? 1000));
      }
      this.chargedAt += us;
      this.invalidate();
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
      while (!this.error && this.time < target) {
        if (Date.now() > deadline) throw new SketchError('Program terlalu berat untuk dinilai', 0);
        this.interrupt(); // tetap jalan walau loop() sudah tidak berisi apa-apa
        if (!this.program) break;
        if (this.wake > this.time) {
          this.time = Math.min(this.wake, target);
          this.expireTones();
          continue;
        }
        const r = this.program.next();
        if (r.done) { this.program = null; continue; }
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
      const pulsed = this.ledcAngle(sol, signal);
      if (pulsed !== null) { this.angles.set(p.id, pulsed); continue; }
      const servo = this.servos.find((s) => s.pin !== null && sol.net(`ard:${this.board.pinName(s.pin)}`) === signal);
      if (servo) this.angles.set(p.id, servo.angle);
      else if (!this.angles.has(p.id)) this.angles.set(p.id, 90);
    }
  }

  /** sudut servo yang digerakkan dengan ledc 50 Hz: pulsa 0,5–2,5 ms */
  private ledcAngle(sol: Solution, signal: string): number | null {
    for (const [pin, { freq }] of this.ledcPins) {
      const duty = this.pins[pin].pwm;
      if (duty === null || freq < 40 || freq > 100 || sol.net(`ard:${this.board.pinName(pin)}`) !== signal) continue;
      const us = (duty / freq) * 1e6;
      if (us >= 400 && us <= 2600) return Math.round(Math.max(0, Math.min(180, ((us - 500) / 2000) * 180)));
    }
    return null;
  }

  /** apakah SDA dan SCL sebuah layar tersambung ke pin I2C yang benar */
  private i2c(part: Part, sol: Solution) {
    const names = MODULE_PINS[part.type]!;
    const sda = sol.net(part.pins[names.indexOf('SDA')]), scl = sol.net(part.pins[names.indexOf('SCL')]);
    const a = sol.net(`ard:${this.board.sda}`), b = sol.net(`ard:${this.board.scl}`);
    return { ok: sda === a && scl === b, swapped: sda === b && scl === a, sda: sda === a, scl: scl === b };
  }

  /** objek di kode yang berbicara dengan modul layar ini */
  private driver<S extends Lcd | Oled>(part: Part, objects: S[]): S | undefined {
    const match = objects.find((o) => o.address === addressOfPart(part));
    if (match || part.props.address !== undefined || objects.length !== 1) return match;
    // satu layar dan satu objek, alamat modul belum diatur: alamat apa pun diterima
    const alone = this.parts.filter((q) => isScreen(q) && (q.type === 'oled') === (part.type === 'oled')).length === 1;
    return alone ? objects[0] : undefined;
  }

  /** isi tiap layar yang menyala */
  screens(): Map<string, Screen> {
    const sol = this.solution();
    const out = new Map<string, Screen>();
    for (const p of this.parts) {
      if (!isScreen(p) || !sol.powered.has(p.id)) continue;
      const wired = this.i2c(p, sol).ok;
      if (p.type === 'oled') {
        const oled = this.driver(p, this.oleds);
        out.set(p.id, wired && oled?.ready ? oled.view(this.time) : blankOled());
      } else {
        const [cols, rows] = p.type === 'lcd2004' ? [20, 4] : [16, 2];
        const lcd = this.driver(p, this.lcds);
        out.set(p.id, wired && lcd?.ready ? lcd.view(this.time, cols, rows) : { lines: Array<string>(rows).fill(''), backlight: false });
      }
    }
    return out;
  }

  /** objek layar di kode yang tidak punya modul dengan alamat yang sama */
  private orphans(): string[] {
    const check = (name: string, objects: (Lcd | Oled)[], parts: Part[]) =>
      !parts.length ? [] : objects
        .filter((o) => o.ready && !parts.some((p) => this.driver(p, objects) === o))
        .map((o) => `Di kode ada ${name} beralamat ${hexByte(o.address)}, tetapi tidak ada modul dengan alamat itu. Atur alamatnya di panel modul.`);
    return [
      ...check('LCD', this.lcds, this.parts.filter((p) => p.type === 'lcd' || p.type === 'lcd2004')),
      ...check('OLED', this.oleds, this.parts.filter((p) => p.type === 'oled')),
    ];
  }

  /** pin yang terbaca acak karena tidak ada yang menentukan tegangannya */
  private floatingHints(): string[] {
    return [...this.unsure].filter(([, at]) => this.time - at < 1_500_000).map(([pin]) =>
      `${this.board.pinLabel(this.board.pinName(pin))} mengambang, jadi bacaannya acak. Pakai INPUT_PULLUP atau pasang resistor pull-down ke GND.`);
  }

  /** petunjuk untuk komponen yang sudah dipakai kode tetapi belum bekerja */
  hints(): string[] {
    const ir = this.ir.receive !== null || this.ir.sending;
    const floating = this.floatingHints();
    if (this.wifi.request && this.time - this.wifi.requestedAt > 3_000_000 && this.wifi.address(this.time))
      floating.push('Browser masih menunggu: panggil server.handleClient() di loop(), dan hindari delay() yang panjang.');
    if (this.wifi.server && !this.wifi.address(this.time) && this.time > 3_000_000)
      floating.push('Web server belum bisa dibuka: hubungkan dulu dengan WiFi.begin() atau WiFi.softAP().');
    if (this.time - this.isrDelayed < 3_000_000)
      floating.push('delay() di dalam fungsi interrupt tidak bekerja, sama seperti di Arduino asli. Pindahkan ke loop().');
    if (this.time - this.spiked < 3_000_000)
      floating.push('Lonjakan tegangan tinggi di induktor saat arusnya diputus. Di alat asli bisa merusak transistor: pasang dioda paralel dengan garisnya ke sisi +.');
    const ready = this.lcds.some((o) => o.ready) || this.oleds.some((o) => o.ready);
    if (!ready && !this.motion.used && !ir) return floating;
    const sol = this.solution();
    const { sda, scl, pinLabel, pinName } = this.board;
    const sdaName = pinLabel(sda), sclName = pinLabel(scl);
    const out = this.parts.flatMap((p) => {
      const oled = p.type === 'oled' ? this.driver(p, this.oleds) : undefined;
      const screen = isScreen(p) && (p.type === 'oled' ? oled : this.driver(p, this.lcds))?.ready;
      if (!screen && !(p.type === 'mpu6050' && this.motion.used)) return [];
      const name = p.type === 'oled' ? 'OLED' : p.type === 'mpu6050' ? 'MPU6050' : 'LCD';
      if (!sol.powered.has(p.id)) return [`${name} belum dapat daya: sambungkan VCC ke ${pinLabel('5V')} dan GND ke GND.`];
      const wire = this.i2c(p, sol);
      if (wire.swapped) return [`Kabel ${name} tertukar: SDA harus ke ${sdaName} dan SCL ke ${sclName}.`];
      if (!wire.ok) {
        const missing = [!wire.sda && `SDA ke ${sdaName}`, !wire.scl && `SCL ke ${sclName}`].filter(Boolean).join(' dan ');
        return [`${name} belum ${p.type === 'mpu6050' ? 'terhubung' : 'menerima data'}: sambungkan ${missing}.`];
      }
      if (p.type === 'mpu6050' && this.mpu.asleepRead)
        return ['MPU6050 masih tidur, jadi datanya nol: tulis 0 ke register 0x6B di setup().'];
      if (oled && this.time > 1_000_000) {
        if (oled.uncolored) return ['Teks OLED belum tampak: panggil display.setTextColor(SSD1306_WHITE).'];
        if (oled.drew && !oled.shown) return ['OLED masih kosong: panggil display.display() setelah menggambar.'];
      }
      return [];
    });
    out.push(...this.orphans(), ...floating);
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

  /** modul MPU6050 yang menyala dan tersambung ke bus I2C */
  private gyroPart(sol: Solution) {
    return this.parts.find((p) => p.type === 'mpu6050' && sol.powered.has(p.id) && this.i2c(p, sol).ok);
  }

  /** baca kemiringan terbaru; kecepatan putar dihitung dari perubahannya */
  private sample(part: Part) {
    const m = this.motion;
    const angle = AXES.map((a) => part.props[`angle${a}`] ?? 0);
    const seconds = Math.max(0.1, (this.time - m.at) / 1e6);
    m.rate = m.at === -Infinity ? [0, 0, 0] : angle.map((v, k) => (v - m.angle[k]) / seconds);
    m.angle = angle;
    m.temperature = part.props.temperature ?? 28;
    m.at = this.time;
  }

  /** percepatan (g) pada sumbu X, Y, Z dari kemiringan */
  private gravity() {
    const [roll, pitch] = this.motion.angle.map((v) => (v * Math.PI) / 180);
    return [-Math.sin(pitch), Math.sin(roll) * Math.cos(pitch), Math.cos(roll) * Math.cos(pitch)];
  }

  /** library MPU6050_light */
  private gyro(method: string): number {
    this.motion.used = true;
    const part = this.gyroPart(this.solution());
    if (method === 'begin') {
      if (part) this.mpu.awake = true;
      return part ? 0 : 2; // kode galat Wire: tidak ada yang menjawab
    }
    const m = this.motion;
    if (method === 'update' && part) this.sample(part);
    if (method === 'getTemp') return m.temperature;
    const axis = AXES.indexOf(method.slice(-1) as 'X');
    if (axis < 0) return 0;
    if (method.startsWith('getAngle')) return m.angle[axis];
    if (method.startsWith('getGyro')) return m.rate[axis];
    if (method.startsWith('getAcc')) return m.at === -Infinity ? 0 : this.gravity()[axis];
    return 0;
  }

  /** modul yang menjawab di alamat I2C ini */
  private device(address: number): Part | undefined {
    const sol = this.solution();
    return this.parts.find((p) => I2C_ADDRESSES[p.type] && addressOfPart(p) === address && sol.powered.has(p.id) && this.i2c(p, sol).ok);
  }

  /** register MPU6050 yang dibaca program, mulai 0x3B: percepatan, suhu, lalu gyro (big-endian) */
  private mpuRegister(at: number, data: number[]) {
    if (at === 0x75) return 0x68; // WHO_AM_I
    if (at === 0x6b) return this.mpu.awake ? 0 : 0x40;
    if (at < 0x3b || at > 0x48) return 0;
    const word = data[(at - 0x3b) >> 1];
    return (at - 0x3b) % 2 ? word & 255 : word >> 8;
  }

  private wire(method: string, args: number[]): number {
    const bus = this.bus, mpu = this.mpu;
    switch (method) {
      case 'beginTransmission': bus.address = args[0] & 127; bus.out = []; return 0;
      case 'write': if (bus.out.length < 32) bus.out.push(args[0] & 255); return 1;
      case 'available': return bus.in.length;
      case 'read': return bus.in.shift() ?? -1;
      case 'endTransmission': {
        const part = this.device(bus.address);
        if (bus.address === 0x68) this.motion.used = true;
        if (part?.type === 'mpu6050' && bus.out.length) {
          const [start, ...values] = bus.out;
          mpu.pointer = start;
          values.forEach((v, k) => {
            if (start + k === 0x6b) mpu.awake = !(v & 0x40);
            if (start + k === 0x1b) mpu.gyroRange = (v >> 3) & 3;
            if (start + k === 0x1c) mpu.accRange = (v >> 3) & 3;
          });
        }
        bus.out = [];
        return part ? 0 : 2; // 2 = alamat tidak dijawab
      }
      case 'requestFrom': {
        const address = args[0] & 127;
        if (address === 0x68) this.motion.used = true;
        const part = this.device(address);
        bus.in = [];
        if (part?.type !== 'mpu6050') return 0;
        const count = Math.max(0, Math.min(32, args[1]));
        const reads = mpu.pointer <= 0x48 && mpu.pointer + count > 0x3b;
        if (reads) {
          if (mpu.awake) this.sample(part);
          else mpu.asleepRead = true;
        }
        const m = this.motion;
        const data = !mpu.awake || !reads ? Array<number>(7).fill(0) : [
          ...this.gravity().map((g) => int16((g * 16384) / (1 << mpu.accRange))),
          int16((m.temperature - 36.53) * 340),
          ...m.rate.map((r) => int16((r * 131) / (1 << mpu.gyroRange))),
        ];
        bus.in = Array.from({ length: count }, (_, k) => this.mpuRegister(mpu.pointer + k, data));
        mpu.pointer += count;
        return count;
      }
    }
    return 0;
  }

  /** pin INPUT yang tidak ditentukan apa pun: bacaannya derau */
  private floating(pin: number) {
    if (this.pins[pin].mode !== 'INPUT') return false;
    return this.solution().floats(`ard:${this.board.pinName(pin)}`);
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

  private update(pin: number, change: Partial<PinState>) {
    const cur = this.pins[pin];
    const patch: Partial<PinState> = { dac: null, ...change }; // perintah keluaran lain mematikan DAC
    if ((Object.keys(patch) as (keyof PinState)[]).every((k) => (cur[k] ?? null) === patch[k])) return;
    this.integrate();
    this.pins = this.pins.map((p, i) => (i === pin ? { ...p, ...patch } : p));
    this.invalidate();
  }

  private ledc(method: string, args: number[], output: (pin: number) => number): number {
    const { id, name } = this.board;
    if (id !== 'esp32' && id !== 'esp32c3') throw new SketchError(`${method}() hanya ada di ESP32. ${name} memakai analogWrite().`, 0);
    const [first, second = 0, third = 0, fourth = 0] = args;
    const bits = (b: number) => Math.max(1, Math.min(16, Math.trunc(b)));
    /** pin yang dituju: lewat channel (cara lama) atau langsung (cara baru) */
    const targets = () => {
      if (this.ledcChannels.has(first)) return [...this.ledcPins].filter(([, c]) => c.channel === first).map(([pin]) => pin);
      if (!this.ledcPins.has(first)) throw new SketchError(`Panggil ledcAttach(${first}, frekuensi, resolusi) dulu di setup()`, 0);
      return [first];
    };
    const set = (pin: number, duty: number, tone: number | null) => {
      if (duty <= 0 || duty >= 1) this.update(pin, { mode: 'OUTPUT', pwm: null, tone: null, value: duty >= 1 ? 1 : 0 });
      else this.update(pin, { mode: 'OUTPUT', pwm: duty, tone });
    };
    switch (method) {
      case 'ledcAttach': case 'ledcAttachChannel':
        this.ledcPins.set(output(first), { freq: second, bits: bits(third), channel: method === 'ledcAttach' ? null : fourth });
        if (method === 'ledcAttachChannel') this.ledcChannels.set(fourth, { freq: second, bits: bits(third) });
        set(first, 0, null);
        return 1;
      case 'ledcSetup': this.ledcChannels.set(first, { freq: second, bits: bits(third) }); return second;
      case 'ledcAttachPin': {
        const channel = this.ledcChannels.get(second);
        if (!channel) throw new SketchError(`Panggil ledcSetup(${second}, frekuensi, resolusi) sebelum ledcAttachPin()`, 0);
        this.ledcPins.set(output(first), { ...channel, channel: second });
        set(first, 0, null);
        return 0;
      }
      case 'ledcWrite':
        for (const pin of targets()) {
          const max = 2 ** this.ledcPins.get(pin)!.bits - 1;
          set(pin, Math.max(0, Math.min(max, second)) / max, null);
        }
        this.moveServos();
        return 0;
      case 'ledcWriteTone':
        for (const pin of targets()) set(pin, second > 0 ? 0.5 : 0, second > 0 ? second : null);
        return second;
      default:
        this.update(output(first), { pwm: null, tone: null, value: 0 });
        this.ledcPins.delete(first);
        return 0;
    }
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
      digitalRead: (p) => {
        const pin = valid(p);
        if (!this.floating(pin)) return volt(pin) > board.logic / 2 ? 1 : 0;
        this.unsure.set(pin, this.time);
        return noise(pin, Math.floor(this.time / 20_000)) & 1;
      },
      analogRead: (p) => {
        const pin = analogPin(p);
        if (this.floating(pin)) {
          // pin kosong sengaja dibaca untuk randomSeed(); petunjuk hanya bila sudah ada kabelnya
          const sol = this.solution(), here = net(sol, pin);
          if (this.parts.some((part) => part.pins.some((h) => sol.net(h) === here))) this.unsure.set(pin, this.time);
          return Math.round(((150 + (noise(pin, Math.floor(this.time / 20_000)) % 500)) / 1023) * board.adcMax);
        }
        const v = volt(pin);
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
      lcdCreate: (address, cols, rows) => {
        if (this.lcds.length >= 4) throw new SketchError('Maksimal 4 LCD', 0);
        const lcd = new Lcd();
        lcd.command('config', [address, cols, rows], '');
        return this.lcds.push(lcd) - 1;
      },
      lcd: (screen, method, args, text, data) =>
        this.lcds[screen].command(method, args, (method === 'print' ? text.replace(/[\u00df\uffdf]/g, '°') : text), data),
      oledCreate: () => {
        if (this.oleds.length >= 2) throw new SketchError('Maksimal 2 OLED', 0);
        return this.oleds.push(new Oled()) - 1;
      },
      oled: (screen, method, args, text, data) => this.oleds[screen].command(method, args, text, data, this.time),
      textBounds: (screen, text, x, y) => this.oleds[screen].bounds(text, x, y),
      wire: (method, args) => this.wire(method, args),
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
      attach: (num, mode, run) => {
        const pin = board.interrupts ? board.interrupts[num] : num;
        if (pin === undefined) throw new SketchError(`Nomor interrupt ${num} tidak ada di ${board.name}. Tulis attachInterrupt(digitalPinToInterrupt(${label(board.interrupts![0]).replace(/\D/g, '')}), ...).`, 0);
        if (mode !== 1 && mode !== 2 && mode !== 3) throw new SketchError('Mode interrupt yang didukung: RISING, FALLING, atau CHANGE', 0);
        this.isr.set(valid(pin), { mode, run, level: this.level(pin) });
      },
      detach: (num) => {
        const pin = board.interrupts ? board.interrupts[num] : num;
        this.isr.delete(pin!);
        this.pending.delete(pin!);
      },
      interruptNumber: (pin) => {
        if (!board.interrupts) return valid(pin);
        const num = board.interrupts.indexOf(pin);
        if (num < 0) throw new SketchError(`${label(valid(pin))} tidak bisa dipakai untuk interrupt di ${board.name}. Pakai ${board.interrupts.map(label).join(' atau ')}.`, 0);
        return num;
      },
      interrupts: (on) => { this.allowed = on; },
      input: (port) => {
        if (port === 'serial') this.readsSerial = true;
        return this.inputs[port];
      },
      btBegin: (name) => { this.bt = { name: name.slice(0, 40), log: this.bt?.log ?? '' }; },
      btPrint: (text) => {
        if (!this.bt) throw new SketchError('Panggil SerialBT.begin("nama") dulu di setup()', 0);
        this.bt.log = (this.bt.log + text).slice(-2000);
      },
      ledc: (method, args) => this.ledc(method, args, output),
      dacWrite: (p, value) => {
        if (board.id !== 'esp32' || (p !== 25 && p !== 26)) throw new SketchError('dacWrite() hanya ada di ESP32 DevKit pada GPIO25 dan GPIO26', 0);
        const duty = Math.max(0, Math.min(255, Math.trunc(value))) / 255;
        this.update(p, { mode: 'OUTPUT', pwm: null, tone: null, value: duty >= 0.5 ? 1 : 0, dac: duty });
      },
      touchRead: (p) => {
        if (board.id !== 'esp32') throw new SketchError(`${board.name} tidak punya sensor sentuh. Pilih board ESP32 DevKit.`, 0);
        if (!TOUCH_PINS.includes(p)) throw new SketchError(`${label(valid(p))} bukan kaki sentuh. Pakai ${TOUCH_PINS.map(label).join(', ')}.`, 0);
        this.touchPins.add(p);
        return (this.touched.has(p) ? 10 : 70) + (noise(p, Math.floor(this.time / 50_000)) % 4);
      },
      wifi: (method, text) => {
        const wifi = this.wifi;
        switch (method) {
          case 'begin': wifi.begin(text, this.time); return 0;
          case 'status': return wifi.connected(this.time) ? 3 : 6;
          case 'localIP': return wifi.connected(this.time) ? wifi.address(this.time)! : '0.0.0.0';
          case 'softAP': wifi.ap = text; return 1;
          case 'softAPIP': return AP_IP;
          case 'disconnect': wifi.disconnect(); return 0;
          case 'RSSI': return wifi.connected(this.time) ? -55 : 0;
          case 'SSID': return wifi.ssid;
          default: return 0;
        }
      },
      webBegin: (port) => {
        this.wifi.server = { port, redirects: 0 };
        this.wifi.open('/', this.time); // halaman utama langsung terbuka begitu server siap
      },
      webNext: () => (this.wifi.address(this.time) ? this.wifi.request : null),
      webReply: (status, type, body, location) => this.wifi.reply(status, type, body, location, this.time),
    };
  }
}
