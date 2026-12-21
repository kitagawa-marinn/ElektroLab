import type { BoardId } from '../sim/boards.js';
import type { Part, PartProps } from '../sim/types.js';

export interface BuildStep { title: string; text: string }
export interface Material { name: string; qty: number; use: string }
/** pengatur yang bisa digeser pengguna untuk meniru keadaan dunia nyata (cahaya, jarak, suhu, dan sebagainya) */
export interface Input {
  part: string;
  prop: keyof PartProps;
  label: string;
  min: number;
  max: number;
  step: number;
  /** satuan yang ditampilkan di sebelah nilai */
  unit: string;
  /** pengali tampilan, contoh 100 untuk mengubah 0..1 menjadi persen */
  scale?: number;
  /** tampil sebagai kotak centang; nilainya boolean (contoh sensor gerak) */
  toggle?: boolean;
}

export interface Project {
  id: string;
  title: string;
  level: 'Pemula' | 'Menengah' | 'Lanjut';
  minutes: number;
  summary: string;
  /** cara kerja dalam beberapa kalimat */
  how: string[];
  tools: string[];
  materials: Material[];
  /** langkah merakit; adegan 3D menampilkan bagian baru pada tiap langkah */
  steps: BuildStep[];
  /** hal yang bisa dicoba setelah rangkaian jalan */
  tests: string[];
  ideas: string[];
  board: BoardId;
  /** rangkaian listrik di balik adegan 3D (dijalankan simulator) */
  parts: Part[];
  code: string;
  inputs: Input[];
  /** posisi kamera awal pada adegan 3D (satuan sentimeter) */
  view: { pos: [number, number, number]; target: [number, number, number] };
}
