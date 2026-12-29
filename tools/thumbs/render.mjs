// node tools/thumbs/render.mjs   (butuh playwright dengan Chromium)
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const out = new URL('../../src/ui/thumbs/', import.meta.url);
mkdirSync(out, { recursive: true });

const ids = ['wire', 'resistor', 'led', 'rgb', 'button', 'switch', 'pot', 'buzzer', 'ldr', 'capacitor', 'diode', 'transistor', 'pnp', 'mosfet', 'inductor',
  'battery', 'motor', 'relay', 'servo', 'lcd', 'oled', 'ultrasonic', 'dht', 'pir', 'gas', 'soil', 'lm35', 'dht22', 'ir', 'flame', 'sound', 'water', 'magnet',
  'gearmotor', 'l298n', 'irrecv', 'irtx', 'color', 'mpu6050', 'lcd2004', 'touch', 'line', 'vibration', 'rain', 'joystick', 'uno', 'nano', 'mega', 'leonardo', 'attiny85', 'd1mini', 'bluepill', 'esp32', 'esp32c3', 'nodemcu', 'pico', 'breadboard'];
const only = process.argv.slice(2);

const server = await createServer({ logLevel: 'error' });
await server.listen(5199);
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 200, height: 168 } });
page.on('pageerror', (e) => console.error(e.message));
for (const id of only.length ? only : ids) {
  await page.goto(`http://localhost:5199/tools/thumbs/index.html?id=${id}`);
  await page.waitForFunction(() => document.title.startsWith('data:image/webp'), null, { timeout: 60000 });
  writeFileSync(new URL(`${id}.webp`, out), Buffer.from((await page.title()).split(',')[1], 'base64'));
  console.log(id);
}
await browser.close();
await server.close();
