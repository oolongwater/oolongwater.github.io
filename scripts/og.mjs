// Renders the link-preview card (public/og.png, 1200x630) from the real scene: the landing view
// with the name and room labels, minus the interactive chrome. Usage: node scripts/og.mjs [url]
import puppeteer from 'puppeteer-core';

const URL = process.argv[2] ?? 'http://localhost:5173/';
const OUT = new globalThis.URL('../public/og.png', import.meta.url).pathname;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const WIDTH = 1200;
const HEIGHT = 630;
// Hides the interactive chrome and enlarges the name so it stays legible in small previews.
const CARD_CSS = `
  .hud, .cmd, .topbar__actions, .toasts { display: none !important; }
  .brand__name { font-size: 36px; }
  .brand__tag { font-size: 22px; }
`;

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-first-run', '--no-default-browser-check'] });
const page = await browser.newPage();
await page.setViewport({ width: WIDTH, height: HEIGHT, deviceScaleFactor: 1 });
// Applied before the app starts so the camera frames the building without the command box inset.
await page.evaluateOnNewDocument((css) => {
  document.addEventListener('DOMContentLoaded', () => {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.append(style);
  });
}, CARD_CSS);
await page.goto(URL, { waitUntil: 'networkidle0' });
await page.waitForFunction(() => document.querySelector('.hud__val')?.textContent === 'IDLE', { timeout: 15000 });
await new Promise((r) => setTimeout(r, 600));
await page.screenshot({ path: OUT });
await browser.close();
console.log(OUT);
