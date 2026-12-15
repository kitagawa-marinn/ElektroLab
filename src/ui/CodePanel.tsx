import { useRef, type KeyboardEvent } from 'react';
import { BOARDS } from '../sim/boards';
import { useBoard, useCode, useStore } from '../store';
import { ScreenView } from './ScreenView';

const TOKEN = /(#[^\n]*|\/\/.*|\/\*[\s\S]*?(?:\*\/|$))|("(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?)|\b(void|int|long|float|double|bool|boolean|byte|char|String|unsigned|const|static|Servo|LiquidCrystal_I2C|DHT|Adafruit_SSD1306|PROGMEM|if|else|for|while|do|switch|case|default|break|continue|return)\b|\b(pinMode|digitalWrite|digitalRead|analogRead|analogWrite|delay|delayMicroseconds|millis|micros|tone|noTone|pulseIn|isnan|DHT11|DHT22|map|constrain|random|Serial|HIGH|LOW|INPUT|OUTPUT|INPUT_PULLUP|A[0-7]|LED_BUILTIN|setup|loop)\b|\b(\d+(?:\.\d+)?)\b/g;
const KINDS = ['c', 's', 'k', 'f', 'n'];

function highlight(code: string) {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  let out = '', last = 0;
  for (const m of code.matchAll(TOKEN)) {
    const kind = KINDS[m.slice(1).findIndex((g) => g !== undefined)];
    out += esc(code.slice(last, m.index)) + `<span class="t-${kind}">${esc(m[0])}</span>`;
    last = m.index + m[0].length;
  }
  return out + esc(code.slice(last)) + '\n';
}

export function CodePanel() {
  const code = useCode();
  const { setCode, codeError, running, live } = useStore();
  const board = useBoard();
  const area = useRef<HTMLTextAreaElement>(null);

  const insert = (text: string) => {
    const el = area.current!;
    const { selectionStart: a, selectionEnd: b } = el;
    setCode(code.slice(0, a) + text + code.slice(b));
    requestAnimationFrame(() => el.setSelectionRange(a + text.length, a + text.length));
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); insert('  '); }
    if (e.key === 'Enter') {
      e.preventDefault();
      const before = code.slice(0, e.currentTarget.selectionStart).split('\n').pop()!;
      insert('\n' + before.match(/^\s*/)![0] + (before.trimEnd().endsWith('{') ? '  ' : ''));
    }
    if (e.key === 'Escape') e.currentTarget.blur();
  };

  return (
    <section className="panel code" aria-label="Kode Arduino">
      <header>
        <h2>{board === 'uno' ? 'Kode Arduino' : `Kode ${BOARDS[board].short}`}</h2>
        <span className="muted">{running ? `Berjalan ${live.seconds.toFixed(0)} dtk` : 'Belum berjalan'}</span>
      </header>
      {running && live.screens.size > 0 && (
        <div className="screens">
          {[...live.screens].map(([id, screen]) => <ScreenView key={id} screen={screen} />)}
        </div>
      )}
      <div className="editor">
        <div className="scroll">
          <div className="gutter" aria-hidden="true">
            {code.split('\n').map((_, i) => <div key={i} className={codeError?.line === i + 1 ? 'err' : ''}>{i + 1}</div>)}
          </div>
          <div className="stack">
            <pre aria-hidden="true" dangerouslySetInnerHTML={{ __html: highlight(code) }} />
            <textarea ref={area} value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={onKey}
              spellCheck={false} autoCapitalize="off" autoCorrect="off" wrap="off" aria-label="Editor sketch Arduino" />
          </div>
        </div>
      </div>
      {codeError && <p className="code-error" role="alert">{codeError.line ? `Baris ${codeError.line}: ` : ''}{codeError.message}</p>}
      {running && <p className="muted note">Perubahan kode berlaku setelah Berhenti lalu Jalankan lagi.</p>}
      <h3>Serial Monitor</h3>
      <pre className="serial" ref={(el) => { if (el) el.scrollTop = el.scrollHeight; }}>{live.serial || 'Keluaran Serial.println() muncul di sini.'}</pre>
    </section>
  );
}
