export type PartType = 'wire' | 'resistor' | 'led' | 'button' | 'pot' | 'buzzer' | 'ldr';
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
}

export interface Part {
  id: string;
  type: PartType;
  /** id lubang: "b:a5", "r:tp:3", "ard:D13". LED dan buzzer: pins[0] = kaki positif. */
  pins: string[];
  props: PartProps;
}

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
