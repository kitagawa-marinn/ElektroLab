import { create } from 'zustand';
import { useStore } from '../store';
import { profileOf, readSession, writeSession, type Session } from './saved';
import type { BoardId } from '../sim/boards';
import type { Part } from '../sim/types';

export class RequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function request<T>(action: string, data: object = {}, token?: string): Promise<T> {
  const offline = 'Server kelas tidak bisa dihubungi. Periksa internet; fitur kelas hanya ada di versi online.';
  let res: Response;
  try {
    res = await fetch('/api/kelas', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
      body: JSON.stringify({ action, ...data }),
    });
  } catch {
    throw new RequestError(0, offline);
  }
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!body) throw new RequestError(res.status, offline);
  if (!res.ok) throw new RequestError(res.status, body.error ?? offline);
  return body;
}

export interface Profile { token: string; code: string; name: string; className: string; key?: string; done?: string[]; recovery?: string }
type Sending = { state: 'kirim' } | { state: 'gagal'; message: string };

interface Account {
  session: Session | null;
  /** misi yang sudah tercatat di server */
  recorded: string[];
  sending: Record<string, Sending>;
  notice: string | null;
  /** kode pemulihan guru yang baru dibuat; hanya disimpan sampai halaman ditutup */
  recovery: string | null;
  setRecovery(recovery: string | null): void;
  signIn(role: Session['role'], profile: Profile): void;
  signOut(notice?: string): void;
  refresh(): Promise<void>;
  record(lessonId: string, parts: Part[], code: string, board?: BoardId): Promise<void>;
}

export const useAccount = create<Account>((set, get) => {
  /** jalankan permintaan siswa; sesi yang sudah mati langsung dikeluarkan */
  async function asStudent<T>(job: (token: string) => Promise<T>): Promise<T | null> {
    const session = get().session;
    if (session?.role !== 'siswa') return null;
    try {
      const out = await job(session.token);
      return get().session?.token === session.token ? out : null;
    } catch (err) {
      if (err instanceof RequestError && err.status === 401 && get().session?.token === session.token) get().signOut(err.message);
      throw err;
    }
  }

  return {
    session: readSession(),
    recorded: [],
    sending: {},
    notice: null,
    recovery: null,
    setRecovery: (recovery) => set({ recovery }),

    signIn: (role, p) => {
      const session: Session = { role, token: p.token, code: p.code, name: p.name, className: p.className, key: p.key };
      writeSession(session);
      set({ session, recorded: p.done ?? [], sending: {}, notice: null, recovery: p.recovery ?? null });
      useStore.getState().switchProfile(profileOf(session), p.done ?? []);
    },
    signOut: (notice) => {
      writeSession(null);
      set({ session: null, recorded: [], sending: {}, notice: notice ?? null, recovery: null });
      useStore.getState().switchProfile('', []);
    },
    refresh: async () => {
      try {
        const me = await asStudent((token) => request<{ done: string[] }>('me', {}, token));
        if (me) {
          set({ recorded: me.done });
          useStore.getState().mergeDone(me.done);
        }
      } catch { /* sedang luring: coba lagi nanti */ }
    },
    record: async (lessonId, parts, code, board = 'uno') => {
      if (get().session?.role !== 'siswa' || get().recorded.includes(lessonId)) return;
      set({ sending: { ...get().sending, [lessonId]: { state: 'kirim' } } });
      try {
        const res = await asStudent((token) => request<{ done: string[] }>('submit', { lessonId, parts, code, board }, token));
        if (!res) return;
        const { [lessonId]: _sent, ...sending } = get().sending;
        set({ recorded: res.done, sending });
      } catch (err) {
        if (get().session) set({ sending: { ...get().sending, [lessonId]: { state: 'gagal', message: (err as Error).message } } });
      }
    },
  };
});
