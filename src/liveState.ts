// Menjaga keadaan simulasi yang tidak berubah tetap objek yang sama, supaya layar tidak digambar ulang percuma.
import type { Screen } from './arduino/display';
import type { Reading } from './sim/circuit';
import type { Live } from './store';
import { textKey } from './ui/drawScreen';

const near = (a = 0, b = 0, slack = 0) => a === b || Math.abs(a - b) < slack;
const sameReading = (a: Reading, b: Reading) =>
  near(a.v, b.v, 0.005) && near(a.i, b.i, 2e-5) && near(a.peak, b.peak, 2e-5) && near(a.ib, b.ib, 2e-6)
  && (a.channels?.every((c, k) => near(c, b.channels?.[k], 2e-5)) ?? !b.channels);
const sameScreen = (a: Screen, b: Screen) => a.pixels === b.pixels && a.backlight === b.backlight && textKey(a) === textKey(b);

function keepMap<V>(prev: ReadonlyMap<string, V>, next: ReadonlyMap<string, V>, same: (a: V, b: V) => boolean) {
  let changed = prev.size !== next.size;
  const out = new Map<string, V>();
  next.forEach((value, id) => {
    const old = prev.get(id);
    if (old !== undefined && same(old, value)) out.set(id, old);
    else { changed = true; out.set(id, value); }
  });
  return changed ? out : (prev as Map<string, V>);
}
const keepSet = (prev: ReadonlySet<string>, next: ReadonlySet<string>) =>
  prev.size === next.size && [...next].every((x) => prev.has(x)) ? prev : next;

/** `null` bila tidak ada yang berubah. `probe`: titik yang sedang diukur dengan kursor. */
export function mergeLive(prev: Live, next: Live, probe: string | null): Live | null {
  const out: Live = {
    ...next,
    readings: keepMap(prev.readings, next.readings, sameReading),
    burned: keepSet(prev.burned, next.burned),
    powered: keepSet(prev.powered, next.powered),
    engaged: keepSet(prev.engaged, next.engaged),
    angles: keepMap(prev.angles, next.angles, (a, b) => near(a, b, 0.5)),
    screens: keepMap(prev.screens, next.screens, sameScreen),
    virtual: JSON.stringify(prev.virtual) === JSON.stringify(next.virtual) ? prev.virtual : next.virtual,
    warnings: prev.warnings.join('\n') === next.warnings.join('\n') ? prev.warnings : next.warnings,
  };
  const changed = (Object.keys(out) as (keyof Live)[]).some((k) => k !== 'volt' && out[k] !== prev[k])
    || (probe !== null && !near(prev.volt(probe), next.volt(probe), 0.005));
  return changed ? out : null;
}
