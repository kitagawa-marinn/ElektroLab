import { create } from 'zustand';
import { Machine } from './arduino/machine';
import { SketchError } from './arduino/lexer';
import { LESSONS, type CheckResult } from './lessons/lessons';
import { type Reading } from './sim/circuit';
import { describePin } from './sim/board';
import type { LedColor, Part, PartProps, PartType } from './sim/types';

export type Tool = 'select' | 'delete' | PartType;
export const PIN_COUNT: Record<PartType, number> = { wire: 2, resistor: 2, led: 2, button: 2, pot: 3, buzzer: 2, ldr: 2 };
export const PART_NAME: Record<PartType, string> = {
  wire: 'Kabel', resistor: 'Resistor', led: 'LED', button: 'Tombol', pot: 'Potensiometer', buzzer: 'Buzzer', ldr: 'Sensor cahaya',
};
export const WIRE_COLORS = ['#d6342c', '#1f252b', '#e9a400', '#1f6fd1', '#2b8a3e', '#f4f4f0'];

interface Workspace { parts: Part[]; code: string }
interface Saved { lessonId: string; work: Record<string, Workspace>; done: string[] }

const KEY = 'elektrolab-v1';
function load(): Saved {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as Saved;
  } catch { /* penyimpanan tidak tersedia */ }
  return { lessonId: 'led', work: {}, done: [] };
}
const fresh = (id: string): Workspace => ({ parts: [], code: LESSONS.find((l) => l.id === id)!.starter });

export interface Live {
  readings: Map<string, Reading>;
  volt: (id: string) => number;
  warnings: string[];
  burned: ReadonlySet<string>;
  serial: string;
  led13: number;
  seconds: number;
}
const IDLE: Live = { readings: new Map(), volt: () => 0, warnings: [], burned: new Set(), serial: '', led13: 0, seconds: 0 };

let machine: Machine | null = null;

interface State extends Saved {
  tool: Tool;
  pending: string[];
  hover: string | null;
  selected: string | null;
  ohms: number;
  ledColor: LedColor;
  wireColor: string;
  running: boolean;
  live: Live;
  codeError: { line: number; message: string } | null;
  result: CheckResult | null;
  notice: string | null;
  viewReset: number;

  setTool(t: Tool): void;
  setOption(o: Partial<Pick<State, 'ohms' | 'ledColor' | 'wireColor'>>): void;
  setHover(id: string | null): void;
  clickHole(id: string): void;
  clickPart(id: string): void;
  select(id: string | null): void;
  patchPart(id: string, props: PartProps): void;
  removePart(id: string): void;
  releaseButtons(): void;
  setCode(code: string): void;
  run(): void;
  stop(): void;
  tick(ms: number): void;
  openLesson(id: string): void;
  checkAnswer(): void;
  loadSolution(): void;
  clearBoard(): void;
  resetView(): void;
}

const saved = load();

export const useStore = create<State>((set, get) => {
  const work = () => get().work[get().lessonId] ?? fresh(get().lessonId);
  const save = (patch: Partial<Workspace>) => {
    const id = get().lessonId;
    set({ work: { ...get().work, [id]: { ...work(), ...patch } }, result: null });
    if (patch.parts) machine?.setParts(patch.parts);
  };
  const newId = () => `p${Math.random().toString(36).slice(2, 8)}`;

  return {
    ...saved,
    work: { ...saved.work, [saved.lessonId]: saved.work[saved.lessonId] ?? fresh(saved.lessonId) },
    tool: 'select', pending: [], hover: null, selected: null,
    ohms: 220, ledColor: 'merah', wireColor: WIRE_COLORS[0],
    running: false, live: IDLE, codeError: null, result: null, notice: null, viewReset: 0,

    setTool: (tool) => set({ tool, pending: [], selected: null, notice: null }),
    setOption: (o) => set(o),
    setHover: (hover) => set({ hover }),

    clickHole: (id) => {
      const { tool, pending, ohms, ledColor, wireColor } = get();
      if (tool === 'select' || tool === 'delete') return set({ selected: null });
      const parts = work().parts;
      const used = new Set(parts.flatMap((p) => p.pins));
      const need = PIN_COUNT[tool];
      let pins: string[];
      if (tool === 'pot') {
        // potensiometer menempati tiga lubang berurutan
        if (!id.startsWith('b:')) return set({ notice: 'Potensiometer harus dipasang di baris a–j.' });
        const col = Number(id.slice(3));
        if (col > 28) return set({ notice: 'Butuh tiga kolom. Pilih kolom 1–28.' });
        pins = [0, 1, 2].map((k) => `b:${id[2]}${col + k}`);
      } else {
        if (pending.includes(id)) return set({ pending: [], notice: null });
        pins = [...pending, id];
      }
      const taken = pins.find((p) => used.has(p));
      if (taken) return set({ notice: `${describePin(taken)} sudah terisi. Satu lubang untuk satu kaki.` });
      if (pins.length < need) return set({ pending: pins, notice: null });
      const props: PartProps =
        tool === 'resistor' ? { ohms } : tool === 'led' ? { ledColor } : tool === 'wire' ? { color: wireColor }
        : tool === 'pot' ? { pos: 0.5 } : tool === 'ldr' ? { light: 0.7 } : {};
      save({ parts: [...parts, { id: newId(), type: tool, pins, props }] });
      set({ pending: [], notice: null });
    },

    clickPart: (id) => {
      if (get().tool === 'delete') get().removePart(id);
      else set({ selected: id });
    },
    select: (selected) => set({ selected }),
    patchPart: (id, props) => {
      const parts = work().parts.map((p) => (p.id === id ? { ...p, props: { ...p.props, ...props } } : p));
      const id_ = get().lessonId;
      set({ work: { ...get().work, [id_]: { ...work(), parts } } });
      machine?.setParts(parts);
    },
    removePart: (id) => {
      save({ parts: work().parts.filter((p) => p.id !== id) });
      machine?.burned.delete(id);
      set({ selected: null });
    },
    releaseButtons: () => {
      for (const p of work().parts) if (p.type === 'button' && p.props.pressed) get().patchPart(p.id, { pressed: false });
    },
    setCode: (code) => { save({ code }); set({ codeError: null }); },

    run: () => {
      try {
        machine = new Machine(work().parts, work().code);
        set({ running: true, codeError: null, live: IDLE, notice: null });
        get().tick(1);
      } catch (err) {
        machine = null;
        if (!(err instanceof SketchError)) throw err;
        set({ running: false, codeError: { line: err.line, message: err.message } });
      }
    },
    stop: () => {
      machine = null;
      get().releaseButtons();
      set({ running: false, live: IDLE });
    },
    tick: (ms) => {
      if (!machine) return;
      machine.step(ms);
      const sol = machine.solution();
      const p13 = machine.pins[13];
      set({
        live: {
          readings: sol.parts, volt: sol.volt, warnings: sol.warnings, burned: new Set(machine.burned),
          serial: machine.serial, led13: p13.mode === 'OUTPUT' ? p13.pwm ?? p13.value : 0, seconds: machine.time / 1e6,
        },
        codeError: machine.error ? { line: machine.error.line, message: machine.error.message } : get().codeError,
      });
    },

    openLesson: (lessonId) => {
      get().stop();
      set({ lessonId, work: { ...get().work, [lessonId]: get().work[lessonId] ?? fresh(lessonId) }, pending: [], selected: null, result: null, codeError: null, notice: null });
    },
    checkAnswer: () => {
      const lesson = LESSONS.find((l) => l.id === get().lessonId)!;
      if (!lesson.check) return;
      const result = lesson.check(work().parts, work().code);
      const done = result.ok && !get().done.includes(lesson.id) ? [...get().done, lesson.id] : get().done;
      set({ result, done });
    },
    loadSolution: () => {
      const lesson = LESSONS.find((l) => l.id === get().lessonId)!;
      get().stop();
      save(structuredClone(lesson.solution));
      set({ selected: null, pending: [], codeError: null });
    },
    clearBoard: () => { get().stop(); save({ parts: [] }); set({ selected: null, pending: [] }); },
    resetView: () => set({ viewReset: get().viewReset + 1 }),
  };
});

let timer: ReturnType<typeof setTimeout> | undefined;
useStore.subscribe((s, prev) => {
  if (s.work === prev.work && s.done === prev.done && s.lessonId === prev.lessonId) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ lessonId: s.lessonId, work: s.work, done: s.done }));
    } catch { /* penyimpanan penuh atau diblokir */ }
  }, 300);
});

const EMPTY: Part[] = [];
export const useParts = () => useStore((s) => s.work[s.lessonId]?.parts ?? EMPTY);
export const useCode = () => useStore((s) => s.work[s.lessonId]?.code ?? '');

