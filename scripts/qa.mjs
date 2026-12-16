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

// Screen point of a label's anchor (the projected 3D point the label is pinned to).
function labelPoint(page, name) {
  return page.evaluate((text) => {
    const button = [...document.querySelectorAll('.label')].find((b) => b.textContent === text);
    const m = new DOMMatrixReadOnly(getComputedStyle(button.parentElement).transform);
    return { x: m.m41, y: m.m42 };
  }, name);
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
  report.checks.firstContentfulPaintMs = await page.evaluate(() =>
    Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? -1),
  );
  await waitPhase(page, 'IDLE');
  await sleep(300);
  shots.push(await shot(page, 'desktop-1-landing'));
  const comms = await labelPoint(page, 'COMMS ROOM');
  await page.mouse.move(comms.x, comms.y + 45, { steps: 5 });
  report.checks.hoverCursor = await page
    .waitForFunction(() => document.getElementById('scene').classList.contains('is-hovering'), { timeout: 2000 })
    .then(
      () => true,
      () => false,
    );
  await sleep(350);
  shots.push(await shot(page, 'desktop-1b-hover-comms'));
  await page.mouse.move(5, 450);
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
  // Cmd+A (select all), Cmd+B and Space on the focused text area must not page or close the dialog.
  const pageBefore = await page.evaluate(() => document.querySelector('.dialog__page')?.textContent);
  await page.focus('.dialog__scroll');
  for (const key of ['a', 'a', 'b']) {
    await page.keyboard.down('Meta');
    await page.keyboard.press(key);
    await page.keyboard.up('Meta');
  }
  await page.keyboard.press('Space');
  report.checks.dialogKeysSafe = await page.evaluate(
    (before) => !document.querySelector('.dialog').hidden && document.querySelector('.dialog__page')?.textContent === before,
    pageBefore,
  );
  await page.click('.btn--primary');
  await page.waitForSelector('.resume.is-open');
  await sleep(300);
  report.checks.resumeFocus = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
  report.checks.cvPdf = await page.evaluate(async () => {
    const res = await fetch(document.querySelector('.resume__bar a[href$=".pdf"]').href, { method: 'HEAD' });
    return `${res.status} ${res.headers.get('content-type')}`;
  });
  report.checks.resumeLinkedinLinks = await page.evaluate(() => document.querySelectorAll('.resume a[href*="linkedin.com/in/"]').length);
  report.checks.ogImage = await page.evaluate(async () => {
    const path = new URL(document.querySelector('meta[property="og:image"]').content).pathname;
    const res = await fetch(path, { method: 'HEAD' });
    return `${path} ${res.status} ${res.headers.get('content-type')}`;
  });
  report.checks.noPhoneInPage = await page.evaluate(() => !/\+65|\b[689]\d{3}[\s-]?\d{4}\b/.test(document.body.textContent));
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
  await instruct(page, 'show me your research');
  await page.waitForSelector('.dialog:not([hidden])', { timeout: 15000 });
  await sleep(1000);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await sleep(1200);
  shots.push(await shot(page, 'desktop-10-svl-scene-graph'));
  await instruct(page, 'open the fusion vault');
  await page.waitForSelector('.dialog:not([hidden])', { timeout: 15000 });
  await sleep(1500);
  shots.push(await shot(page, 'desktop-11-fusion'));
  await instruct(page, 'show me the trophies');
  await page.waitForSelector('.dialog:not([hidden])', { timeout: 15000 });
  await sleep(1300);
  shots.push(await shot(page, 'desktop-9-trophies'));
  report.checks.persistedAchievements = await page.evaluate(() => localStorage.getItem('ewen.achievements.v1'));
  await page.keyboard.press('Escape');
  await sleep(1000);
  await page.click('.label[aria-label="Send the robot to COMMS ROOM"]');
  await page.waitForFunction(() => document.querySelector('.dialog__title')?.textContent === 'COMMS ROOM', { timeout: 15000 });
  report.checks.labelClickNavigates = true;
  await instruct(page, 'how do I contact you?');
  await page.waitForSelector('.resume.is-open', { timeout: 3000 });
  report.checks.contactOpensResume = true;
  await page.keyboard.press('Escape');
  report.checks.escapeKeepsRoomDialog = await page.evaluate(() => !document.querySelector('.dialog').hidden);

  // Regression: redirecting mid-drive (reversal near a goal) must still arrive.
  await instruct(page, 'show me your research');
  await waitPhase(page, 'DRIVING');
  await sleep(700);
  await instruct(page, 'go back to the lobby');
  await page.waitForFunction(() => document.querySelector('.dialog__title')?.textContent === 'LOBBY', { timeout: 15000 });
  report.checks.redirectMidDriveArrives = true;

  // Chaos: rapid interrupted instructions, then one that must complete cleanly.
  const places = ['research', 'fusion vault', 'drone hangar', 'comms room', 'workshop', 'nus archive', 'trophies', 'lobby'];
  for (let i = 0; i < 12; i++) {
    await instruct(page, `take me to the ${places[(i * 5) % places.length]}`);
    await sleep(200 + ((i * 397) % 1300));
  }
  await instruct(page, 'take me to the drone hangar');
  await page.waitForFunction(() => document.querySelector('.dialog__title')?.textContent === 'DSO HANGAR', { timeout: 15000 });
  report.checks.chaosThenArrives = true;

  await page.keyboard.press('Escape');
  await sleep(1000);
  await page.$eval('.label[aria-label="Send the robot to CONTACT"]', (el) => el.click());
  await page.waitForFunction(() => document.querySelector('.dialog__title')?.textContent === 'CONTACT TERMINAL', { timeout: 15000 });
  await sleep(1200);
  report.checks.contactCardLinks = await page.evaluate(() => [...document.querySelectorAll('.contact-list a')].map((a) => a.getAttribute('href')));
  shots.push(await shot(page, 'desktop-12-contact'));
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
  // Labels extend their hit box with a ::before pseudo-element; probe the real tappable area.
  report.checks.phoneLabelHitHeight = await page.evaluate(() => {
    const label = [...document.querySelectorAll('.label:not(.is-hidden):not(.is-occluded)')].find((el) => el.offsetParent);
    const r = label.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    let top = r.top;
    let bottom = r.bottom;
    while (document.elementFromPoint(cx, top - 1) === label) top--;
    while (document.elementFromPoint(cx, bottom + 1) === label) bottom++;
    return Math.round(bottom - top);
  });
  await page.tap('.dialog [data-act="close"]');
  await sleep(1200);
  const dso = await labelPoint(page, 'DSO HANGAR');
  await page.touchscreen.tap(dso.x, dso.y + 30);
  await waitPhase(page, 'PLANNING');
  report.checks.phoneFloorTapNavigates = true;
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
