import { describe, expect, it } from 'vitest';
import { Machine } from '../src/arduino/machine';
import { exportProject, importProject } from '../src/sim/io';
import { MODULE_PINS, type Part, type PartProps, type PartType } from '../src/sim/types';

const p = (id: string, type: PartType, pins: string[], props: PartProps = {}): Part => ({ id, type, pins, props });
const w = (id: string, a: string, b: string) => p(id, 'wire', [a, b]);

/** modul di baris j mulai kolom `col`; `to` = sambungan tiap kaki bernama (5V, GND1, atau pin) */
const module = (id: string, type: PartType, to: Record<string, string>, props: PartProps = {}, col = 1): Part[] => {
  const names = MODULE_PINS[type]!;
  return [
    p(id, type, names.map((_, k) => `b:j${col + k}`), props),
    ...Object.entries(to).map(([name, pin]) => w(`${id}-${name}`, `ard:${pin}`, `b:h${col + names.indexOf(name)}`)),
  ];
};
const start = (parts: Part[], code: string, ms = 100) => {
  const m = new Machine(parts, code);
  m.step(ms);
  if (m.error) throw m.error;
  return m;
};
const serial = (parts: Part[], head: string, setup: string, loop = 'delay(1000);', ms = 100) =>
  start(parts, `${head}\nvoid setup(){ Serial.begin(9600); ${setup} }\nvoid loop(){ ${loop} }`, ms).serial.trim();

describe('driver motor L298N dan motor gearbox', () => {
  const rig = (inputs: Record<string, string>, ground = true): Part[] => [
    ...module('drv', 'l298n', { ...inputs, ...(ground ? { GND: 'GND1' } : {}) }),
    p('bat', 'battery', ['b:i7', 'b:i8']),
    p('mot', 'gearmotor', ['b:g9', 'b:g10']),
  ];
  const volts = (inputs: Record<string, string>, setup: string, ground = true) => {
    const m = start(rig(inputs, ground), `void setup(){ pinMode(8, OUTPUT); pinMode(9, OUTPUT); ${setup} } void loop(){}`);
    return m.solution().parts.get('mot')!.v;
  };
  const pins = { IN1: 'D8', IN2: 'D9' };

  it('IN1 dan IN2 menentukan arah putaran', () => {
    expect(volts(pins, 'digitalWrite(8, HIGH); digitalWrite(9, LOW);')).toBeGreaterThan(6.5);
    expect(volts(pins, 'digitalWrite(8, LOW); digitalWrite(9, HIGH);')).toBeLessThan(-6.5);
    expect(Math.abs(volts(pins, 'digitalWrite(8, LOW); digitalWrite(9, LOW);'))).toBeLessThan(0.1);
  });
  it('PWM di ENA mengatur kecepatan', () => {
    const enable = { ...pins, ENA: 'D5' };
    const half = volts(enable, 'pinMode(5, OUTPUT); digitalWrite(8, HIGH); analogWrite(5, 127);');
    expect(half).toBeGreaterThan(3);
    expect(half).toBeLessThan(4.5);
    expect(Math.abs(volts(enable, 'pinMode(5, OUTPUT); digitalWrite(8, HIGH); digitalWrite(5, LOW);'))).toBeLessThan(0.1);
  });
  it('tanpa GND bersama perintahnya tidak terbaca dan diberi peringatan', () => {
    const m = start(rig(pins, false), 'void setup(){ pinMode(8, OUTPUT); digitalWrite(8, HIGH); } void loop(){}');
    expect(Math.abs(m.solution().parts.get('mot')!.v)).toBeLessThan(0.1);
    expect(m.solution().warnings.join(' ')).toContain('GND L298N');
  });
  it('baterai 9V tidak dianggap tegangan berlebih', () => {
    const m = start(rig(pins), 'void setup(){} void loop(){}');
    expect(m.solution().warnings).toEqual([]);
  });
});

const receiver = module('rx', 'irrecv', { OUT: 'D11', VCC: '5V', GND: 'GND1' });

describe('remote inframerah', () => {
  const modern = `#include <IRremote.hpp>
void setup(){ Serial.begin(9600); IrReceiver.begin(11, ENABLE_LED_FEEDBACK); }
void loop(){
  if (IrReceiver.decode()) {
    Serial.print(IrReceiver.decodedIRData.command);
    Serial.print(" ");
    Serial.println(IrReceiver.decodedIRData.decodedRawData, HEX);
    IrReceiver.resume();
  }
}`;
  it('API baru: kode perintah dan data mentah tombol', () => {
    const m = start(receiver, modern);
    m.remote('rx', 0x0c);
    m.step(100);
    m.remote('rx', 0x18);
    m.step(100);
    expect(m.error).toBeNull();
    expect(m.serial.trim().split('\n')).toEqual(['12 F30CFF00', '24 E718FF00']);
  });
  it('API lama: results.value dan switch', () => {
    const m = start(receiver, `#include <IRremote.h>
IRrecv irrecv(11);
decode_results results;
void setup(){ Serial.begin(9600); irrecv.enableIRIn(); }
void loop(){
  if (irrecv.decode(&results)) {
    Serial.println(results.value, HEX);
    switch (results.value) { case 0xFF30CF: Serial.println("satu"); break; }
    irrecv.resume();
  }
}`);
    m.remote('rx', 0x0c);
    m.step(100);
    expect(m.serial.trim()).toBe('FF30CF\nsatu');
  });
  it('tanpa resume() tombol berikutnya diabaikan', () => {
    const m = start(receiver, modern.replace('IrReceiver.resume();', ''));
    m.remote('rx', 0x0c);
    m.step(50);
    m.remote('rx', 0x18);
    m.step(50);
    expect(m.serial).not.toContain('24 ');
  });
  it('penerima yang kabelnya salah tidak menerima apa pun dan diberi petunjuk', () => {
    const m = start(module('rx', 'irrecv', { OUT: 'D7', VCC: '5V', GND: 'GND1' }), modern);
    m.remote('rx', 0x0c);
    m.step(100);
    expect(m.serial).toBe('');
    expect(m.hints().join(' ')).toContain('Penerima IR');
  });
  it('pemancar mengirim ke penerima', () => {
    const parts = [...receiver, ...module('tx', 'irtx', { SIG: 'D3', VCC: '5V', GND: 'GND2' }, {}, 8)];
    const out = serial(parts, '#include <IRremote.hpp>', 'IrReceiver.begin(11); IrSender.begin(3);',
      'IrSender.sendNEC(0x00, 0x45, 0); delay(100); if (IrReceiver.decode()) { Serial.println(IrReceiver.decodedIRData.command, HEX); IrReceiver.resume(); } delay(1000);', 400);
    expect(out).toBe('45');
  });
  it('pustaka wajib disertakan', () => {
    expect(() => new Machine([], 'void setup(){ IrReceiver.begin(2); } void loop(){}')).toThrow(/IRremote/);
  });
});

describe('sensor warna TCS3200', () => {
  const parts = (color: string) => module('c', 'color', { VCC: '5V', GND: 'GND1', S0: 'D4', S1: 'D5', S2: 'D6', S3: 'D7', OUT: 'D8' }, { color });
  const read = (color: string, s2: string, s3: string, s0 = 'HIGH') => Number(serial(parts(color), '',
    `for (int i = 4; i < 8; i++) pinMode(i, OUTPUT); digitalWrite(4, ${s0}); digitalWrite(5, LOW); digitalWrite(6, ${s2}); digitalWrite(7, ${s3}); Serial.println(pulseIn(8, LOW));`));
  it('benda merah: pulsa merah paling pendek', () => {
    const red = read('#ff0000', 'LOW', 'LOW'), green = read('#ff0000', 'HIGH', 'HIGH'), blue = read('#ff0000', 'LOW', 'HIGH');
    expect(red).toBe(25);
    expect(green).toBe(250);
    expect(blue).toBe(250);
  });
  it('benda biru: pulsa biru paling pendek', () => {
    expect(read('#0000ff', 'LOW', 'HIGH')).toBeLessThan(read('#0000ff', 'LOW', 'LOW'));
  });
  it('S0 dan S1 rendah mematikan sensor', () => {
    expect(read('#ff0000', 'LOW', 'LOW', 'LOW')).toBe(0);
  });
});

describe('gyroscope MPU6050', () => {
  const parts = (props: PartProps) => module('g', 'mpu6050', { VCC: '5V', GND: 'GND1', SCL: 'A5', SDA: 'A4' }, props);
  const head = '#include <Wire.h>\n#include <MPU6050_light.h>\nMPU6050 mpu(Wire);';
  it('sudut dan percepatan mengikuti kemiringan', () => {
    const out = serial(parts({ angleX: 30, angleY: 0, angleZ: -45 }), head,
      'Wire.begin(); byte status = mpu.begin(); Serial.println(status); mpu.calcOffsets(); mpu.update(); Serial.println(mpu.getAngleX()); Serial.println(mpu.getAngleZ()); Serial.println(mpu.getAccY());', 'delay(1000);', 1500);
    expect(out.split('\n')).toEqual(['0', '30.00', '-45.00', '0.50']);
  });
  it('gyro membaca perubahan sudut', () => {
    const m = start(parts({ angleX: 0 }), `${head}
void setup(){ Serial.begin(9600); mpu.begin(); }
void loop(){ mpu.update(); Serial.println(mpu.getGyroX()); delay(500); }`, 600);
    m.setParts(parts({ angleX: 45 }));
    m.step(500);
    expect(Math.max(...m.serial.trim().split('\n').map(Number))).toBeGreaterThan(50);
  });
  it('tanpa SDA dan SCL: begin() gagal dan diberi petunjuk', () => {
    const m = start(module('g', 'mpu6050', { VCC: '5V', GND: 'GND1' }), `${head}
void setup(){ Serial.begin(9600); Serial.println(mpu.begin()); } void loop(){}`);
    expect(m.serial.trim()).not.toBe('0');
    expect(m.hints().join(' ')).toContain('MPU6050');
  });
});

describe('LCD 20x4', () => {
  const parts = module('l', 'lcd2004', { GND: 'GND1', VCC: '5V', SDA: 'A4', SCL: 'A5' });
  it('empat baris masing-masing 20 karakter', () => {
    const m = start(parts, `#include <Wire.h>
#include <LiquidCrystal_I2C.h>
LiquidCrystal_I2C lcd(0x27, 20, 4);
void setup(){
  lcd.init(); lcd.backlight();
  for (int i = 0; i < 4; i++) { lcd.setCursor(i, i); lcd.print("Baris "); lcd.print(i + 1); }
}
void loop(){}`);
    expect(m.screens().get('l')!.lines).toEqual(['Baris 1'.padEnd(20), ' Baris 2'.padEnd(20), '  Baris 3'.padEnd(20), '   Baris 4'.padEnd(20)]);
  });
  it('teks lebih dari 20 huruf berlanjut ke baris ketiga, seperti aslinya', () => {
    const m = start(parts, `#include <LiquidCrystal_I2C.h>
LiquidCrystal_I2C lcd(0x27, 20, 4);
void setup(){ lcd.init(); lcd.print("abcdefghijklmnopqrstUVW"); } void loop(){}`);
    expect(m.screens().get('l')!.lines.map((s) => s.trim())).toEqual(['abcdefghijklmnopqrst', '', 'UVW', '']);
  });
  it('kursor tampil di baris yang benar', () => {
    const m = start(parts, `#include <LiquidCrystal_I2C.h>
LiquidCrystal_I2C lcd(0x27, 20, 4);
void setup(){ lcd.init(); lcd.setCursor(3, 3); lcd.cursor(); } void loop(){}`);
    expect(m.screens().get('l')!.cursor).toMatchObject({ col: 3, row: 3 });
  });
});

describe('sensor sentuh, garis, getar, hujan, dan joystick', () => {
  it.each([['touch', 'SIG'], ['line', 'DO'], ['vibration', 'DO']] as const)('%s: HIGH saat mendeteksi', (type, out) => {
    const read = (detected: boolean) => serial(module('s', type, { VCC: '5V', GND: 'GND1', [out]: 'D2' }, { detected }), '', 'Serial.println(digitalRead(2));');
    expect(read(false)).toBe('0');
    expect(read(true)).toBe('1');
  });
  it('sensor hujan: makin basah nilainya makin kecil', () => {
    const read = (rain: number) => Number(serial(module('s', 'rain', { VCC: '5V', GND: 'GND1', AO: 'A0' }, { rain }), '', 'Serial.println(analogRead(A0));'));
    expect(read(0)).toBeGreaterThan(1000);
    expect(read(1)).toBeLessThan(250);
  });
  it('joystick: dua sumbu analog dan tombol yang butuh INPUT_PULLUP', () => {
    const read = (props: PartProps) => serial(module('j', 'joystick', { GND: 'GND1', VCC: '5V', VRX: 'A0', VRY: 'A1', SW: 'D2' }, props), '',
      'pinMode(2, INPUT_PULLUP); Serial.println(analogRead(A0)); Serial.println(analogRead(A1)); Serial.println(digitalRead(2));').split('\n').map(Number);
    const [x, y, sw] = read({ x: 0.5, y: 1, detected: false });
    expect(x).toBeGreaterThan(500);
    expect(x).toBeLessThan(525);
    expect(y).toBeGreaterThan(1010);
    expect(sw).toBe(1);
    expect(read({ x: 0, y: 0, detected: true })).toEqual([0, 0, 0]);
  });
});

it('sifat komponen baru tersimpan saat diekspor lalu diimpor', () => {
  const parts = [
    p('a', 'mpu6050', ['b:a1', 'b:a2', 'b:a3', 'b:a4'], { angleX: -30, angleY: 10, angleZ: 170 }),
    p('b', 'joystick', ['b:a6', 'b:a7', 'b:a8', 'b:a9', 'b:a10'], { x: 0.2, y: 0.8, detected: true }),
    p('c', 'rain', ['b:a12', 'b:a13', 'b:a14'], { rain: 0.6 }),
    p('d', 'color', ['b:a16', 'b:a17', 'b:a18', 'b:a19', 'b:a20', 'b:a21', 'b:a22'], { color: '#00ff00' }),
    p('e', 'gearmotor', ['b:c1', 'b:c5']),
  ];
  const back = importProject(exportProject({ lessonId: 'bebas', board: 'uno', parts, code: '' })).parts;
  expect(back.map((q) => [q.type, q.props])).toEqual(parts.map((q) => [q.type, q.props]));
});
