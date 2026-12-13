import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** `npm run dev`: /api/kelas dijalankan dengan penyimpanan di memori (data hilang saat server dimatikan). */
const devApi = (): Plugin => ({
  name: 'dev-api',
  configureServer(server) {
    let ready: Promise<(req: Request) => Promise<Response>> | undefined;
    const load = async () => {
      const [{ createApi }, { MemoryStore }, { handleRequest, IP_LIMITS }, { createLimiter }] = await Promise.all(
        ['/server/core.ts', '/server/store.ts', '/server/http.ts', '/server/limiter.ts'].map((p) => server.ssrLoadModule(p)),
      );
      const api = createApi(new MemoryStore());
      const limiter = createLimiter(IP_LIMITS);
      return (req: Request) => handleRequest(req, api, limiter);
    };
    server.middlewares.use('/api/kelas', (req, res, next) => {
      const chunks: Buffer[] = [];
      let size = 0;
      req.on('data', (c: Buffer) => { if ((size += c.length) <= 200_000) chunks.push(c); });
      req.on('end', async () => {
        try {
          const handle = await (ready ??= load());
          const headers = Object.entries(req.headers).filter((h): h is [string, string] => typeof h[1] === 'string');
          const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : Buffer.concat(chunks).toString();
          const out = await handle(new Request('http://localhost/api/kelas', { method: req.method, headers, body }));
          res.writeHead(out.status, Object.fromEntries(out.headers));
          res.end(await out.text());
        } catch (err) {
          next(err);
        }
      });
    });
  },
});

// `npm run build` menghasilkan satu dist/index.html yang bisa dibuka langsung.
export default defineConfig({
  plugins: [react(), viteSingleFile(), devApi()],
  build: { chunkSizeWarningLimit: 2000 },
});
