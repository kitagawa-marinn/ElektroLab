// Bagian "nirkabel" papan virtual: masukan teks (Serial/Bluetooth), WiFi, dan web server.

/** perintah baca yang sama untuk Serial dan Bluetooth; `queue` berisi byte yang belum dibaca */
export function readStream(method: string, queue: number[], args: number[]): number | string {
  const text = (n: number) => String.fromCharCode(...queue.splice(0, n));
  switch (method) {
    case 'available': return queue.length;
    case 'read': return queue.shift() ?? -1;
    case 'peek': return queue[0] ?? -1;
    case 'readString': return text(queue.length);
    case 'readStringUntil': {
      const at = queue.indexOf(args[0]);
      const out = text(at < 0 ? queue.length : at);
      if (at >= 0) queue.shift();
      return out;
    }
    case 'parseInt': case 'parseFloat': {
      const all = String.fromCharCode(...queue);
      const found = all.match(method === 'parseInt' ? /-?\d+/ : /-?\d+(\.\d+)?/);
      if (!found) { queue.length = 0; return 0; }
      queue.splice(0, found.index! + found[0].length);
      return Number(found[0]);
    }
    default: return 0; // flush, setTimeout
  }
}

export interface WebRequest { method: number; path: string; args: Record<string, string> }
export interface WebResponse { status: number; type: string; body: string; path: string }

/** "/led?v=1" -> jalur dan isiannya */
export function parseUrl(url: string, method = 1): WebRequest {
  const [path, query = ''] = url.replace(/^https?:\/\/[^/]*/, '').split('?');
  return { method, path: path.startsWith('/') ? path : `/${path}`, args: Object.fromEntries(new URLSearchParams(query)) };
}

export const DEVICE_IP = '192.168.1.50';
export const AP_IP = '192.168.4.1';
const CONNECT_US = 1_500_000;

export class Wifi {
  private since: number | null = null;
  ssid = '';
  ap: string | null = null;
  server: { port: number; redirects: number } | null = null;
  request: WebRequest | null = null;
  requestedAt = 0;
  response: WebResponse | null = null;

  begin(ssid: string, now: number) {
    this.ssid = ssid;
    this.since = now;
  }

  disconnect() {
    this.since = null;
  }

  connected(now: number) {
    return this.since !== null && now - this.since >= CONNECT_US;
  }

  address(now: number) {
    return this.connected(now) ? DEVICE_IP : this.ap !== null ? AP_IP : null;
  }

  open(url: string, now: number, method = 1) {
    this.request = parseUrl(url, method);
    this.requestedAt = now;
    this.server!.redirects = 0;
  }

  reply(status: number, type: string, body: string, location: string | null, now: number) {
    const path = this.request?.path ?? '/';
    this.request = null;
    // pengalihan (server.sendHeader("Location", "/")) diikuti seperti oleh browser
    if (location && status >= 300 && status < 400 && this.server && this.server.redirects < 3) {
      this.server.redirects++;
      this.request = parseUrl(location);
      this.requestedAt = now;
      return;
    }
    this.response = { status, type, body: body.slice(0, 20_000), path };
  }
}
