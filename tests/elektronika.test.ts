// Transistor PNP, MOSFET kanal N, dan induktor.
import { describe, expect, it } from 'vitest';
import { Machine } from '../src/arduino/machine';
import { exportProject, importProject } from '../src/sim/io';
import { MODULE_PINS, type Part, type PartProps, type PartType } from '../src/sim/types';

const p = (id: string, type: PartType, pins: string[], props: PartProps = {}): Part => ({ id, type, pins, props });
const w = (id: string, a: string, b: string) => p(id, 'wire', [a, b]);
/** komponen berkaki tiga di baris j kolom 1–3; `to` = sambungan tiap kaki */
const three = (type: PartType, to: Record<string, string>): Part[] => {
  const names = MODULE_PINS[type]!;
  return [p('q', type, ['b:j1', 'b:j2', 'b:j3']), ...Object.entries(to).map(([name, pin]) => w(name, pin, `b:h${names.indexOf(name) + 1}`))];
};
const start = (parts: Part[], setup: string, loop = '', ms = 100) => {
  const m = new Machine(parts, `void setup(){ ${setup} } void loop(){ ${loop} }`);
  m.step(ms);
  if (m.error) throw m.error;
  return m;
};
const out = (level: 'HIGH' | 'LOW') => `pinMode(9, OUTPUT); digitalWrite(9, ${level});`;

describe('transistor PNP', () => {
  // 5V -> E; C -> resistor 220 -> GND; basis lewat 1k ke D9
  const rig: Part[] = [
    ...three('pnp', { E: 'ard:5V' }),
    p('load', 'resistor', ['b:i1', 'b:i6'], { ohms: 220 }), w('g', 'ard:GND1', 'b:g6'),
    p('rb', 'resistor', ['b:i2', 'b:i8'], { ohms: 1000 }), w('d', 'ard:D9', 'b:g8'),
  ];
  it('menyala saat basis LOW', () => {
    const m = start(rig, out('LOW'));
    expect(m.solution().parts.get('load')!.i).toBeGreaterThan(0.02);
    expect(m.solution().parts.get('q')!.v).toBeLessThan(0.3);
  });
  it('mati saat basis HIGH', () => {
    expect(start(rig, out('HIGH')).solution().parts.get('load')!.i).toBeLessThan(1e-4);
  });
});

describe('MOSFET kanal N', () => {
  // 5V -> motor -> D; S -> GND; G ke D9
  const rig: Part[] = [
    ...three('mosfet', { G: 'ard:D9', S: 'ard:GND1' }),
    p('mot', 'motor', ['b:i2', 'b:i6']), w('v', 'ard:5V', 'b:g6'),
  ];
  it('terbuka saat gerbang HIGH tanpa arus dari pin', () => {
    const m = start(rig, out('HIGH'));
    expect(m.solution().parts.get('mot')!.v).toBeCloseTo(-4.9, 0);
    expect(m.solution().parts.get('q')!.ib).toBeCloseTo(5, 1);
    expect(m.solution().warnings).toEqual([]);
  });
  it('tertutup saat gerbang LOW', () => {
    expect(Math.abs(start(rig, out('LOW')).solution().parts.get('mot')!.i)).toBeLessThan(1e-4);
  });
  it('PWM mengatur daya rata-rata', () => {
    const v = Math.abs(start(rig, 'pinMode(9, OUTPUT); analogWrite(9, 128);').solution().parts.get('mot')!.v);
    expect(v).toBeGreaterThan(2);
    expect(v).toBeLessThan(3);
  });
  it('dipasang di sisi atas beban, tegangan S tertahan sekitar 2 V di bawah G', () => {
    const high: Part[] = [
      ...three('mosfet', { G: 'ard:D9', D: 'ard:5V' }),
      p('load', 'resistor', ['b:i3', 'b:i6'], { ohms: 220 }), w('g', 'ard:GND1', 'b:g6'),
    ];
    const v = start(high, out('HIGH')).solution().parts.get('load')!.v;
    expect(v).toBeGreaterThan(2.5);
    expect(v).toBeLessThan(3.1);
  });
});

describe('induktor', () => {
  // D9 -> induktor 1 H -> resistor 100 -> GND
  const series: Part[] = [
    p('l', 'inductor', ['b:j1', 'b:j5'], { inductance: 1000 }), w('d', 'ard:D9', 'b:h1'),
    p('r', 'resistor', ['b:i5', 'b:i9'], { ohms: 100 }), w('g', 'ard:GND1', 'b:g9'),
  ];
  const current = (ms: number) => start(series, out('HIGH'), 'delay(1);', ms).solution().parts.get('r')!.i;

  it('arusnya naik bertahap, lalu seperti kawat biasa', () => {
    // konstanta waktu L/R sekitar 8 ms
    expect(current(3)).toBeLessThan(0.025);
    expect(current(100)).toBeCloseTo(5 / 127, 3);
  });
  it('memutus arusnya memunculkan lonjakan, dioda flyback meredamnya', () => {
    const rig = (diode: boolean): Part[] => [
      ...three('transistor', { E: 'ard:GND1' }),
      p('l', 'inductor', ['b:i1', 'b:i6'], { inductance: 100 }), w('v', 'ard:5V', 'b:g6'),
      p('rb', 'resistor', ['b:i2', 'b:i8'], { ohms: 1000 }), w('d', 'ard:D9', 'b:g8'),
      ...(diode ? [p('fly', 'diode', ['b:h1', 'b:f6'])] : []),
    ];
    const code = 'digitalWrite(9, HIGH); delay(50); digitalWrite(9, LOW); delay(50);';
    expect(start(rig(false), 'pinMode(9, OUTPUT);', code, 500).hints().join(' ')).toContain('dioda');
    expect(start(rig(true), 'pinMode(9, OUTPUT);', code, 500).hints().join(' ')).not.toContain('Lonjakan');
  });
  it('nilainya ikut tersimpan saat diekspor', () => {
    const back = importProject(exportProject({ lessonId: 'bebas', parts: series, code: '' }));
    expect(back.parts[0].props.inductance).toBe(1000);
  });
});
