// bahasa: struct, class, enum, pointer, referensi, dan interrupt.
import { describe, expect, it } from 'vitest';
import { Machine } from '../src/arduino/machine';
import { compile } from '../src/arduino/interpreter';
import type { Part, PartProps, PartType } from '../src/sim/types';
import type { BoardId } from '../src/sim/boards';

const p = (id: string, type: PartType, pins: string[], props: PartProps = {}): Part => ({ id, type, pins, props });
const run = (code: string, ms = 100, board: BoardId = 'uno', parts: Part[] = []) => {
  const m = new Machine(parts, code, board);
  m.step(ms);
  if (m.error) throw m.error;
  return m;
};
/** jalankan isi setup() lalu kembalikan isi Serial Monitor */
const out = (top: string, body: string, board: BoardId = 'uno') =>
  run(`${top}\nvoid setup(){ Serial.begin(9600); ${body} }\nvoid loop(){}`, 100, board).serial.trim().split(/\r?\n/);
const fails = (top: string, body = '') => () => compile(`${top}\nvoid setup(){ ${body} }\nvoid loop(){}`);

describe('struct dan enum', () => {
  const data = 'struct Data { int suhu; float tegangan; char nama[8]; };';
  it('diisi dengan daftar, diubah, dan disalin', () => {
    expect(out(data, `
      Data a = {25, 3.3, "ruang"};
      Data b = a;
      b.suhu += 5; b.nama[0] = 'R';
      Serial.println(a.suhu); Serial.println(b.suhu); Serial.println(a.nama); Serial.println(b.nama); Serial.println(b.tegangan);`))
      .toEqual(['25', '30', 'ruang', 'Ruang', '3.30']);
  });
  it('array struct, parameter biasa, &, dan pointer', () => {
    const top = `typedef struct { int pin; int nilai; } Sensor;
      Sensor daftar[3] = {{2, 10}, {3, 20}};
      void salin(Sensor s) { s.nilai = 1; }
      void acuan(Sensor &s) { s.nilai++; }
      void tunjuk(Sensor *s) { s->nilai += 100; }`;
    expect(out(top, `
      salin(daftar[0]); Serial.println(daftar[0].nilai);
      acuan(daftar[0]); Serial.println(daftar[0].nilai);
      tunjuk(&daftar[1]); Serial.println(daftar[1].nilai);
      Serial.println(daftar[2].pin);
      Sensor *s = &daftar[1]; s->pin = 9; (*s).nilai = 7;
      Serial.println(daftar[1].pin + daftar[1].nilai);
      Serial.println(sizeof(daftar) / sizeof(daftar[0]));`)).toEqual(['10', '11', '120', '0', '16', '3']);
  });
  it('enum dipakai di switch', () => {
    expect(out('enum Mode { MATI, NYALA = 5, KEDIP };\nMode mode = KEDIP;', `
      switch (mode) { case MATI: Serial.println("m"); break; case KEDIP: Serial.println(mode); break; }
      enum Mode lain = NYALA; Serial.println(lain);`)).toEqual(['6', '5']);
  });
});

describe('class', () => {
  it('fitur yang belum ada diberi pesan yang jelas', () => {
    expect(fails('void f(int a = 0) {}')).toThrow('bawaan parameter');
    expect(fails('int *p;', 'p = new int;')).toThrow('"new"');
    expect(fails('class A {}; class B : public A {};')).toThrow('Pewarisan');
  });

  const lampu = `class Lampu {
      int pin;
      int hitung = 0;
    public:
      bool nyala;
      Lampu(int p) : pin(p), nyala(false) { }
      void mulai() { pinMode(pin, OUTPUT); }
      void ubah() { nyala = !nyala; this->tulis(); catat(); }
      void tulis() { digitalWrite(pin, nyala); }
      int berapa() { return hitung; }
    private:
      void catat() { hitung++; }
  };
  Lampu satu(8);
  Lampu banyak[2] = { Lampu(9), Lampu(10) };`;
  it('objek global, array objek, this, dan anggota private', () => {
    const m = run(`${lampu}
      void kedip(Lampu &l) { l.ubah(); }
      void setup(){
        Serial.begin(9600); satu.mulai();
        for (int i = 0; i < 2; i++) { banyak[i].mulai(); banyak[i].ubah(); }
        kedip(satu); kedip(satu); kedip(satu);
        Lampu *q = &banyak[1];
        q->ubah();
        Serial.println(satu.berapa()); Serial.println(banyak[1].berapa()); Serial.println(banyak[0].nyala);
      }
      void loop(){}`);
    expect(m.serial.trim().split(/\r?\n/)).toEqual(['3', '2', '1']);
    expect([8, 9, 10].map((n) => m.pins[n].value)).toEqual([1, 1, 0]);
  });
  it('anggota private tidak bisa dipakai dari luar', () => {
    expect(fails(lampu, 'satu.catat();')).toThrow('private');
    expect(fails(lampu, 'satu.pin = 3;')).toThrow('private');
  });
  it('salah ketik diberi tahu', () => {
    expect(fails(lampu, 'satu.kedip();')).toThrow('tidak punya');
    expect(fails(lampu, 'Lampu x;')).toThrow('butuh');
    expect(fails(lampu, 'Lampu *q = &satu; q.ubah();')).toThrow('->');
  });
  it('class di dalam class dan nilai balik objek', () => {
    const top = `struct Titik { int x; int y; Titik(int a, int b) { x = a; y = b; } int jumlah() { return x + y; } };
      struct Garis { Titik a; Titik b; Garis() : a(1, 2), b(3, 4) {} };
      Titik geser(Titik t) { t.x += 10; return t; }`;
    expect(out(top, `
      Garis g; Serial.println(g.a.jumlah() + g.b.jumlah());
      Titik t = geser(g.a); Serial.println(t.x); Serial.println(g.a.x);
      t = Titik(5, 5); Serial.println(t.jumlah());`)).toEqual(['10', '11', '1', '10']);
  });
});

describe('pointer dan referensi', () => {
  it('alamat, dereferensi, aritmetika, dan tukar nilai', () => {
    const top = `void tukar(int *a, int *b) { int t = *a; *a = *b; *b = t; }
      void gandakan(int &v) { v *= 2; }
      int jumlah(int *d, int n) { int s = 0; for (int i = 0; i < n; i++) s += *d++; return s; }
      int angka[4] = {1, 2, 3, 4};`;
    expect(out(top, `
      int x = 3, y = 8; tukar(&x, &y); Serial.println(x); Serial.println(y);
      gandakan(x); Serial.println(x);
      int *p = angka; p++; Serial.println(*p); *p = 20; Serial.println(angka[1]);
      Serial.println(p[1]); Serial.println(*(angka + 3));
      Serial.println(jumlah(angka, 4));
      int *q = &angka[3]; Serial.println(q - p); Serial.println(p < q);
      int *kosong = NULL; if (kosong == NULL) Serial.println("kosong"); if (p) Serial.println("isi");`))
      .toEqual(['8', '3', '16', '2', '20', '3', '4', '28', '2', '1', 'kosong', 'isi']);
  });
  it('keluar batas dan pointer kosong menghentikan program dengan pesan', () => {
    expect(() => out('int d[2];', 'int *p = d; p += 2; Serial.println(*p);')).toThrow('luar data');
    expect(() => out('', 'int *p = NULL; *p = 1;')).toThrow('kosong');
  });
  it('mengisi angka ke pointer ditolak', () => expect(fails('', 'int x = 1; int *p = x;')).toThrow('alamat'));
});

describe('interrupt', () => {
  // tombol antara pin 2 dan GND
  const button = (pressed: boolean): Part[] => [p('t', 'button', ['b:e1', 'b:e3'], { pressed }),
    p('a', 'wire', ['ard:D2', 'b:a1']), p('g', 'wire', ['ard:GND1', 'b:a3'])];
  const counter = (mode: string, loop = '') => `volatile int n = 0;
    void hitung() { n++; }
    void setup(){ Serial.begin(9600); pinMode(2, INPUT_PULLUP); attachInterrupt(digitalPinToInterrupt(2), hitung, ${mode}); }
    int lama = -1;
    void loop(){ if (n != lama) { lama = n; Serial.println(n); } ${loop} }`;
  const press = (code: string, times: number, board: BoardId = 'uno') => {
    const m = run(code, 20, board, button(false));
    for (let i = 0; i < times; i++) {
      m.setParts(button(true)); m.step(20);
      m.setParts(button(false)); m.step(20);
    }
    if (m.error) throw m.error;
    return m.serial.trim().split(/\r?\n/).at(-1);
  };

  it('FALLING, RISING, dan CHANGE', () => {
    expect(press(counter('FALLING'), 3)).toBe('3');
    expect(press(counter('RISING'), 3)).toBe('3');
    expect(press(counter('CHANGE'), 3)).toBe('6');
  });
  it('tetap masuk saat loop() sedang delay', () => expect(press(counter('FALLING', 'delay(1000);') , 1)).toBe('0'));
  it('nilainya terbaca setelah delay selesai', () => {
    const m = run(counter('FALLING', 'delay(100);'), 20, 'uno', button(false));
    m.setParts(button(true)); m.step(200);
    expect(m.serial.trim().split(/\r?\n/).at(-1)).toBe('1');
  });
  it('loop() kosong dan menunggu di dalam while', () => {
    const code = `volatile bool tekan = false;
      void isr() { tekan = true; }
      void setup(){ pinMode(2, INPUT_PULLUP); pinMode(13, OUTPUT); attachInterrupt(0, isr, FALLING); while (!tekan) {} digitalWrite(13, HIGH); }
      void loop(){}`;
    const m = run(code, 20, 'uno', button(false));
    expect(m.pins[13].value).toBe(0);
    m.setParts(button(true)); m.step(20);
    expect(m.pins[13].value).toBe(1);

    const idle = run(`void isr() { digitalWrite(13, HIGH); }
      void setup(){ pinMode(2, INPUT_PULLUP); pinMode(13, OUTPUT); attachInterrupt(0, isr, FALLING); }
      void loop(){}`, 20, 'uno', button(false));
    idle.setParts(button(true)); idle.step(20);
    expect(idle.pins[13].value).toBe(1);
  });
  it('noInterrupts menunda, detachInterrupt melepas', () => {
    const code = `volatile int n = 0;
      void isr() { n++; }
      void setup(){ Serial.begin(9600); pinMode(2, OUTPUT); attachInterrupt(0, isr, RISING);
        noInterrupts(); digitalWrite(2, HIGH); delay(1); Serial.println(n);
        interrupts(); delay(1); Serial.println(n);
        detachInterrupt(0); digitalWrite(2, LOW); delay(1); digitalWrite(2, HIGH); delay(1); Serial.println(n); }
      void loop(){}`;
    expect(run(code).serial.trim().split(/\r?\n/)).toEqual(['0', '1', '1']);
  });
  it('pin yang tidak mendukung interrupt diberi tahu', () => {
    const code = 'void isr(){}\nvoid setup(){ attachInterrupt(digitalPinToInterrupt(4), isr, RISING); }\nvoid loop(){}';
    expect(() => run(code)).toThrow('D2 atau D3');
    expect(() => run(code, 10, 'esp32')).not.toThrow();
    expect(() => run(code.replace('digitalPinToInterrupt(4)', '2'))).toThrow('digitalPinToInterrupt(2)');
  });
  it('interrupt yang macet dihentikan', () => {
    const code = 'void isr(){ while (true) {} }\nvoid setup(){ pinMode(2, OUTPUT); attachInterrupt(0, isr, RISING); digitalWrite(2, HIGH); }\nvoid loop(){}';
    expect(() => run(code)).toThrow('terlalu lama');
  });
  it('isi attachInterrupt harus nama fungsi', () => expect(fails('', 'attachInterrupt(0, 5, RISING);')).toThrow('nama fungsi'));
});
