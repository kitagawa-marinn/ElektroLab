// Sesi masuk yang tersimpan di browser ini. Modul kecil tanpa dependensi.
export interface Session { role: 'guru' | 'siswa'; token: string; code: string; name: string; className: string; key?: string }

const KEY = 'elektrolab-akun';

export function readSession(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Session | null;
    return s && typeof s.token === 'string' ? s : null;
  } catch {
    return null;
  }
}

export function writeSession(s: Session | null) {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch { /* penyimpanan diblokir: sesi hanya bertahan selama halaman terbuka */ }
}

/** Tiap siswa punya ruang kerja sendiri, penting untuk komputer lab yang dipakai bergantian. */
export const profileOf = (s: Session | null) => (s?.role === 'siswa' ? `${s.code}:${s.key}` : '');
