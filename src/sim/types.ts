export type PartType =
  | 'wire' | 'resistor' | 'led' | 'button' | 'pot' | 'buzzer' | 'ldr'
  | 'servo' | 'lcd' | 'ultrasonic' | 'dht' | 'pir' | 'gas' | 'soil';
export type LedColor = 'merah' | 'kuning' | 'hijau' | 'biru';

export interface PartProps {
  ohms?: number;
  color?: string;
  ledColor?: LedColor;
  /** potensiometer 0..1 */
  pos?: number;
  /** cahaya LDR 0..1 */
  light?: number;
  pressed?: boolean;
  /** jarak benda di depan sensor ultrasonik, cm */
  distance?: number;
  temperature?: number;
  humidity?: number;
  motion?: boolean;
  /** kadar gas 0..1 */
  gas?: number;
  /** kelembapan tanah 0..1 */
  moisture?: number;
}

export interface Part {
  id: string;
  type: PartType;
  /** id lubang: "b:a5", "r:tp:3", "ard:D13". LED dan buzzer: pins[0] = kaki positif. */
  pins: string[];
  props: PartProps;
}

export const PIN_COUNT: Record<PartType, number> = {
  wire: 2, resistor: 2, led: 2, button: 2, pot: 3, buzzer: 2, ldr: 2,
  servo: 3, lcd: 4, ultrasonic: 4, dht: 3, pir: 3, gas: 3, soil: 3,
};
export const PART_NAME: Record<PartType, string> = {
  wire: 'Kabel', resistor: 'Resistor', led: 'LED', button: 'Tombol', pot: 'Potensiometer', buzzer: 'Buzzer', ldr: 'Sensor cahaya',
  servo: 'Motor servo', lcd: 'LCD 16x2 I2C', ultrasonic: 'Sensor ultrasonik', dht: 'Sensor suhu DHT11', pir: 'Sensor gerak PIR',
  gas: 'Sensor gas MQ-2', soil: 'Sensor kelembapan tanah',
};
/** urutan kaki modul, dari kolom paling kiri */
export const MODULE_PINS: Partial<Record<PartType, string[]>> = {
  pot: ['1', 'OUT', '2'],
  servo: ['SIG', 'VCC', 'GND'],
  lcd: ['GND', 'VCC', 'SDA', 'SCL'],
  ultrasonic: ['VCC', 'TRIG', 'ECHO', 'GND'],
  dht: ['VCC', 'DATA', 'GND'],
  pir: ['VCC', 'OUT', 'GND'],
  gas: ['VCC', 'GND', 'AO'],
  soil: ['VCC', 'GND', 'AO'],
};

export const DEFAULT_PROPS: Partial<Record<PartType, PartProps>> = {
  pot: { pos: 0.5 }, ldr: { light: 0.7 }, ultrasonic: { distance: 50 }, dht: { temperature: 28, humidity: 60 },
  pir: { motion: false }, gas: { gas: 0.2 }, soil: { moisture: 0.5 },
};

export interface PinState {
  mode: 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP';
  value: 0 | 1;
  /** duty 0..1 bila analogWrite/tone aktif */
  pwm: number | null;
  tone: number | null;
}

export const LED_VF: Record<LedColor, number> = { merah: 1.9, kuning: 2.0, hijau: 2.1, biru: 3.0 };

export const defaultPins = (): PinState[] =>
  Array.from({ length: 20 }, () => ({ mode: 'INPUT', value: 0, pwm: null, tone: null }));

export const ldrOhms = (light: number) => 200_000 * Math.pow(500 / 200_000, light);
