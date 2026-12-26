// Edge cases: time running out, hidden tab, blocked storage, phone held sideways, refused show.  node tests/edge.cjs
const { chromium, devices } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');
const root = path.join(__dirname, '..');
require('fs').mkdirSync(path.join(__dirname, 'screens'), { recursive: true });
const PORT = 8123, base = `http://localhost:${PORT}/`;
const READ = () => { try { localStorage.setItem('kikvsgrip.notice', '2'); } catch { /* blocked */ } }; // has already read the word about cookies
const ok = (c, m) => { if (!c) throw new Error(m); console.log('ok', m); };
(async () => {
  // the first day whose show opens with this game
  const read = (f) => JSON.parse(require('fs').readFileSync(path.join(root, 'data', f)));
  const { buildShow } = await import(path.join(root, 'js/show.js'));
  const opensWith = (family) => [...Array(60).keys()].map((i) => new Date(Date.UTC(2026, 11, 23 + i)).toISOString().slice(0, 10))
    .find((d) => buildShow(d, read('countries.json').countries, read('excluded.json'), read('players.json')).rounds[0].family === family);
  const server = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: root, stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 700));
  const b = await chromium.launch();
  try {
    const phone = { ...devices['iPhone 13'], defaultBrowserType: undefined };
    await Promise.all([
    // every question left unanswered: the show still ends, with 0
    async () => {
      const c = await b.newContext(phone), p = await c.newPage();
      await p.addInitScript(READ);
      const errors = [];
      p.on('pageerror', (e) => errors.push(e.message));
      await p.clock.install({ time: new Date('2026-12-26T12:00:00Z') });
      await p.goto(base);
      await p.locator('.home .main-button').tap();
      for (let r = 0; r < 3; r++) {
        await p.locator('.intro .main-button').tap();
        for (;;) {
          await p.waitForSelector('.game:not(.answered) .net:not(.loading)');
          for (let t = 0; t < 9 && !(await p.locator('.answered').count()); t++) { await p.clock.fastForward(6000); await p.clock.runFor(50); }
          ok(/Time’s up/.test(await p.locator('.react').textContent()), `round ${r + 1}: time runs out`);
          await p.locator('.react .main-button').tap();
          if (await p.locator('.intro, .results').count()) break;
        }
      }
      ok((await p.locator('.score').textContent()).startsWith('0'), 'unanswered show scores 0');
      // at midnight UTC the results page offers the new show
      await p.clock.fastForward(12 * 3600 * 1000); await p.clock.runFor(2000);
      ok(/A new show is ready/.test(await p.locator('.next-show').textContent()), 'new show offered after midnight UTC');
      ok(!errors.length, 'no script error ' + errors.join());
      await c.close();
    },
    // hidden tab: the clock stops
    async () => {
      const c = await b.newContext(phone), p = await c.newPage();
      await p.addInitScript(READ);
      await p.goto(base + `?date=${opensWith('equation')}`);
      await p.locator('.home .main-button').tap(); await p.locator('.intro .main-button').tap();
      await p.waitForSelector('.net:not(.loading)');
      const hide = (v) => p.evaluate((x) => { Object.defineProperty(document, 'hidden', { value: x, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, v);
      const width = () => p.evaluate(() => document.querySelector('.timer i').style.transform);
      await p.waitForTimeout(300); await hide(true);
      const w = await width(); await p.waitForTimeout(700);
      ok(w === (await width()), 'clock stops in a hidden tab');
      await hide(false); await p.waitForTimeout(300);
      ok(w !== (await width()), 'clock starts again');
      await c.close();
    },
    // storage blocked
    async () => {
      const c = await b.newContext(phone), p = await c.newPage();
      await p.addInitScript(READ);
      await p.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }));
      await p.goto(base); await p.locator('.cookies .main-button').tap();
      await p.locator('.looks button').nth(1).tap();
      ok((await p.evaluate(() => document.documentElement.dataset.theme)) === 'night', 'look can change when storage is blocked');
      await p.locator('.home .main-button').tap(); await p.waitForSelector('.intro');
      ok(true, 'playable when storage is blocked');
      await c.close();
    },
    // first launch: one word about what is saved, on every screen
    ...Object.entries({
      phone, small: { viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
      sideways: { ...phone, viewport: { width: 750, height: 342 } }, tablet: { ...devices['iPad (gen 7)'], defaultBrowserType: undefined }, computer: { viewport: { width: 1366, height: 768 } },
    }).map(([name, screen], i) => async () => {
      const c = await b.newContext(screen), p = await c.newPage(), errors = [];
      p.on('pageerror', (e) => errors.push(e.message));
      const box = p.locator('.cookies'), press = (l) => (name === 'computer' ? l.click() : l.tap());
      await p.goto(base); await box.waitFor(); await p.evaluate(() => document.fonts.ready);
      ok(!(await p.evaluate(() => localStorage.length + document.cookie.length)), `${name}: nothing saved before the word about it`);
      ok(!/account/.test(await box.innerText()), `${name}: no word about accounts while they are off`);
      await p.goto(base + '?accounts'); await box.waitFor(); // the longest version
      ok(/account/.test(await box.innerText()), `${name}: the sign-in cookie is said`);
      ok(await box.evaluate((el) => { const r = el.getBoundingClientRect(), g = el.querySelector('button').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && el.scrollWidth <= el.clientWidth && g.height >= 44 && g.bottom <= innerHeight; }), `${name}: all on the screen, button included`);
      await p.waitForTimeout(200);
      await p.screenshot({ path: path.join(__dirname, 'screens', `${name}-cookies.png`) });
      await p.goto(base); await box.waitFor();
      if (i % 2) await p.keyboard.press('Escape'); else await press(box.locator('button'));
      await box.waitFor({ state: 'detached' });
      await p.reload(); await p.waitForSelector('.home'); await p.waitForTimeout(200);
      ok(!(await box.count()), `${name}: said only once`);
      await p.goto(base + '?accounts'); await box.waitFor();
      ok(true, `${name}: said again when accounts arrive`);
      await press(box.locator('button')); await press(p.locator('.locker-button')); await press(p.locator('.danger button')); await press(p.locator('.erase')); await p.waitForSelector('.home');
      ok(!(await p.evaluate(() => localStorage.length)), `${name}: erased with the rest`);
      ok(!errors.length, `${name}: no script error ` + errors.join());
      await c.close();
    }),
    // sideways: nothing cut, page scrolls
    async () => {
      const c = await b.newContext({ ...phone, viewport: { width: 750, height: 342 } }), p = await c.newPage();
      await p.addInitScript(READ);
      await p.goto(base + `?date=${opensWith('equation')}`); await p.locator('.home .main-button').tap(); await p.locator('.intro .main-button').tap(); await p.waitForSelector('.net:not(.loading)');
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'sideways: no sideways scroll');
      await p.locator('.choice').first().scrollIntoViewIfNeeded(); await p.locator('.choice').first().tap(); await p.locator('.react .main-button').tap();
      ok(true, 'sideways: playable');
      await c.close();
    },
    // an excluded country in the data: the game refuses to start
    async () => {
      const c = await b.newContext(phone), p = await c.newPage();
      await p.addInitScript(READ);
      await p.route('**/countries.json', async (route) => { const r = await route.fetch(); route.fulfill({ response: r, body: (await r.text()).replace('"name": "Brazil"', '"name": "Russia"') }); });
      await p.goto(base); await p.waitForSelector('.wait .main-button');
      ok(!(await p.locator('.home').count()), 'a show with an excluded country is refused');
      await c.close();
    },
    ].map((run) => run()));
  } finally { await b.close(); server.kill(); }
})().catch((e) => { console.error(e); process.exit(1); });
