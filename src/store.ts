import type { Screen } from './arduino/display';
import { create } from 'zustand';
import { profileOf, readSession } from './account/saved';
import { Machine, type Virtual } from './arduino/machine';
import { SketchError } from './arduino/lexer';
import { LESSONS, type CheckResult } from './lessons/lessons';
import { mergeLive } from './liveState';
import { isProjectId, projectById, projectOf, PROJECT_PREFIX, signature, stateOf } from './projects/projects';
import { type Reading } from './sim/circuit';
import { boardPins, COLS, describePin } from './sim/board';
import { BOARDS, type BoardId } from './sim/boards';
import { exportProject, importProject, MAX_CODE, MAX_PARTS } from './sim/io';
import { DEFAULT_PROPS, I2C_ADDRESSES, MODULE_PINS, PART_NAME, PIN_COUNT, type LedColor, type Part, type PartProps, type PartType } from './sim/types';

export { PART_NAME };

export type Tool = 'select' | 'delete' | PartType;
export const WIRE_COLORS = ['#d6342c', '#1f252b', '#e9a400', '#1f6fd1', '#2b8a3e', '#f4f4f0'];

interface Workspace { parts: Part[]; code: string; board?: BoardId }
interface Saved { lessonId: string; work: Record<string, Workspace>; done: string[] }

/** layar kedua diberi alamat I2C lain, supaya isinya bisa berbeda */
function freeAddress(type: PartType, parts: Part[]): PartProps {
  const choices = I2C_ADDRESSES[type];
  if (!choices || choices.length < 2) return {};
  const used = parts.filter((p) => I2C_ADDRESSES[p.type]?.[0] === choices[0]).map((p) => p.props.address ?? choices[0]);
  return used.length ? { address: choices.find((a) => !used.includes(a)) ?? choices[0] } : {};
}

const keyOf = (profile: string) => (profile ? `elektrolab-v1:${profile}` : 'elektrolab-v1');
function load(profile: string): Saved {
  try {
    const raw = localStorage.getItem(keyOf(profile));
    if (raw) {
      const saved = JSON.parse(raw) as Saved;
      // simpanan projek yang rangkaiannya sudah berubah di versi baru dibuang
      const work = Object.fromEntries(Object.entries(saved.work ?? {}).filter(([id, w]) => {
        const project = projectOf(id);
        return !isProjectId(id) || (!!project && w.parts.map((q) => q.id).join(',') === signature(project));
      }));
      const next = { ...saved, work };
      return known(next.lessonId) ? next : { ...next, lessonId: 'led' };
    }
  } catch { /* penyimpanan tidak tersedia */ }
  return { lessonId: 'led', work: {}, done: [] };
}
const fresh = (id: string): Workspace => {
  const project = projectOf(id);
  if (project) return stateOf(project);
  const lesson = LESSONS.find((l) => l.id === id) ?? LESSONS[1];
  return { parts: [], code: lesson.starter, board: lesson.board ?? 'uno' };
};
/** id yang masih dikenal; selain itu kembali ke misi pertama */
const known = (id: string) => LESSONS.some((l) => l.id === id) || (isProjectId(id) && !!projectById(id.slice(PROJECT_PREFIX.length)));

export interface Live {
  readings: Map<string, Reading>;
  volt: (id: string) => number;
  warnings: string[];
  burned: ReadonlySet<string>;
  powered: ReadonlySet<string>;
  engaged: ReadonlySet<string>;
  angles: ReadonlyMap<string, number>;
  screens: ReadonlyMap<string, Screen>;
  serial: string;
  virtual: Virtual | null;
  led13: number;
  seconds: number;
}
const IDLE: Live = { readings: new Map(), volt: () => 0, warnings: [], burned: new Set(), powered: new Set(), engaged: new Set(), angles: new Map(), screens: new Map(), serial: '', virtual: null, led13: 0, seconds: 0 };

let machine: Machine | null = null;
/** tampilan cukup diperbarui sekitar 30 kali per detik; simulasinya sendiri tetap jalan tiap frame */
const PUBLISH_MS = 32;
let sincePublish = PUBLISH_MS;

interface State extends Saved {
  /** '' untuk tamu, atau pengenal akun siswa */
  profile: string;
  tool: Tool;
  pending: string[];
  hover: string | null;
  selected: string | null;
  ohms: number;
  ledColor: LedColor;
  wireColor: string;
  capacitance: number;
  running: boolean;
  live: Live;
  codeError: { line: number; message: string } | null;
  result: CheckResult | null;
  notice: string | null;
  viewReset: number;

  setTool(t: Tool): void;
  setOption(o: Partial<Pick<State, 'ohms' | 'ledColor' | 'wireColor' | 'capacitance'>>): void;
  setHover(id: string | null): void;
  clickHole(id: string): void;
  clickPart(id: string): void;
  select(id: string | null): void;
  patchPart(id: string, props: PartProps): void;
  /** tombol remote IR ditekan saat simulasi berjalan */
  pressRemote(id: string, command: number): void;
  /** ketikan di Serial Monitor atau HP virtual */
  sendInput(port: 'serial' | 'bt', text: string): void;
  touchPin(pin: number, on: boolean): void;
  /** buka alamat di browser virtual; method 3 = POST */
  browse(url: string, method?: number): void;
  removePart(id: string): void;
  releaseButtons(): void;
  setCode(code: string): void;
  setBoard(board: BoardId): void;
  run(): void;
  stop(): void;
  tick(ms: number): void;
  openLesson(id: string): void;
  /** buka projek di Lab pada langkah perakitan tertentu */
  openProject(id: string, step?: number): void;
  projectStep: number;
  setProjectStep(step: number): void;
  /** kembalikan rangkaian dan kode projek yang sedang dibuka ke bentuk awal */
  resetProject(): void;
  checkAnswer(): void;
  loadSolution(): void;
  clearBoard(): void;
  resetView(): void;
  exportFile(): { name: string; text: string };
  importFile(text: string): void;
  switchProfile(profile: string, done: string[]): void;
  mergeDone(done: string[]): void;
}

const withWork = (s: Saved): Saved => ({ ...s, work: { ...s.work, [s.lessonId]: s.work[s.lessonId] ?? fresh(s.lessonId) } });
const firstProfile = profileOf(readSession());
const saved = withWork(load(firstProfile));

export const useStore = create<State>((set, get) => {
  const work = () => get().work[get().lessonId] ?? fresh(get().lessonId);
  const save = (patch: Partial<Workspace>) => {
    const id = get().lessonId;
    set({ work: { ...get().work, [id]: { ...work(), ...patch } }, result: null });
    if (patch.parts) { machine?.setParts(patch.parts); sincePublish = PUBLISH_MS; }
  };
  const board = (): BoardId => work().board ?? 'uno';
  const newId = () => `p${Math.random().toString(36).slice(2, 8)}`;

  return {
    ...saved,
    profile: firstProfile,
    tool: 'select', pending: [], hover: null, selected: null,
    ohms: 220, ledColor: 'merah', wireColor: WIRE_COLORS[0], capacitance: 1000,
    projectStep: 0, running: false, live: IDLE, codeError: null, result: null, notice: null, viewReset: 0,

    setTool: (tool) => set({ tool, pending: [], selected: null, notice: null }),
    setOption: (o) => set(o),
    setHover: (hover) => set({ hover }),

    clickHole: (id) => {
      const { tool, pending, ohms, ledColor, wireColor, capacitance } = get();
      if (tool === 'select' || tool === 'delete') return set({ selected: null });
      const parts = work().parts;
      if (parts.length >= MAX_PARTS) return set({ notice: `Papan sudah penuh (maksimal ${MAX_PARTS} komponen).` });
      const used = new Set(parts.flatMap((p) => p.pins));
      const need = PIN_COUNT[tool];
      let pins: string[];
      if (MODULE_PINS[tool]) {
        // modul menempati beberapa lubang berurutan dalam satu baris
        if (!id.startsWith('b:')) return set({ notice: `${PART_NAME[tool]} harus dipasang di baris a–j.` });
        const col = Number(id.slice(3));
        if (col > COLS - need + 1) return set({ notice: `Butuh ${need} kolom. Pilih kolom 1–${COLS - need + 1}.` });
        pins = Array.from({ length: need }, (_, k) => `b:${id[2]}${col + k}`);
      } else {
        if (pending.includes(id)) return set({ pending: [], notice: null });
        pins = [...pending, id];
      }
      const taken = pins.find((p) => used.has(p));
      if (taken) return set({ notice: `${describePin(taken, board())} sudah terisi. Satu lubang untuk satu kaki.` });
      if (pins.length < need) return set({ pending: pins, notice: null });
      const props: PartProps =
        tool === 'resistor' ? { ohms } : tool === 'led' ? { ledColor } : tool === 'wire' ? { color: wireColor }
        : tool === 'capacitor' ? { capacitance } : { ...DEFAULT_PROPS[tool], ...freeAddress(tool, parts) };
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
      sincePublish = PUBLISH_MS; // tombol dan pengatur langsung terlihat
    },
    removePart: (id) => {
      save({ parts: work().parts.filter((p) => p.id !== id) });
      machine?.burned.delete(id);
      set({ selected: null });
    },
    pressRemote: (id, command) => {
      machine?.remote(id, command);
      sincePublish = PUBLISH_MS;
    },
    sendInput: (port, text) => { machine?.send(port, text); sincePublish = PUBLISH_MS; },
    touchPin: (pin, on) => { machine?.touch(pin, on); sincePublish = PUBLISH_MS; },
    browse: (url, method) => { machine?.browse(url, method); sincePublish = PUBLISH_MS; },
    releaseButtons: () => {
      for (const p of work().parts) if (p.type === 'button' && p.props.pressed) get().patchPart(p.id, { pressed: false });
    },
    setCode: (code) => { save({ code: code.slice(0, MAX_CODE) }); set({ codeError: null }); },
    setBoard: (next) => {
      if (next === board()) return;
      get().stop();
      // kabel ke pin yang tidak ada di papan baru dicabut
      const available = new Set(boardPins(next));
      const parts = work().parts;
      const kept = parts.filter((p) => p.pins.every((q) => !q.startsWith('ard:') || available.has(q)));
      save({ board: next, parts: kept });
      const removed = parts.length - kept.length;
      set({ pending: [], selected: null, codeError: null, hover: null,
        notice: removed ? `${removed} kabel dicabut karena pinnya tidak ada di ${BOARDS[next].name}.` : null });
    },

    run: () => {
      try {
        machine = new Machine(work().parts, work().code, board());
        set({ running: true, codeError: null, live: IDLE, notice: null });
        sincePublish = PUBLISH_MS;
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
      sincePublish += ms;
      if (sincePublish < PUBLISH_MS && !machine.error) return;
      sincePublish = 0;
      const sol = machine.solution();
      const builtin = machine.pins[machine.board.ledBuiltin];
      const next = mergeLive(get().live, {
          readings: sol.parts, volt: sol.volt, warnings: [...sol.warnings, ...machine.hints()], burned: new Set(machine.burned),
          powered: sol.powered, engaged: new Set([...sol.engaged, ...machine.flashing()]), angles: new Map(machine.angles), screens: machine.screens(),
          serial: machine.serial, virtual: machine.virtual(), led13: builtin.mode !== 'OUTPUT' ? 0 : machine.board.ledActiveLow ? 1 - (builtin.pwm ?? builtin.value) : builtin.pwm ?? builtin.value, seconds: Math.floor(machine.time / 1e6),
      }, get().hover);
      if (next) set({ live: next });
      const error = machine.error;
      const shown = get().codeError;
      if (error && (shown?.line !== error.line || shown.message !== error.message)) set({ codeError: { line: error.line, message: error.message } });
    },

    openLesson: (lessonId) => {
      get().stop();
      set({ lessonId, work: { ...get().work, [lessonId]: get().work[lessonId] ?? fresh(lessonId) }, pending: [], selected: null, result: null, codeError: null, notice: null });
    },
    openProject: (projectId, step = 0) => {
      const project = projectById(projectId);
      if (!project) return;
      get().openLesson(PROJECT_PREFIX + projectId);
      set({ projectStep: Math.max(0, Math.min(step, project.steps.length - 1)) });
    },
    setProjectStep: (projectStep) => set({ projectStep }),
    resetProject: () => {
      const project = projectOf(get().lessonId);
      if (!project) return;
      get().stop();
      save(stateOf(project));
      set({ codeError: null, notice: null });
    },
    checkAnswer: () => {
      const lesson = LESSONS.find((l) => l.id === get().lessonId)!;
      if (!lesson.check) return;
      const result = lesson.check(work().parts, work().code, board());
      const done = result.ok && !get().done.includes(lesson.id) ? [...get().done, lesson.id] : get().done;
      set({ result, done });
    },
    loadSolution: () => {
      const lesson = LESSONS.find((l) => l.id === get().lessonId)!;
      get().stop();
      save({ ...structuredClone(lesson.solution), board: lesson.board ?? 'uno' });
      set({ selected: null, pending: [], codeError: null });
    },
    clearBoard: () => { get().stop(); save({ parts: [] }); set({ selected: null, pending: [] }); },
    resetView: () => set({ viewReset: get().viewReset + 1 }),
    exportFile: () => ({
      name: `elektrolab-${get().lessonId}.json`,
      text: exportProject({ lessonId: get().lessonId, ...work() }),
    }),
    switchProfile: (profile, done) => {
      if (profile !== get().profile) {
        get().stop();
        clearTimeout(timer);
        persist(get());
        const next = withWork(load(profile));
        set({ ...next, profile, pending: [], selected: null, result: null, codeError: null, notice: null });
      }
      get().mergeDone(done);
    },
    mergeDone: (done) => set({ done: [...new Set([...get().done, ...done])] }),
    importFile: (text) => {
      try {
        const project = importProject(text);
        get().openLesson(known(project.lessonId) ? project.lessonId : 'bebas');
        save({ parts: project.parts, code: project.code, board: project.board });
        set({ notice: 'Rangkaian berhasil diimpor.' });
      } catch (err) {
        set({ notice: `Impor gagal: ${(err as Error).message}` });
      }
    },
  };
});

let timer: ReturnType<typeof setTimeout> | undefined;
function persist(s: State) {
  try {
    localStorage.setItem(keyOf(s.profile), JSON.stringify({ lessonId: s.lessonId, work: s.work, done: s.done }));
  } catch { /* penyimpanan penuh atau diblokir */ }
}
useStore.subscribe((s, prev) => {
  if (s.work === prev.work && s.done === prev.done && s.lessonId === prev.lessonId) return;
  clearTimeout(timer);
  timer = setTimeout(() => persist(s), 300);
});

const EMPTY: Part[] = [];
export const useParts = () => useStore((s) => s.work[s.lessonId]?.parts ?? EMPTY);
export const useCode = () => useStore((s) => s.work[s.lessonId]?.code ?? '');
export const useBoard = () => useStore((s) => s.work[s.lessonId]?.board ?? 'uno');

