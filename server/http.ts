// Lapisan HTTP yang dipakai bersama oleh Vercel Function dan server pengembangan.
import type { createApi } from './core.js';
import type { createLimiter } from './limiter.js';

const MAX_BODY = 250_000;

/** Batas per alamat IP per 10 menit. Longgar karena satu sekolah bisa memakai satu IP yang sama. */
export const IP_LIMITS = { createClass: 5, register: 160, loginStudent: 200, loginTeacher: 30, resetPassword: 10, newRecovery: 10, resetPin: 100, me: 300, submit: 200, roster: 40 };

const json = (body: object, status: number) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

export async function handleRequest(request: Request, api: ReturnType<typeof createApi>, limiter: ReturnType<typeof createLimiter>) {
  if (request.method !== 'POST') return json({ error: 'Metode tidak didukung.' }, 405);
  if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'Format tidak didukung.' }, 415);
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) return json({ error: 'Data terlalu besar.' }, 413);
  const raw = await request.text();
  if (raw.length > MAX_BODY) return json({ error: 'Data terlalu besar.' }, 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'Data bukan JSON.' }, 400);
  }
  const ip = request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0] ?? '?';
  const action = String((body as { action?: unknown } | null)?.action ?? '');
  if (!limiter(ip, action)) return json({ error: 'Terlalu banyak permintaan dari jaringan ini. Coba lagi beberapa menit lagi.' }, 429);
  const token = request.headers.get('authorization')?.replace(/^Bearer /, '');
  const res = await api(body, token);
  return json(res.body, res.status);
}
