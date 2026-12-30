export type PartType =
  | 'wire' | 'resistor' | 'led' | 'button' | 'pot' | 'buzzer' | 'ldr'
  | 'servo' | 'lcd' | 'oled' | 'ultrasonic' | 'dht' | 'pir' | 'gas' | 'soil'
  | 'lm35' | 'dht22' | 'ir' | 'flame' | 'sound' | 'water' | 'magnet'
  | 'capacitor' | 'diode' | 'transistor' | 'battery' | 'motor' | 'rgb' | 'switch' | 'relay'
  | 'gearmotor' | 'l298n' | 'irrecv' | 'irtx' | 'color' | 'mpu6050' | 'lcd2004'
  | 'touch' | 'line' | 'vibration' | 'rain' | 'joystick'
  | 'pnp' | 'mosfet' | 'inductor';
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
  /** sensor halangan, api, dan magnet: ada yang terdeteksi */
  detected?: boolean;
  /** kerasnya suara 0..1 */
  sound?: number;
  /** tinggi air pada sensor 0..1 */
  level?: number;
  /** kapasitor, dalam mikrofarad */
  capacitance?: number;
  /** induktor, dalam milihenry */
  inductance?: number;
  /** posisi sakelar geser: false = COM ke 1, true = COM ke 2 */
  on?: boolean;
  /** kemiringan sensor gyroscope, derajat */
  angleX?: number;
  angleY?: number;
  angleZ?: number;
  /** posisi tuas joystick 0..1 (0,5 = tengah) */
  x?: number;
  y?: number;
  /** air hujan di permukaan sensor 0..1 */
  rain?: number;
  /** alamat I2C layar; tanpa ini memakai alamat bawaannya */
  address?: number;
}

export interface Part {
  id: string;
  type: PartType;
  /** id lubang: "b:a5", "r:tp:3", "ard:D13". LED, buzzer, kapasitor, dioda, baterai: pins[0] = kaki positif. */
  pins: string[];
  props: PartProps;
}

export const PIN_COUNT: Record<PartType, number> = {
  wire: 2, resistor: 2, led: 2, button: 2, pot: 3, buzzer: 2, ldr: 2,
  servo: 3, lcd: 4, oled: 4, ultrasonic: 4, dht: 3, pir: 3, gas: 3, soil: 3,
  lm35: 3, dht22: 3, ir: 3, flame: 3, sound: 3, water: 3, magnet: 3,
  capacitor: 2, diode: 2, transistor: 3, battery: 2, motor: 2, rgb: 4, switch: 3, relay: 6,
  gearmotor: 2, l298n: 12, irrecv: 3, irtx: 3, color: 7, mpu6050: 4, lcd2004: 4, touch: 3, line: 3, vibration: 3, rain: 3, joystick: 5,
  pnp: 3, mosfet: 3, inductor: 2,
};
export const PART_NAME: Record<PartType, string> = {
  wire: 'Kabel', resistor: 'Resistor', led: 'LED', button: 'Tombol', pot: 'Potensiometer', buzzer: 'Buzzer', ldr: 'Sensor cahaya',
  servo: 'Motor servo', lcd: 'LCD 16x2 I2C', oled: 'Layar OLED 128x64', ultrasonic: 'Sensor ultrasonik', dht: 'Sensor suhu DHT11', pir: 'Sensor gerak PIR',
  gas: 'Sensor gas MQ-2', soil: 'Sensor kelembapan tanah',
  lm35: 'Sensor suhu LM35', dht22: 'Sensor suhu DHT22', ir: 'Sensor halangan inframerah', flame: 'Sensor api',
  sound: 'Sensor suara', water: 'Sensor level air', magnet: 'Sensor magnet Hall',
  capacitor: 'Kapasitor', diode: 'Dioda', transistor: 'Transistor NPN', battery: 'Baterai 9V', motor: 'Motor DC',
  rgb: 'LED RGB', switch: 'Sakelar geser', relay: 'Modul relay',
  gearmotor: 'Motor gearbox', l298n: 'Driver motor L298N', irrecv: 'Penerima IR', irtx: 'Pemancar IR', color: 'Sensor warna TCS3200',
  mpu6050: 'Gyroscope MPU6050', lcd2004: 'LCD 20x4 I2C', touch: 'Sensor sentuh', line: 'Sensor garis', vibration: 'Sensor getar',
  rain: 'Sensor hujan', joystick: 'Joystick', pnp: 'Transistor PNP', mosfet: 'MOSFET N', inductor: 'Induktor',
};
/** komponen yang menempati kolom berurutan: urutan kakinya dari kolom paling kiri */
export const MODULE_PINS: Partial<Record<PartType, string[]>> = {
  pot: ['1', 'OUT', '2'],
  servo: ['SIG', 'VCC', 'GND'],
  lcd: ['GND', 'VCC', 'SDA', 'SCL'],
  oled: ['GND', 'VCC', 'SCL', 'SDA'],
  ultrasonic: ['VCC', 'TRIG', 'ECHO', 'GND'],
  dht: ['VCC', 'DATA', 'GND'],
  pir: ['VCC', 'OUT', 'GND'],
  gas: ['VCC', 'GND', 'AO'],
  soil: ['VCC', 'GND', 'AO'],
  lm35: ['VCC', 'OUT', 'GND'],
  dht22: ['VCC', 'DATA', 'GND'],
  ir: ['VCC', 'GND', 'OUT'],
  flame: ['VCC', 'GND', 'DO'],
  sound: ['VCC', 'GND', 'AO'],
  water: ['S', 'VCC', 'GND'],
  magnet: ['VCC', 'GND', 'DO'],
  transistor: ['C', 'B', 'E'],
  pnp: ['C', 'B', 'E'],
  mosfet: ['G', 'D', 'S'],
  rgb: ['R', 'GND', 'G', 'B'],
  switch: ['1', 'COM', '2'],
  relay: ['VCC', 'GND', 'IN', 'COM', 'NO', 'NC'],
  l298n: ['ENA', 'IN1', 'IN2', 'IN3', 'IN4', 'ENB', 'VCC', 'GND', 'OUT1', 'OUT2', 'OUT3', 'OUT4'],
  irrecv: ['OUT', 'VCC', 'GND'],
  irtx: ['SIG', 'VCC', 'GND'],
  color: ['VCC', 'GND', 'S0', 'S1', 'S2', 'S3', 'OUT'],
  mpu6050: ['VCC', 'GND', 'SCL', 'SDA'],
  lcd2004: ['GND', 'VCC', 'SDA', 'SCL'],
  touch: ['VCC', 'GND', 'SIG'],
  line: ['VCC', 'GND', 'DO'],
  vibration: ['VCC', 'GND', 'DO'],
  rain: ['VCC', 'GND', 'AO'],
  joystick: ['GND', 'VCC', 'VRX', 'VRY', 'SW'],
};

export const DEFAULT_PROPS: Partial<Record<PartType, PartProps>> = {
  pot: { pos: 0.5 }, ldr: { light: 0.7 }, ultrasonic: { distance: 50 }, dht: { temperature: 28, humidity: 60 },
  pir: { motion: false }, gas: { gas: 0.2 }, soil: { moisture: 0.5 },
  lm35: { temperature: 28 }, dht22: { temperature: 28, humidity: 60 }, ir: { detected: false }, flame: { detected: false },
  sound: { sound: 0.1 }, water: { level: 0 }, magnet: { detected: false },
  switch: { on: false }, capacitor: { capacitance: 1000 }, inductor: { inductance: 100 },
  color: { color: '#d62828' }, mpu6050: { angleX: 0, angleY: 0, angleZ: 0 }, touch: { detected: false }, line: { detected: false },
  vibration: { detected: false }, rain: { rain: 0 }, joystick: { x: 0.5, y: 0.5, detected: false },
};

/** alamat I2C yang bisa dipilih di tiap layar; yang pertama bawaannya */
export const I2C_ADDRESSES: Partial<Record<PartType, number[]>> = {
  lcd: [0x27, 0x26, 0x25, 0x3f], lcd2004: [0x27, 0x26, 0x25, 0x3f], oled: [0x3c, 0x3d], mpu6050: [0x68],
};

export interface PinState {
  mode: 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP';
  value: 0 | 1;
  /** duty 0..1 bila analogWrite/tone aktif */
  pwm: number | null;
  tone: number | null;
  /** tegangan keluaran DAC sebagai bagian dari tegangan logika */
  dac?: number | null;
}

export const LED_VF: Record<LedColor, number> = { merah: 1.9, kuning: 2.0, hijau: 2.1, biru: 3.0 };

export const defaultPins = (count = 20): PinState[] =>
  Array.from({ length: count }, () => ({ mode: 'INPUT', value: 0, pwm: null, tone: null }));

export const ldrOhms = (light: number) => 200_000 * Math.pow(500 / 200_000, light);
