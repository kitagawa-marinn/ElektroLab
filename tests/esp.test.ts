// esp32: masukan Serial, Bluetooth, WiFi + web server, ledc, DAC, dan sentuh.
import { describe, expect, it } from 'vitest';
import { Machine } from '../src/arduino/machine';
import type { Part, PartProps, PartType } from '../src/sim/types';
import type { BoardId } from '../src/sim/boards';

const p = (id: string, type: PartType, pins: string[], props: PartProps = {}): Part => ({ id, type, pins, props });
const run = (code: string, ms = 50, board: BoardId = 'esp32', parts: Part[] = []) => {
  const m = new Machine(parts, code, board);
  m.step(ms);
  if (m.error) throw m.error;
  return m;
};
const step = (m: Machine, ms = 50) => { m.step(ms); if (m.error) throw m.error; return m; };
const lines = (m: Machine) => m.serial.trim().split(/\r?\n/);
const sketch = (top: string, setup: string, loop = '') => `${top}\nvoid setup(){ Serial.begin(115200); ${setup} }\nvoid loop(){ ${loop} }`;

describe('masukan Serial', () => {
  it('readStringUntil, parseInt, dan read di Uno', () => {
    const m = run(sketch('', 'pinMode(13, OUTPUT);', `
      if (Serial.available() > 0) {
        String s = Serial.readStringUntil('\\n'); s.trim();
        if (s == "on") digitalWrite(13, HIGH);
        if (s == "angka") { while (Serial.available() == 0) {} int n = Serial.parseInt(); Serial.println(n * 2); Serial.read(); }
      }`), 20, 'uno');
    expect(m.virtual().serialInput).toBe(true);
    m.send('serial', 'on'); step(m);
    expect(m.pins[13].value).toBe(1);
    m.send('serial', 'angka'); step(m);
    m.send('serial', '21'); step(m);
    expect(lines(m)).toEqual(['42']);
  });
});

describe('bluetooth', () => {
  const code = sketch('#include <BluetoothSerial.h>\nBluetoothSerial SerialBT;', 'SerialBT.begin("Robotku"); pinMode(2, OUTPUT);', `
    if (SerialBT.available()) { char c = SerialBT.read(); if (c == '1') { digitalWrite(2, HIGH); SerialBT.println("Lampu nyala"); } }`);
  it('perintah dari HP virtual dibaca dan dibalas', () => {
    const m = run(code);
    expect(m.virtual().bluetooth).toEqual({ name: 'Robotku', log: '' });
    m.send('bt', '1'); step(m);
    expect(m.pins[2].value).toBe(1);
    expect(m.virtual().bluetooth!.log).toBe('> 1\nLampu nyala\n');
  });
  it('hanya ada di ESP32 DevKit', () => {
    expect(() => run(code, 1, 'uno')).toThrow('tidak punya Bluetooth');
    expect(() => run(code, 1, 'esp32c3')).toThrow('BLE');
  });
});

describe('WiFi dan web server', () => {
  const server = (wifi: string, type: string) => `#include <${wifi}>
    #include <${type}.h>
    ${type} server(80);
    int nyala = 0;
    String halaman() { return "<h1>Lampu " + String(nyala) + "</h1><a href=\\"/ubah\\">Ubah</a>"; }
    void depan() { server.send(200, "text/html", halaman()); }
    void ubah() { nyala = !nyala; digitalWrite(2, nyala); server.sendHeader("Location", "/"); server.send(303); }
    void isi() { server.send(200, "text/plain", "v=" + server.arg("v") + " " + String(server.arg("v").toInt() + 1)); }
    void setup() {
      Serial.begin(115200); pinMode(2, OUTPUT);
      WiFi.begin("rumah", "rahasia123");
      while (WiFi.status() != WL_CONNECTED) { delay(500); Serial.print("."); }
      Serial.println(); Serial.println(WiFi.localIP());
      server.on("/", depan); server.on("/ubah", ubah); server.on("/isi", HTTP_GET, isi);
      server.begin();
    }
    void loop() { server.handleClient(); }`;
  const code = server('WiFi.h', 'WebServer');

  it('tersambung, menampilkan halaman, mengikuti pengalihan, dan membaca isian', () => {
    const m = run(code, 500);
    expect(m.virtual().web).toBeNull();
    step(m, 2000);
    expect(lines(m).at(-1)).toBe('192.168.1.50');
    expect(m.virtual().web!.response!.body).toContain('Lampu 0');
    m.browse('/ubah'); step(m);
    expect(m.pins[2].value).toBe(1);
    expect(m.virtual().web!.response).toMatchObject({ status: 200, path: '/' });
    expect(m.virtual().web!.response!.body).toContain('Lampu 1');
    m.browse('http://192.168.1.50/isi?v=41'); step(m);
    expect(m.virtual().web!.response!.body).toBe('v=41 42');
    m.browse('/tidak-ada'); step(m);
    expect(m.virtual().web!.response!.status).toBe(404);
  });
  it('access point langsung bisa dibuka', () => {
    const m = run(`#include <WiFi.h>\n#include <WebServer.h>\nWebServer server(80);
      void depan(){ server.send(200, "text/plain", "halo"); }
      void setup(){ WiFi.softAP("Alat", "12345678"); server.on("/", depan); server.begin(); }
      void loop(){ server.handleClient(); }`);
    expect(m.virtual().web).toMatchObject({ address: '192.168.4.1', response: { body: 'halo' } });
  });
  it('NodeMCU memakai library ESP8266', () => {
    const m = run(server('ESP8266WiFi.h', 'ESP8266WebServer'), 2500, 'nodemcu');
    expect(m.virtual().web!.response!.body).toContain('Lampu 0');
    expect(() => run(code, 1, 'nodemcu')).toThrow('ESP8266WiFi.h');
    expect(() => run(code, 1, 'uno')).toThrow('tidak punya WiFi');
  });
  it('lupa handleClient diberi petunjuk', () => {
    const m = run(code.replace('server.handleClient(); }', '}'), 6000);
    expect(m.hints().join()).toContain('handleClient');
  });
});

describe('ledc, DAC, dan sentuh', () => {
  it('ledc cara baru dan cara lama', () => {
    const baru = run(sketch('', 'ledcAttach(2, 5000, 8); ledcWrite(2, 51);'));
    expect(baru.pins[2].pwm).toBeCloseTo(0.2);
    const lama = run(sketch('', 'ledcSetup(0, 5000, 10); ledcAttachPin(4, 0); ledcWrite(0, 1023);'));
    expect(lama.pins[4]).toMatchObject({ value: 1, pwm: null });
    const bunyi = run(sketch('', 'ledcAttach(4, 2000, 8); ledcWriteTone(4, 440);'));
    expect(bunyi.pins[4].tone).toBe(440);
    expect(() => run(sketch('', 'ledcWrite(2, 10);'))).toThrow('ledcAttach');
    expect(() => run(sketch('', 'ledcAttach(9, 5000, 8);'), 1, 'uno')).toThrow('hanya ada di ESP32');
  });
  it('ledc 50 Hz menggerakkan servo', () => {
    const servo = [p('s', 'servo', ['b:e1', 'b:e2', 'b:e3']),
      p('a', 'wire', ['ard:D13', 'b:a1']), p('b', 'wire', ['ard:5V', 'b:a2']), p('c', 'wire', ['ard:GND1', 'b:a3'])];
    const m = run(sketch('', 'ledcAttach(13, 50, 16); ledcWrite(13, 4915);'), 50, 'esp32', servo);
    expect(m.angles.get('s')).toBeGreaterThan(87);
    expect(m.angles.get('s')).toBeLessThan(93);
  });
  it('dacWrite memberi tegangan tengah, lalu digitalWrite mematikannya', () => {
    const wire = [p('a', 'wire', ['ard:D25', 'b:a1']), p('b', 'wire', ['ard:D34', 'b:b1'])];
    const m = run(sketch('', 'dacWrite(25, 128); delay(1); Serial.println(analogRead(34)); digitalWrite(25, LOW); delay(1); Serial.println(analogRead(34));'), 50, 'esp32', wire);
    const [mid, low] = lines(m).map(Number);
    expect(mid).toBeGreaterThan(2000);
    expect(mid).toBeLessThan(2100);
    expect(low).toBeLessThan(20);
    expect(() => run(sketch('', 'dacWrite(4, 1);'))).toThrow('GPIO25');
  });
  it('touchRead turun saat disentuh', () => {
    const m = run(sketch('', 'pinMode(2, OUTPUT);', 'digitalWrite(2, touchRead(T0) < 30);'));
    expect(m.virtual().touch).toEqual([{ pin: 4, label: 'GPIO4', on: false }]);
    expect(m.pins[2].value).toBe(0);
    m.touch(4, true); step(m);
    expect(m.pins[2].value).toBe(1);
    expect(() => run(sketch('', 'touchRead(5);'))).toThrow('bukan kaki sentuh');
  });
  it('Serial.printf', () => {
    expect(lines(run(sketch('', 'Serial.printf("%d C %.1f %s\\n", 25, 3.25, "ok");')))[0]).toBe('25 C 3.3 ok');
  });
});
