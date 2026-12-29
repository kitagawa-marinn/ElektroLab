import { useEffect, useRef } from 'react';
import type { Screen } from '../arduino/display';
import { drawScreen, screenSize, textKey } from './drawScreen';

/** Salinan isi layar dalam ukuran besar, supaya teks dan animasinya mudah dibaca. */
export function ScreenView({ screen, powered = true }: { screen: Screen; powered?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const kind = screen.pixels ? 'oled' : screen.lines.length > 2 ? 'lcd2004' : 'lcd';
  const key = textKey(screen);
  useEffect(() => {
    if (canvas.current) drawScreen(canvas.current, kind, screen, powered);
  }, [kind, key, screen.pixels, powered]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <canvas ref={canvas} {...screenSize(kind)} className="screen-view" role="img"
      aria-label={kind === 'oled' ? 'Isi layar OLED' : `Isi layar LCD: ${screen.lines.join(' / ').replace(/[\u0000-\u0007]/g, '*')}`} />
  );
}
