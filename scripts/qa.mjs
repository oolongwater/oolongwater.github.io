// QA run: drives the real UI in headful Chrome (real GPU), saves screenshots to qa-screenshots/
// and prints a JSON report. Usage: node scripts/qa.mjs [url]   (default http://localhost:5173/)
import { mkdir } from 'node:fs/promises';
import puppeteer from 'puppeteer-core';

const URL = process.argv[2] ?? 'http://localhost:5173/';
const OUT = new globalThis.URL('../qa-screenshots/', import.meta.url).pathname;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const DESKTOP = { width: 1440, height: 900, deviceScaleFactor: 1 };
const PHONE = { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const report = { url: URL, errors: [], checks: {} };

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: false,
  defaultViewport: null,
  args: [
    '--window-size=1480,1000',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--disable-background-timer-throttling',
  ],
});

function watch(page, label) {
  page.on('pageerror', (e) => report.errors.push(`${label} pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') report.errors.push(`${label} console: ${m.text()}`);
  });
}

async function open(viewport, { reducedMotion = false, init } = {}) {
  const page = await browser.newPage();
  watch(page, `${viewport.width}x${viewport.height}`);
  await page.setViewport(viewport);
  if (reducedMotion) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  if (init) await page.evaluateOnNewDocument(init);
  await page.goto(URL, { waitUntil: 'networkidle0' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle0' });
  return page;
}

const phase = (page) => page.evaluate(() => document.querySelector('.hud__val')?.textContent ?? '');
const waitPhase = (page, value) =>
  page.waitForFunction((v) => document.querySelector('.hud__val')?.textContent === v, { timeout: 15000 }, value);
const uiReady = (page) => page.waitForFunction(() => document.querySelector('.cmd')?.style.visibility === 'visible', { timeout: 10000 });

async function instruct(page, text) {
  await page.click('#cmd-input');
  await page.keyboard.type(text, { delay: 18 });
  await page.keyboard.press('Enter');
}

async function shot(page, name) {
  await page.screenshot({ path: `${OUT}${name}.png` });
  return `${OUT}${name}.png`;
}

function measureFps(page, seconds) {
  return page.evaluate(
    (ms) =>
      new Promise((resolve) => {
        let frames = 0;
        const t0 = performance.now();
        const step = () => {
          frames++;
          if (performance.now() - t0 < ms) requestAnimationFrame(step);
          else resolve(frames / ((performance.now() - t0) / 1000));
        };
        requestAnimationFrame(step);
      }),
    seconds * 1000,
  );
}

await mkdir(OUT, { recursive: true });
const shots = [];

// Desktop: landing, mid-navigation, arrival with dialog + toast, resume overlay, FPS.
{
  const page = await open(DESKTOP);
  shots.push(await shot(page, 'desktop-0-intro'));
  await uiReady(page);
  report.checks.uiReadyMs = await page.evaluate(() => Math.round(performance.now()));
  await waitPhase(page, 'IDLE');
  await sleep(300);
  shots.push(await shot(page, 'desktop-1-landing'));
  await waitPhase(page, 'IDLE');
  await instruct(page, 'take me to the drone hangar');
  await waitPhase(page, 'PLANNING');
  await sleep(350);
  shots.push(await shot(page, 'desktop-2a-planning'));
  await waitPhase(page, 'DRIVING');
  await sleep(650);
  shots.push(await shot(page, 'desktop-2-navigating'));
  await page.waitForSelector('.dialog:not([hidden])', { timeout: 15000 });
  await sleep(1400);
  report.checks.toastVisible = await page.evaluate(() => document.querySelectorAll('.toast').length);
  shots.push(await shot(page, 'desktop-3-arrived-dialog'));
  await page.click('.btn--primary');
  await page.waitForSelector('.resume.is-open');
  await sleep(300);
  report.checks.resumeFocus = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
  shots.push(await shot(page, 'desktop-4-resume'));
  await page.keyboard.press('Escape');
  report.checks.resumeClosedByEsc = await page.evaluate(() => !document.querySelector('.resume.is-open'));

  report.checks.gpu = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
  });
  await instruct(page, 'what have you built?');
  report.checks.fpsDuringNavigation = Math.round(await measureFps(page, 5));
  await page.waitForSelector('.dialog:not([hidden])', { timeout: 15000 });
  await sleep(1200);
  shots.push(await shot(page, 'desktop-5-workshop'));
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await sleep(900);
  shots.push(await shot(page, 'desktop-6-workshop-page2'));
  await instruct(page, 'where did you study?');
  await page.waitForSelector('.dialog:not([hidden])', { timeout: 15000 });
  await sleep(1000);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await sleep(700);
  shots.push(await shot(page, 'desktop-7-archive-skills'));
  await instruct(page, 'sing me a song');
  await sleep(400);
  shots.push(await shot(page, 'desktop-8-unknown'));
  report.checks.unknownHint = await page.evaluate(() => document.querySelector('.cmd__status')?.textContent);
  await instruct(page, 'show me the trophies');
  await page.waitForSelector('.dialog:not([hidden])', { timeout: 15000 });
  await sleep(1300);
  shots.push(await shot(page, 'desktop-9-trophies'));
  report.checks.persistedAchievements = await page.evaluate(() => localStorage.getItem('ewen.achievements.v1'));
  await page.close();
}

// Phone: landing and a dialog as a bottom sheet.
{
  const page = await open(PHONE);
  await uiReady(page);
  await sleep(500);
  shots.push(await shot(page, 'phone-1-landing'));
  await waitPhase(page, 'IDLE');
  await instruct(page, 'show me your research');
  await page.waitForSelector('.dialog:not([hidden])', { timeout: 15000 });
  await sleep(1500);
  shots.push(await shot(page, 'phone-2-dialog'));
  report.checks.phoneTapTargets = await page.evaluate(() =>
    [...document.querySelectorAll('button, a')]
      .filter((el) => el.offsetParent !== null)
      .map((el) => {
        const r = el.getBoundingClientRect();
        return { text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24), w: Math.round(r.width), h: Math.round(r.height) };
      })
      .filter((t) => t.h < 44 || t.w < 44),
  );
  await page.close();
}

// Reduced motion: no intro animation, camera cuts, instant typewriter.
{
  const page = await open(DESKTOP, { reducedMotion: true });
  await sleep(400);
  report.checks.reducedMotionUiImmediately = await page.evaluate(() => document.querySelector('.cmd')?.style.visibility === 'visible');
  await instruct(page, 'take me to the comms room');
  await page.waitForSelector('.dialog:not([hidden])', { timeout: 15000 });
  report.checks.reducedMotionTypewriterInstant = await page.evaluate(() => document.querySelector('.tw-hidden')?.textContent === '');
  shots.push(await shot(page, 'check-reduced-motion'));
  await page.close();
}

// No WebGL: the resume becomes the page.
{
  const page = await open(DESKTOP, {
    init: () => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type === 'webgl2' || type === 'webgl' ? null : original.call(this, type, ...args);
      };
    },
  });
  await sleep(400);
  report.checks.noWebglResumePage = await page.evaluate(() => !!document.querySelector('.resume.is-open.resume--page'));
  shots.push(await shot(page, 'check-no-webgl'));
  await page.close();
}

// Audio blocked: AudioContext throws; sound toggle and navigation must keep working.
{
  const page = await open(DESKTOP, {
    init: () => {
      window.AudioContext = function () {
        throw new Error('audio blocked by policy');
      };
    },
  });
  await uiReady(page);
  await page.click('.topbar__actions .btn:not(.btn--primary)');
  report.checks.audioBlockedToggle = await page.evaluate(() => document.querySelector('.topbar__actions .btn:not(.btn--primary)').getAttribute('aria-pressed'));
  await waitPhase(page, 'IDLE').catch(() => undefined);
  await instruct(page, 'take me to the fusion vault');
  await page.waitForSelector('.dialog:not([hidden])', { timeout: 15000 });
  report.checks.audioBlockedNavigationOk = (await phase(page)) !== '';
  await page.close();
}

report.shots = shots;
console.log(JSON.stringify(report, null, 2));
await browser.close();
