/** Rem sederhana yang disimpan di memori satu instance server (bukan batas menyeluruh). */
export function createLimiter(limits: Record<string, number>, now: () => number = Date.now, window = 10 * 60_000) {
  const hits = new Map<string, { since: number; n: number }>();
  return (who: string, action: string) => {
    if (!Object.hasOwn(limits, action)) return true;
    if (hits.size > 5000) hits.clear();
    const id = `${action} ${who}`;
    let hit = hits.get(id);
    if (!hit || now() - hit.since > window) hits.set(id, (hit = { since: now(), n: 0 }));
    return ++hit.n <= limits[action];
  };
}
