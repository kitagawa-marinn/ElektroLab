// Pemeriksaan sebelum jalan: nama yang belum dideklarasikan dan tipe tiap ekspresi.
// Perintah pada struct/class juga ditulis ulang di sini menjadi simpul `method`.
import { SketchError } from './lexer.js';
import { OBJECT_TYPES, type ClassDef, type Decl, type Expr, type Func, type Program, type Stmt, type Type } from './parser.js';

export const CONSTANTS: Record<string, [number, Type]> = {
  HIGH: [1, 'int'], LOW: [0, 'int'], INPUT: [0, 'int'], OUTPUT: [1, 'int'], INPUT_PULLUP: [2, 'int'],
  true: [1, 'bool'], false: [0, 'bool'], LED_BUILTIN: [13, 'int'], PI: [Math.PI, 'float'],
  A0: [14, 'int'], A1: [15, 'int'], A2: [16, 'int'], A3: [17, 'int'], A4: [18, 'int'], A5: [19, 'int'], A6: [20, 'int'], A7: [21, 'int'],
  DEC: [10, 'int'], HEX: [16, 'int'], BIN: [2, 'int'], DHT11: [11, 'int'], DHT22: [22, 'int'],
  TWO_PI: [Math.PI * 2, 'float'], HALF_PI: [Math.PI / 2, 'float'], Wire: [0, 'int'],
  WHITE: [1, 'int'], BLACK: [0, 'int'], INVERSE: [2, 'int'], SSD1306_WHITE: [1, 'int'], SSD1306_BLACK: [0, 'int'], SSD1306_INVERSE: [2, 'int'],
  SSD1306_SWITCHCAPVCC: [2, 'int'], SSD1306_EXTERNALVCC: [1, 'int'],
  RISING: [3, 'int'], FALLING: [2, 'int'], CHANGE: [1, 'int'], NULL: [0, 'int'], nullptr: [0, 'int'],
  WL_CONNECTED: [3, 'int'], WL_DISCONNECTED: [6, 'int'], WIFI_STA: [1, 'int'], WIFI_AP: [2, 'int'], HTTP_GET: [1, 'int'], HTTP_POST: [3, 'int'],
  ENABLE_LED_FEEDBACK: [1, 'bool'], DISABLE_LED_FEEDBACK: [0, 'bool'], IRDATA_FLAGS_IS_REPEAT: [1, 'int'],
};

// nilai yang bisa dibaca dari IrReceiver.decodedIRData
export const IR_FIELDS: Record<string, Type> = {
  'IrReceiver.decodedIRData.command': 'uint', 'IrReceiver.decodedIRData.address': 'uint',
  'IrReceiver.decodedIRData.decodedRawData': 'ulong', 'IrReceiver.decodedIRData.flags': 'byte',
};

// nama -> [jumlah argumen min, maks, tipe hasil]
export const BUILTINS: Record<string, [number, number, Type]> = {
  pinMode: [2, 2, 'void'], digitalWrite: [2, 2, 'void'], digitalRead: [1, 1, 'int'], analogRead: [1, 1, 'int'],
  analogWrite: [2, 2, 'void'], delay: [1, 1, 'void'], delayMicroseconds: [1, 1, 'void'], millis: [0, 0, 'ulong'],
  micros: [0, 0, 'ulong'], tone: [2, 3, 'void'], noTone: [1, 1, 'void'], map: [5, 5, 'long'], constrain: [3, 3, 'int'],
  min: [2, 2, 'int'], max: [2, 2, 'int'], abs: [1, 1, 'int'], random: [1, 2, 'long'], randomSeed: [1, 1, 'void'],
  sqrt: [1, 1, 'float'], pow: [2, 2, 'float'], round: [1, 1, 'long'],
  isnan: [1, 1, 'bool'], pulseIn: [2, 3, 'long'], F: [1, 1, 'String'],
  'Serial.begin': [1, 1, 'void'], 'Serial.print': [1, 2, 'void'], 'Serial.println': [0, 2, 'void'], 'Serial.printf': [1, 12, 'void'],
  'Serial.available': [0, 0, 'int'], 'Serial.read': [0, 0, 'int'], 'Serial.peek': [0, 0, 'int'], 'Serial.write': [1, 1, 'void'],
  'Serial.readString': [0, 0, 'String'], 'Serial.readStringUntil': [1, 1, 'String'], 'Serial.parseInt': [0, 0, 'long'],
  'Serial.parseFloat': [0, 0, 'float'], 'Serial.flush': [0, 0, 'void'], 'Serial.setTimeout': [1, 1, 'void'],
  ledcAttach: [3, 3, 'bool'], ledcAttachChannel: [4, 4, 'bool'], ledcSetup: [3, 3, 'float'], ledcAttachPin: [2, 2, 'void'],
  ledcWrite: [2, 2, 'void'], ledcWriteTone: [2, 2, 'float'], ledcDetach: [1, 1, 'void'], ledcDetachPin: [1, 1, 'void'],
  dacWrite: [2, 2, 'void'], touchRead: [1, 1, 'int'],
  'WiFi.begin': [1, 2, 'void'], 'WiFi.mode': [1, 1, 'void'], 'WiFi.status': [0, 0, 'int'], 'WiFi.localIP': [0, 0, 'String'],
  'WiFi.softAP': [1, 2, 'bool'], 'WiFi.softAPIP': [0, 0, 'String'], 'WiFi.disconnect': [0, 1, 'void'],
  'WiFi.RSSI': [0, 0, 'int'], 'WiFi.SSID': [0, 0, 'String'], 'WiFi.setHostname': [1, 1, 'void'],
  'Wire.begin': [0, 3, 'void'], 'Wire.setClock': [1, 1, 'void'], 'Wire.beginTransmission': [1, 1, 'void'],
  'Wire.write': [1, 2, 'int'], 'Wire.endTransmission': [0, 1, 'byte'], 'Wire.requestFrom': [2, 3, 'byte'],
  'Wire.available': [0, 0, 'int'], 'Wire.read': [0, 0, 'int'],
  sin: [1, 1, 'float'], cos: [1, 1, 'float'], tan: [1, 1, 'float'], atan2: [2, 2, 'float'], floor: [1, 1, 'long'], ceil: [1, 1, 'long'],
  radians: [1, 1, 'float'], degrees: [1, 1, 'float'], sizeof: [1, 1, 'int'], strlen: [1, 1, 'int'],
  sprintf: [2, 12, 'int'], snprintf: [3, 13, 'int'], dtostrf: [4, 4, 'String'],
  'IrReceiver.begin': [1, 3, 'void'], 'IrReceiver.enableIRIn': [0, 0, 'void'], 'IrReceiver.decode': [0, 0, 'bool'],
  'IrReceiver.resume': [0, 0, 'void'], 'IrReceiver.printIRResultShort': [1, 1, 'void'],
  'IrSender.begin': [0, 3, 'void'], 'IrSender.sendNEC': [2, 3, 'void'],
  attachInterrupt: [3, 3, 'void'], detachInterrupt: [1, 1, 'void'], digitalPinToInterrupt: [1, 1, 'int'],
  interrupts: [0, 0, 'void'], noInterrupts: [0, 0, 'void'], sei: [0, 0, 'void'], cli: [0, 0, 'void'],
};

// perintah String: [jumlah argumen min, maks, tipe hasil]
export const STRING_METHODS: Record<string, [number, number, Type]> = {
  length: [0, 0, 'int'], charAt: [1, 1, 'char'], substring: [1, 2, 'String'], indexOf: [1, 2, 'int'], lastIndexOf: [1, 1, 'int'],
  equals: [1, 1, 'bool'], equalsIgnoreCase: [1, 1, 'bool'], startsWith: [1, 1, 'bool'], endsWith: [1, 1, 'bool'],
  toInt: [0, 0, 'long'], toFloat: [0, 0, 'float'], c_str: [0, 0, 'String'], toString: [0, 0, 'String'] as [number, number, Type],
  // yang berikut mengubah String-nya sendiri
  concat: [1, 1, 'void'], toUpperCase: [0, 0, 'void'], toLowerCase: [0, 0, 'void'], trim: [0, 0, 'void'], replace: [2, 2, 'void'],
};

export const METHODS: Record<string, Record<string, [number, number, Type]>> = {
  Servo: { attach: [1, 3, 'void'], write: [1, 1, 'void'], read: [0, 0, 'int'], detach: [0, 0, 'void'], attached: [0, 0, 'bool'] },
  LCD: {
    init: [0, 0, 'void'], begin: [0, 2, 'void'], backlight: [0, 0, 'void'], noBacklight: [0, 0, 'void'], clear: [0, 0, 'void'],
    home: [0, 0, 'void'], setCursor: [2, 2, 'void'], print: [1, 2, 'void'], write: [1, 1, 'void'], createChar: [2, 2, 'void'],
    scrollDisplayLeft: [0, 0, 'void'], scrollDisplayRight: [0, 0, 'void'], autoscroll: [0, 0, 'void'], noAutoscroll: [0, 0, 'void'],
    leftToRight: [0, 0, 'void'], rightToLeft: [0, 0, 'void'], display: [0, 0, 'void'], noDisplay: [0, 0, 'void'],
    cursor: [0, 0, 'void'], noCursor: [0, 0, 'void'], blink: [0, 0, 'void'], noBlink: [0, 0, 'void'],
  },
  OLED: {
    begin: [0, 4, 'bool'], display: [0, 0, 'void'], clearDisplay: [0, 0, 'void'], setTextSize: [1, 2, 'void'], setTextColor: [1, 2, 'void'],
    setCursor: [2, 2, 'void'], print: [1, 2, 'void'], println: [0, 2, 'void'], write: [1, 1, 'void'], setTextWrap: [1, 1, 'void'],
    cp437: [0, 1, 'void'], setRotation: [1, 1, 'void'], drawPixel: [3, 3, 'void'], drawLine: [5, 5, 'void'],
    drawFastHLine: [4, 4, 'void'], drawFastVLine: [4, 4, 'void'], drawRect: [5, 5, 'void'], fillRect: [5, 5, 'void'], fillScreen: [1, 1, 'void'],
    drawCircle: [4, 4, 'void'], fillCircle: [4, 4, 'void'], drawRoundRect: [6, 6, 'void'], fillRoundRect: [6, 6, 'void'],
    drawTriangle: [7, 7, 'void'], fillTriangle: [7, 7, 'void'], drawBitmap: [6, 7, 'void'], drawChar: [6, 7, 'void'],
    startscrollright: [2, 2, 'void'], startscrollleft: [2, 2, 'void'], startscrolldiagright: [2, 2, 'void'], startscrolldiagleft: [2, 2, 'void'],
    stopscroll: [0, 0, 'void'], invertDisplay: [1, 1, 'void'], dim: [1, 1, 'void'], ssd1306_command: [1, 1, 'void'],
    getPixel: [2, 2, 'bool'], width: [0, 0, 'int'], height: [0, 0, 'int'], getCursorX: [0, 0, 'int'], getCursorY: [0, 0, 'int'],
    getTextBounds: [7, 7, 'void'],
  },
  DHT: { begin: [0, 1, 'void'], readTemperature: [0, 1, 'float'], readHumidity: [0, 0, 'float'] },
  IRrecv: { enableIRIn: [0, 0, 'void'], decode: [0, 1, 'bool'], resume: [0, 0, 'void'], blink13: [0, 1, 'void'] },
  IRsend: { begin: [0, 2, 'void'], sendNEC: [2, 3, 'void'] },
  BT: {
    begin: [0, 2, 'bool'], end: [0, 0, 'void'], hasClient: [0, 0, 'bool'], print: [1, 2, 'void'], println: [0, 2, 'void'], write: [1, 1, 'void'],
    available: [0, 0, 'int'], read: [0, 0, 'int'], peek: [0, 0, 'int'], readString: [0, 0, 'String'], readStringUntil: [1, 1, 'String'],
    parseInt: [0, 0, 'long'], parseFloat: [0, 0, 'float'], flush: [0, 0, 'void'], setTimeout: [1, 1, 'void'],
  },
  Web: {
    begin: [0, 1, 'void'], on: [2, 3, 'void'], onNotFound: [1, 1, 'void'], handleClient: [0, 0, 'void'], send: [1, 3, 'void'],
    arg: [1, 1, 'String'], hasArg: [1, 1, 'bool'], uri: [0, 0, 'String'], sendHeader: [2, 3, 'void'], stop: [0, 0, 'void'], close: [0, 0, 'void'],
  },
  IRResults: {},
  MPU: {
    begin: [0, 2, 'byte'], calcOffsets: [0, 2, 'void'], calcGyroOffsets: [0, 1, 'void'], calcAccOffsets: [0, 0, 'void'], update: [0, 0, 'void'],
    getAngleX: [0, 0, 'float'], getAngleY: [0, 0, 'float'], getAngleZ: [0, 0, 'float'], getTemp: [0, 0, 'float'],
    getAccX: [0, 0, 'float'], getAccY: [0, 0, 'float'], getAccZ: [0, 0, 'float'],
    getGyroX: [0, 0, 'float'], getGyroY: [0, 0, 'float'], getGyroZ: [0, 0, 'float'],
  },
};
// tipe objek -> [library yang dibutuhkan, jumlah nilai konstruktor min, maks]
export const LIBRARY: Record<string, [string[], number, number]> = {
  Servo: [['Servo.h', 'ESP32Servo.h'], 0, 0], LCD: [['LiquidCrystal_I2C.h'], 3, 3], DHT: [['DHT.h'], 2, 2], OLED: [['Adafruit_SSD1306.h'], 2, 4],
  IRrecv: [['IRremote.h', 'IRremote.hpp'], 1, 1], IRsend: [['IRremote.h', 'IRremote.hpp'], 0, 1],
  IRResults: [['IRremote.h', 'IRremote.hpp'], 0, 0], MPU: [['MPU6050_light.h'], 1, 1],
  BT: [['BluetoothSerial.h'], 0, 0], Web: [['WebServer.h', 'ESP8266WebServer.h'], 0, 1],
};


const RANK: Partial<Record<Type, number>> = { bool: 1, char: 2, byte: 3, short: 3.5, ushort: 3.6, int: 4, uint: 5, long: 6, ulong: 7, float: 8, String: 9 };
const isPointer = (t: Type) => t.startsWith('*');
const isStruct = (t: Type) => t.startsWith('@');
const wider = (a: Type, b: Type): Type => {
  if (isPointer(a) || isStruct(a)) return a;
  if (isPointer(b) || isStruct(b)) return b;
  const t = (RANK[a] ?? 0) >= (RANK[b] ?? 0) ? a : b;
  return (RANK[t] ?? 0) < RANK.int! ? 'int' : t;
};
const COMPARE = ['==', '!=', '<', '>', '<=', '>=', '&&', '||'];

interface Info { type: Type; array: boolean; isConst: boolean; grid: boolean }
type Call = Extract<Expr, { k: 'call' }>;

/** `board`: nama tambahan milik papan (contoh D1 di NodeMCU) */
export function check(program: Program, board: Record<string, number>) {
  const scopes: Map<string, Info>[] = [new Map()];
  const lookup = (name: string) => {
    for (let i = scopes.length - 1; i >= 0; i--) {
      const s = scopes[i].get(name);
      if (s) return s;
    }
    return undefined;
  };
  const fail = (msg: string, line: number): never => { throw new SketchError(msg, line); };
  const needIr = (line: number) => {
    if (!LIBRARY.IRrecv[0].some((h) => program.includes.has(h))) fail('Tambahkan #include <IRremote.hpp> di baris paling atas', line);
  };
  /** class yang sedang diperiksa isinya */
  let current: ClassDef | null = null;

  const info = (s: Decl, v: Decl['vars'][number]): Info =>
    ({ type: v.type ?? s.type, array: v.size !== undefined, isConst: s.isConst, grid: v.size2 !== undefined });
  const fields = new Map([...program.classes].map(([name, def]) =>
    [name, new Map(def.fields.flatMap((s) => s.vars.map((v) => [v.name, info(s, v)] as const)))]));

  /** apakah hasil ekspresi ini array; panggil setelah expr(e) */
  function shape(e: Expr): Info {
    if (e.k === 'id') {
      const s = lookup(e.name);
      if (s) return s;
    }
    if (e.k === 'member' && e.target.type && isStruct(e.target.type)) return fields.get(e.target.type.slice(1))!.get(e.field)!;
    const plain = { type: e.type!, array: false, isConst: false, grid: false };
    if (e.k === 'index' && !e.j && (e.target ? shape(e.target) : lookup(e.name))?.grid) return { ...plain, array: true };
    return plain;
  }

  function visible(def: ClassDef, name: string, line: number) {
    if (def.hidden.has(name) && current !== def) fail(`"${name}" bersifat private: hanya bisa dipakai di dalam ${def.name}`, line);
  }

  /** nama struct/class di balik tipe, atau gagal */
  function classOf(t: Type, line: number): ClassDef {
    if (isStruct(t)) return program.classes.get(t.slice(1))!;
    return fail(isPointer(t) && isStruct(t.slice(1) as Type) ? 'Ini pointer: pakai "->", bukan titik' : 'Titik hanya bisa dipakai pada struct atau class', line);
  }

  function argsFor(f: Func, args: Expr[], name: string, line: number) {
    if (f.params.length !== args.length) fail(`${name} butuh ${f.params.length} argumen`, line);
    f.params.forEach((p, k) => {
      const a = args[k];
      if (OBJECT_TYPES.includes(p.type)) {
        if (a.k !== 'id' || lookup(a.name)?.type !== p.type) fail(`Argumen ke-${k + 1} ${name} harus objek yang sesuai`, line);
        a.type = p.type;
        return;
      }
      const t = expr(a);
      if (isStruct(p.type) && !p.array && a.k !== 'list' && t !== p.type) fail(`Argumen ke-${k + 1} ${name} harus bertipe ${p.type.slice(1)}`, line);
      if (isPointer(p.type) && !isPointer(t) && !shape(a).array && !(a.k === 'num' && a.v === 0) && !(a.k === 'id' && (a.name === 'NULL' || a.name === 'nullptr')))
        fail(`${name} meminta pointer: kirim alamatnya dengan "&"`, line);
    });
  }

  function method(e: Call, obj: Expr, def: ClassDef, name: string): Type {
    const m = def.methods.get(name);
    if (!m) fail(`${def.name} tidak punya perintah ${name}()`, e.line);
    visible(def, name, e.line);
    argsFor(m!, e.args, `${name}()`, e.line);
    Object.assign(e, { k: 'method', obj, cls: def.name, method: name });
    return m!.ret;
  }

  function call(e: Call): Type {
    if (e.name === 'attachInterrupt' && e.args.length === 3) {
      const [num, isr, mode] = e.args;
      expr(num);
      expr(mode);
      const f = isr.k === 'id' ? program.funcs.get(isr.name) : undefined;
      if (!f || f.params.length) fail('Isi kedua attachInterrupt() harus nama fungsi void tanpa isi kurung', e.line);
      isr.type = 'void';
      return 'void';
    }
    const [base, name] = e.name.split('.');
    if (e.target) {
      const t = expr(e.target);
      if (t !== 'String') return method(e, e.target, classOf(t, e.line), name);
    }
    const object = !e.target && name ? lookup(base) : undefined;
    if (object && isStruct(object.type) && !object.array) {
      const obj: Expr = { k: 'id', name: base, line: e.line, type: object.type };
      return method(e, obj, classOf(object.type, e.line), name);
    }
    if (object && isPointer(object.type)) fail('Ini pointer: pakai "->", bukan titik', e.line);
    if (e.target || (object?.type === 'String' && !object.array)) {
      e.args.forEach(expr);
      const m = STRING_METHODS[name];
      if (!m) fail(`String tidak punya perintah ${name}() di simulator`, e.line);
      if (e.args.length < m[0] || e.args.length > m[1]) fail(`Jumlah argumen ${name}() tidak sesuai`, e.line);
      return m[2];
    }
    if (object && OBJECT_TYPES.includes(object.type)) {
      const handler = object.type === 'Web' && (name === 'on' || name === 'onNotFound') ? e.args[e.args.length - 1] : undefined;
      e.args.forEach((a) => { if (a !== handler) expr(a); });
      if (handler) {
        const f = handler.k === 'id' ? program.funcs.get(handler.name) : undefined;
        if (!f || f.params.length) fail(`Isi terakhir ${e.name}() harus nama fungsi void tanpa isi kurung`, e.line);
        handler.type = 'void';
      }
      const m = METHODS[object.type][name];
      if (!m) fail(`"${base}" tidak punya perintah ${name}()`, e.line);
      if (e.args.length < m[0] || e.args.length > m[1]) fail(`Jumlah argumen ${e.name}() tidak sesuai`, e.line);
      return m[2];
    }
    if (current?.methods.has(e.name)) {
      const self: Expr = { k: 'id', name: 'this', line: e.line, type: `*@${current.name}` };
      return method(e, { k: 'un', op: '*', e: self, line: e.line, type: `@${current.name}` }, current, e.name);
    }
    const made = program.classes.get(e.name);
    if (made) {
      if (made.ctor) argsFor(made.ctor, e.args, `${e.name}()`, e.line);
      else if (e.args.length) fail(`${e.name} tidak punya konstruktor`, e.line);
      return `@${e.name}`;
    }
    const user = program.funcs.get(e.name);
    if (user) {
      argsFor(user, e.args, `Fungsi ${e.name}`, e.line);
      return user.ret;
    }
    e.args.forEach(expr);
    if (base === 'IrReceiver' || base === 'IrSender') needIr(e.line);
    if (base === 'WiFi' && !program.includes.has('WiFi.h') && !program.includes.has('ESP8266WiFi.h'))
      fail('Tambahkan #include <WiFi.h> (ESP32) atau <ESP8266WiFi.h> (NodeMCU) di baris paling atas', e.line);
    const b = BUILTINS[e.name];
    if (!b) fail(`Fungsi "${e.name}" tidak dikenal atau belum didukung simulator`, e.line);
    if (e.args.length < b[0] || e.args.length > b[1]) fail(`Jumlah argumen ${e.name}() tidak sesuai`, e.line);
    if (e.name === 'F') return e.args[0].type!;
    if (['min', 'max', 'abs', 'constrain'].includes(e.name)) return e.args.map((a) => a.type!).reduce(wider);
    return b[2];
  }

  /** variabel paling dasar dari a.b[2].c */
  const root = (e: Expr): Info | undefined =>
    e.k === 'id' ? lookup(e.name) : e.k === 'member' ? root(e.target) : e.k === 'index' ? (e.target ? root(e.target) : lookup(e.name)) : undefined;

  /** apakah penulisannya lewat pointer: *p, p->x, (*p).x[0] */
  const viaPointer = (e: Expr): boolean =>
    e.k === 'un' ? e.op === '*' : e.k === 'member' ? viaPointer(e.target) : e.k === 'index' && !!e.target && viaPointer(e.target);

  function expr(e: Expr): Type {
    const t = ((): Type => {
      switch (e.k) {
        case 'num': return e.type!;
        case 'str': return 'String';
        case 'id': {
          if (Object.hasOwn(IR_FIELDS, e.name)) { needIr(e.line); return IR_FIELDS[e.name]; }
          const s = lookup(e.name);
          if (s && OBJECT_TYPES.includes(s.type)) fail(`"${e.name}" adalah objek, panggil perintahnya seperti ${e.name}.begin()`, e.line);
          if (s) return s.type;
          if (e.name in CONSTANTS) return CONSTANTS[e.name][1];
          if (Object.hasOwn(board, e.name)) return 'int';
          if (e.name === 'Serial') return 'bool';
          return fail(`"${e.name}" belum dideklarasikan (periksa ejaan dan huruf besar/kecil)`, e.line);
        }
        case 'member': {
          if (e.target.k === 'id' && lookup(e.target.name)?.type === 'IRResults') {
            if (e.field !== 'value') fail(`Hanya ${e.target.name}.value yang didukung simulator`, e.line);
            e.target.type = 'IRResults';
            return 'ulong';
          }
          const def = classOf(expr(e.target), e.line);
          const field = fields.get(def.name)!.get(e.field);
          if (!field) fail(`${def.name} tidak punya anggota "${e.field}"`, e.line);
          visible(def, e.field, e.line);
          return field!.type;
        }
        case 'index': {
          let base: Info | undefined;
          if (e.target) { expr(e.target); base = shape(e.target); }
          else {
            base = lookup(e.name);
            if (!base) fail(`Array "${e.name}" belum dideklarasikan`, e.line);
          }
          expr(e.i);
          if (e.j) expr(e.j);
          if (base!.array) {
            if (e.j && !base!.grid && !isPointer(base!.type)) fail(`"${e.name}" bukan array dua dimensi`, e.line);
            return e.j && isPointer(base!.type) ? base!.type.slice(1) as Type : base!.type;
          }
          if (isPointer(base!.type)) return base!.type.slice(1) as Type;
          if (base!.type === 'String') return 'char';
          return fail(`"${e.name || 'ini'}" bukan array`, e.line);
        }
        case 'ref': {
          if (e.e.k === 'id') {
            const s = lookup(e.e.name);
            if (s && OBJECT_TYPES.includes(s.type)) return (e.e.type = s.type);
          }
          return `*${expr(e.e)}`;
        }
        case 'un': {
          const x = expr(e.e);
          if (e.op === '*') {
            if (shape(e.e).array) return x;
            if (isPointer(x)) return x.slice(1) as Type;
            return fail('Tanda "*" hanya untuk pointer', e.line);
          }
          return e.op === '!' ? 'bool' : wider(x, 'int');
        }
        case 'incdec': case 'assign': {
          const target = e.k === 'incdec' ? e.e : e.l;
          const deref = target.k === 'un' && target.op === '*';
          if (target.k !== 'id' && target.k !== 'index' && target.k !== 'member' && !deref) fail('Hanya variabel yang bisa diubah nilainya', e.line);
          const type = expr(target);
          const s = root(target);
          if (!viaPointer(target) && (!s || (s.isConst && !(isPointer(s.type) && target.k !== 'id'))))
            fail(`"${'name' in target && target.name ? target.name : 'ini'}" adalah konstanta, nilainya tidak bisa diubah`, e.line);
          if (e.k === 'assign') {
            const r = expr(e.r);
            if (isStruct(type) && (e.op !== '=' || (r !== type && e.r.k !== 'list'))) fail(`Hanya ${type.slice(1)} yang bisa diisikan ke sini`, e.line);
          }
          return type;
        }
        case 'bin': {
          let l = expr(e.l), r = expr(e.r);
          if (isStruct(l) || isStruct(r)) fail(`Operator "${e.op}" tidak bisa dipakai langsung pada struct/class`, e.line);
          if (COMPARE.includes(e.op)) return 'bool';
          // nama array di dalam hitungan berarti alamat elemen pertamanya
          if (shape(e.l).array) l = `*${l}`;
          if (shape(e.r).array) r = `*${r}`;
          if (e.op === '-' && isPointer(l) && isPointer(r)) return 'long';
          return wider(l, r);
        }
        case 'cond': { expr(e.c); return wider(expr(e.a), expr(e.b)); }
        case 'cast': expr(e.e); if (e.extra) expr(e.extra); return e.to;
        case 'list': e.items.forEach(expr); return 'int';
        case 'call': return call(e);
        case 'method': return e.type!;
      }
    })();
    e.type = t;
    return t;
  }

  /** nilai awal satu struct: daftar { ... }, nilai konstruktor, atau objek lain */
  function structValue(type: Type, args: Expr[] | undefined, init: Expr | undefined, name: string, line: number) {
    const def = program.classes.get(type.slice(1))!;
    if (args) {
      if (!def.ctor) fail(`${def.name} tidak punya konstruktor, jadi "${name}" tidak bisa diberi nilai di kurung`, line);
      argsFor(def.ctor!, args, `${def.name}()`, line);
    } else if (init?.k === 'list') {
      if (def.ctor) argsFor(def.ctor, init.items, `${def.name}()`, line);
      else {
        const list = [...fields.get(def.name)!.values()];
        if (init.items.length > list.length) fail(`Nilai untuk "${name}" lebih banyak daripada isi ${def.name}`, line);
        init.items.forEach((item, k) => {
          if (item.k === 'list' && isStruct(list[k].type) && !list[k].array) structValue(list[k].type, undefined, item, name, line);
          else expr(item);
        });
      }
    } else if (init) {
      if (expr(init) !== type) fail(`"${name}" harus diisi ${def.name}`, line);
    } else if (def.ctor?.params.length) fail(`"${name}" butuh ${def.ctor.params.length} nilai di dalam kurung`, line);
  }

  /** `field`: anggota class, yang boleh baru diisi di daftar konstruktor */
  function declaration(s: Decl, field = false) {
    for (const v of s.vars) {
      const type = v.type ?? s.type;
      if (type === 'void') fail(`"${v.name}" tidak bisa bertipe void`, v.line);
      if (v.size) expr(v.size);
      if (v.size2) expr(v.size2);
      if (OBJECT_TYPES.includes(type)) {
        const [headers, min, max] = LIBRARY[type];
        if (!headers.some((h) => program.includes.has(h))) fail(`Tambahkan #include <${headers[0]}> di baris paling atas`, v.line);
        if (v.size !== undefined || v.init) fail(`"${v.name}" tidak bisa berupa array atau diberi nilai "="`, v.line);
        const argc = v.args?.length ?? 0;
        if (argc < min || argc > max) fail(`"${v.name}" butuh ${min} nilai di dalam kurung`, v.line);
        v.args?.forEach(expr);
      } else if (isStruct(type)) {
        const needs = !!program.classes.get(type.slice(1))!.ctor?.params.length;
        if (v.size === undefined) {
          if (!(field && needs && !v.args && !v.init)) structValue(type, v.args, v.init, v.name, v.line);
        } else {
          if (v.size2 !== undefined) fail('Array struct dua dimensi belum didukung', v.line);
          if (v.init && v.init.k !== 'list') fail(`"${v.name}" harus diisi daftar { ... }`, v.line);
          const items = v.init?.k === 'list' ? v.init.items : [];
          for (const item of items) structValue(type, undefined, item, v.name, v.line);
          // sisa array yang tidak diberi nilai dibuat tanpa argumen
          if (v.size && !(v.size.k === 'num' && v.size.v <= items.length)) structValue(type, undefined, undefined, v.name, v.line);
        }
      } else if (v.init) {
        const value = expr(v.init);
        if (isStruct(value)) fail(`Objek ${value.slice(1)} tidak bisa diisikan ke "${v.name}"`, v.line);
        if (isPointer(type) && !isPointer(value) && !shape(v.init).array && !['NULL', 'nullptr', '0'].includes(v.init.k === 'id' ? v.init.name : v.init.k === 'num' ? String(v.init.v) : ''))
          fail(`"${v.name}" adalah pointer: isi dengan alamat, misalnya &nilai`, v.line);
      }
      const scope = scopes[scopes.length - 1];
      if (scope.has(v.name)) fail(`"${v.name}" dideklarasikan dua kali`, v.line);
      scope.set(v.name, info(s, v));
    }
  }

  function stmt(s: Stmt) {
    switch (s.k) {
      case 'decl': declaration(s); break;
      case 'expr': expr(s.e); break;
      case 'block': scoped(() => s.body.forEach(stmt)); break;
      case 'if': expr(s.c); scoped(() => stmt(s.a)); if (s.b) scoped(() => stmt(s.b!)); break;
      case 'for': scoped(() => { if (s.init) stmt(s.init); if (s.c) expr(s.c); if (s.step) expr(s.step); scoped(() => stmt(s.body)); }); break;
      case 'while': case 'do': expr(s.c); scoped(() => stmt(s.body)); break;
      case 'switch': expr(s.e); scoped(() => s.cases.forEach((c) => { if (c.test) expr(c.test); c.body.forEach(stmt); })); break;
      case 'return': if (s.e) expr(s.e); break;
    }
  }
  function scoped(fn: () => void) {
    scopes.push(new Map());
    fn();
    scopes.pop();
  }
  const withParams = (f: Func, body: () => void) => scoped(() => {
    for (const p of f.params) scopes[scopes.length - 1].set(p.name, { type: p.type, array: p.array, isConst: false, grid: p.array });
    body();
  });

  program.globals.forEach(stmt);
  for (const def of program.classes.values()) {
    current = def;
    scoped(() => {
      def.fields.forEach((s) => declaration(s, true));
      for (const v of def.fields.flatMap((s) => s.vars.map((v) => ({ ...v, type: v.type ?? s.type })))) {
        const made = isStruct(v.type) && v.size === undefined && !v.args && !v.init ? program.classes.get(v.type.slice(1))! : null;
        if (made?.ctor?.params.length && !def.ctor?.inits.some((i) => i.field === v.name))
          fail(`"${v.name}" harus diisi di konstruktor ${def.name}, contoh: ${def.name}() : ${v.name}(...) {}`, v.line);
      }
      scoped(() => {
        scopes[scopes.length - 1].set('this', { type: `*@${def.name}`, array: false, isConst: true, grid: false });
        for (const m of def.methods.values()) withParams(m, () => m.body.forEach(stmt));
        const ctor = def.ctor;
        if (ctor) withParams(ctor, () => {
          for (const init of ctor.inits) {
            const field = fields.get(def.name)!.get(init.field);
            if (!field) fail(`${def.name} tidak punya anggota "${init.field}"`, init.line);
            if (isStruct(field!.type)) structValue(field!.type, init.args, undefined, init.field, init.line);
            else if (init.args.length !== 1 || field!.array) fail(`"${init.field}" butuh tepat satu nilai`, init.line);
            else expr(init.args[0]);
          }
          ctor.body.forEach(stmt);
        });
      });
    });
    current = null;
  }
  for (const f of program.funcs.values()) withParams(f, () => f.body.forEach(stmt));
  for (const name of ['setup', 'loop'])
    if (!program.funcs.has(name)) fail(`Fungsi void ${name}() wajib ada`, 1);
}
