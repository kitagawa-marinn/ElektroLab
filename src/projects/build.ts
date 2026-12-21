// Pembantu menyusun rangkaian di balik adegan projek.
import type { Part, PartProps, PartType } from '../sim/types.js';

export const RED = '#d6342c', BLACK = '#1f252b', YELLOW = '#e9a400', BLUE = '#1f6fd1', GREEN = '#2b8a3e';
export const part = (id: string, type: PartType, pins: string[], props: PartProps = {}): Part => ({ id, type, pins, props });
export const wire = (id: string, a: string, b: string, color = GREEN) => part(id, 'wire', [a, b], { color });
/** 5V dan GND Arduino ke jalur + dan − bawah */
export const powerRails = () => [wire('pv', 'ard:5V', 'r:bp:1', RED), wire('pg', 'ard:GND1', 'r:bn:1', BLACK)];
