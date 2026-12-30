import { useMemo, useEffect, useRef, type KeyboardEvent } from 'react';
import { BOARDS } from '../sim/boards';
import { useShallow } from 'zustand/react/shallow';
import { useBoard, useCode, useStore } from '../store';
import { ScreenView } from './ScreenView';
import { SerialInput, VirtualDevices } from './Virtual';

const TOKEN = /(#[^\n]*|\/\/.*|\/\*[\s\S]*?(?:\*\/|$))|("(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?)|\b(void|int|long|float|double|bool|boolean|byte|char|String|unsigned|const|static|Servo|LiquidCrystal_I2C|DHT|Adafruit_SSD1306|IRrecv|IRsend|decode_results|MPU6050|PROGMEM|struct|class|enum|typedef|public|private|this|true|false|volatile|BluetoothSerial|WebServer|ESP8266WebServer|if|else|for|while|do|switch|case|default|break|continue|return)\b|\b(pinMode|digitalWrite|digitalRead|analogRead|analogWrite|delay|delayMicroseconds|millis|micros|tone|noTone|pulseIn|isnan|IrReceiver|IrSender|attachInterrupt|detachInterrupt|digitalPinToInterrupt|RISING|FALLING|CHANGE|WiFi|ledcAttach|ledcSetup|ledcAttachPin|ledcWrite|ledcWriteTone|dacWrite|touchRead|DHT11|DHT22|map|constrain|random|Serial|HIGH|LOW|INPUT|OUTPUT|INPUT_PULLUP|A1[0-5]|A[0-9]|D[0-8]|P[ABC]1[0-5]|P[ABC][0-9]|LED_BUILTIN|setup|loop)\b|\b(\d+(?:\.\d+)?)\b/g;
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

// bagian yang berubah selama program berjalan dipisah, supaya editornya tidak ikut digambar ulang
function Clock() {
  const text = useStore((s) => (s.running ? `Berjalan ${s.live.seconds} dtk` : 'Belum berjalan'));
  return <span className="muted">{text}</span>;
}
function Screens() {
  const screens = useStore((s) => (s.running ? s.live.screens : null));
  if (!screens?.size) return null;
  return (
    <div className="screens">
      {[...screens].map(([id, screen]) => <ScreenView key={id} screen={screen} />)}
    </div>
  );
}
function Serial() {
  const serial = useStore((s) => s.live.serial);
  const box = useRef<HTMLPreElement>(null);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [serial]);
  return <pre className="serial" ref={box}>{serial || 'Keluaran Serial.println() muncul di sini.'}</pre>;
}

export function CodePanel() {
  const code = useCode();
  const { setCode, codeError, running } = useStore(useShallow((s) => ({ setCode: s.setCode, codeError: s.codeError, running: s.running })));
  const painted = useMemo(() => highlight(code), [code]);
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
        <Clock />
      </header>
      <Screens />
      <div className="editor">
        <div className="scroll">
          <div className="gutter" aria-hidden="true">
            {code.split('\n').map((_, i) => <div key={i} className={codeError?.line === i + 1 ? 'err' : ''}>{i + 1}</div>)}
          </div>
          <div className="stack">
            <pre aria-hidden="true" dangerouslySetInnerHTML={{ __html: painted }} />
            <textarea ref={area} value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={onKey}
              spellCheck={false} autoCapitalize="off" autoCorrect="off" wrap="off" aria-label="Editor sketch Arduino" />
          </div>
        </div>
      </div>
      {codeError && <p className="code-error" role="alert">{codeError.line ? `Baris ${codeError.line}: ` : ''}{codeError.message}</p>}
      {running && <p className="muted note">Perubahan kode berlaku setelah Berhenti lalu Jalankan lagi.</p>}
      <h3>Serial Monitor</h3>
      <Serial />
      <SerialInput />
      <VirtualDevices />
    </section>
  );
}
