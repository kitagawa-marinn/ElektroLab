// Perangkat di luar rangkaian: masukan Serial, kaki sentuh, HP Bluetooth, dan browser.
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useStore } from '../store';

function Send({ label, placeholder, onSend }: { label: string; placeholder: string; onSend(text: string): void }) {
  const [text, setText] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSend(text);
    setText('');
  };
  return (
    <form className="send" onSubmit={submit}>
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label={label} autoCapitalize="off" maxLength={200} />
      <button>Kirim</button>
    </form>
  );
}

export function SerialInput() {
  const shown = useStore((s) => s.running && !!s.live.virtual?.serialInput);
  const sendInput = useStore((s) => s.sendInput);
  if (!shown) return null;
  return <Send label="Kirim ke Serial" placeholder="Ketik untuk Serial.read()" onSend={(t) => sendInput('serial', t)} />;
}

function Touch() {
  const pins = useStore((s) => s.live.virtual?.touch);
  const touchPin = useStore((s) => s.touchPin);
  if (!pins?.length) return null;
  return (
    <div className="touch">
      {pins.map((p) => (
        <button key={p.pin} aria-pressed={p.on} onClick={() => touchPin(p.pin, !p.on)}>
          {p.on ? 'Lepas' : 'Sentuh'} {p.label}
        </button>
      ))}
    </div>
  );
}

function Phone() {
  const bt = useStore((s) => s.live.virtual?.bluetooth);
  const sendInput = useStore((s) => s.sendInput);
  const box = useRef<HTMLPreElement>(null);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [bt?.log]);
  if (!bt) return null;
  return (
    <>
      <h3>HP virtual, tersambung ke “{bt.name}”</h3>
      <pre className="serial" ref={box}>{bt.log || 'Balasan dari SerialBT muncul di sini.'}</pre>
      <Send label="Kirim lewat Bluetooth" placeholder="Perintah dari HP" onSend={(t) => sendInput('bt', t)} />
    </>
  );
}

// Halaman buatan siswa tampil di bingkai terisolasi. Hanya skrip kecil ini yang boleh jalan di dalamnya:
// ia meneruskan klik tautan, tombol, dan form ke papan virtual.
const BRIDGE = `
const go = (url, method) => parent.postMessage({ elektrolab: url, method }, '*');
addEventListener('click', (e) => {
  const el = e.target.closest && e.target.closest('a[href], [onclick]');
  if (!el) return;
  const jump = (el.getAttribute('onclick') || '').match(/location(?:\\.href)?\\s*=\\s*['"]([^'"]*)['"]/);
  const url = jump ? jump[1] : el.getAttribute('href');
  if (url === null) return;
  e.preventDefault();
  if (url[0] !== '#') go(url, 1);
});
addEventListener('submit', (e) => {
  e.preventDefault();
  const data = new URLSearchParams(new FormData(e.target, e.submitter)).toString();
  const action = (e.target.getAttribute('action') || '').split('?')[0];
  go(action + '?' + data, (e.target.getAttribute('method') || '').toLowerCase() === 'post' ? 3 : 1);
});`;

const REFRESH = /<meta[^>]+http-equiv\s*=\s*["']?refresh["']?[^>]*>/gi;

function page(body: string, type: string) {
  const nonce = Math.random().toString(36).slice(2);
  const content = type.includes('html') ? body.replace(REFRESH, '')
    : `<pre>${body.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>`;
  return `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'nonce-${nonce}'; form-action 'none'">`
    + `<meta name="viewport" content="width=device-width, initial-scale=1"><style>body{font-family:sans-serif;margin:8px}</style><script nonce="${nonce}">${BRIDGE}</script>${content}`;
}

function Browser() {
  const web = useStore((s) => s.live.virtual?.web);
  const browse = useStore((s) => s.browse);
  const [path, setPath] = useState('/');
  const frame = useRef<HTMLIFrameElement>(null);
  const response = web?.response;
  const html = useMemo(() => (response ? page(response.body, response.type) : ''), [response?.body, response?.type]);

  useEffect(() => {
    if (response) setPath(response.path);
  }, [response?.path]);

  useEffect(() => {
    const receive = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || typeof e.data?.elektrolab !== 'string') return;
      let url: string = e.data.elektrolab;
      if (url === '' || url[0] === '?') url = (response?.path ?? '/') + url;
      browse(url, e.data.method === 3 ? 3 : 1);
    };
    addEventListener('message', receive);
    return () => removeEventListener('message', receive);
  }, [browse, response?.path]);

  // halaman dengan <meta http-equiv="refresh" content="2"> diminta ulang berkala
  useEffect(() => {
    const seconds = Number(response?.body.match(REFRESH)?.[0].match(/content\s*=\s*["']?\s*(\d+)/i)?.[1]);
    if (!response || !(seconds >= 0)) return;
    const timer = setTimeout(() => browse(response.path), Math.max(1, seconds) * 1000);
    return () => clearTimeout(timer);
  }, [response, browse]);

  if (!web) return null;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    browse(path);
  };
  return (
    <>
      <h3>Browser virtual</h3>
      {!web.address ? <p className="muted note">Menunggu papan tersambung ke WiFi.</p> : (
        <>
          <form className="send address" onSubmit={submit}>
            <span>{web.address}</span>
            <input value={path} onChange={(e) => setPath(e.target.value)} aria-label="Alamat halaman" autoCapitalize="off" />
            <button>Buka</button>
          </form>
          {response ? <iframe ref={frame} title="Halaman dari papan" sandbox="allow-scripts allow-forms" srcDoc={html} />
            : <p className="muted note">{web.loading ? 'Memuat…' : 'Tekan Buka untuk memuat halaman.'}</p>}
          {response && response.status >= 400 && <p className="muted note">Papan menjawab dengan kode {response.status}.</p>}
        </>
      )}
    </>
  );
}

export function VirtualDevices() {
  const running = useStore((s) => s.running);
  if (!running) return null;
  return (
    <div className="devices">
      <Touch />
      <Phone />
      <Browser />
    </div>
  );
}
