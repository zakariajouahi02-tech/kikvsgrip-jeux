// Sign in with the real server (emails are caught here), on two devices.  node tests/account.cjs [phone|small|tablet|computer]
const { chromium, devices } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const root = path.join(__dirname, '..');
const shots = path.join(__dirname, 'screens');
fs.mkdirSync(shots, { recursive: true });
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2' };
const PROFILES = {
  phone: { ...devices['iPhone 13'], defaultBrowserType: undefined },
  small: { viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  tablet: { ...devices['iPad (gen 7)'], defaultBrowserType: undefined },
  computer: { viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 },
};
const LOOK = { phone: 'day', small: 'night', tablet: 'street', computer: 'street' };
const ok = (c, m) => { if (!c) throw new Error(m); };

(async () => {
  const load = (f) => import(path.join(root, f));
  const { createApp } = await load('server/app.js'), { finishDay } = await load('js/storage.js'), { buildShow } = await load('js/show.js'), { T } = await load('js/text.js');
  const read = (f) => JSON.parse(fs.readFileSync(path.join(root, 'data', f)));
  const browser = await chromium.launch();

  const run = async (name) => {
    // one server for each screen, with the game and the accounts at the same address, as Caddy will do
    let app, down = false;
    const db = new DatabaseSync(':memory:'), mails = [];
    let skip = 0; // moves the server's clock
    const server = http.createServer((q, r) => {
      if (q.url.startsWith('/api/')) return down ? r.destroy() : app.handler(q, r);
      const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
      if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
      r.writeHead(200, { 'content-type': TYPES[path.extname(f).slice(1)] ?? 'application/octet-stream' });
      r.end(fs.readFileSync(f));
    });
    await new Promise((r) => server.listen(0, r));
    const origin = `http://localhost:${server.address().port}`, base = origin + '/';
    app = createApp({ db, origin, secret: 'test'.repeat(10), now: () => Date.now() + skip, sendCode: async (email, code) => { mails.push({ email, code }); } });
    const cloud = () => { const p = db.prepare('SELECT * FROM players').all(); return p.length ? { n: p.length, ...p[0], save: JSON.parse(p[0].save) } : null; };

    const touch = name !== 'computer', errors = [];
    const press = (l) => (touch ? l.tap() : l.click());
    const device = async (state) => {
      const context = await browser.newContext(PROFILES[name]), page = await context.newPage();
      await context.addInitScript(() => localStorage.setItem('kikvsgrip.notice', '2')); // has already read the word about cookies
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('request', (r) => { if (!r.url().startsWith(base) && !r.url().startsWith('data:')) errors.push('outside request: ' + r.url()); });
      await page.goto(base + 'assets/icon.svg');
      if (state) await page.evaluate((s) => localStorage.setItem('kikvsgrip.v1', JSON.stringify(s)), state);
      return page;
    };
    const date = '2027-01-05', open = async (page, wait, d = date) => { await page.goto(`${base}?accounts&date=${d}`); await page.waitForSelector(wait); await page.evaluate(() => document.fonts.ready); };
    const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('kikvsgrip.v1')));
    const layout = async (page, label) => {
      const bad = await page.evaluate(() => {
        const W = document.documentElement.clientWidth, out = [];
        if (document.documentElement.scrollWidth > W) out.push('page wider than the screen');
        for (const el of document.querySelectorAll('button,h1,h2,.panel,.panel p,.panel li,.field,.tick,summary')) {
          const r = el.getBoundingClientRect();
          if (r.width && (r.left < -1 || r.right > W + 1)) out.push(`${el.className || el.tagName} sticks out`);
          if (el.scrollWidth > el.clientWidth + 2 && el.clientWidth && el.tagName !== 'INPUT') out.push(`text is cut: ${el.textContent}`);
          if (el.matches('button,.field,.tick,summary') && r.height && r.height < 44) out.push(`${el.className || el.tagName} too small to tap`);
        }
        return out;
      });
      ok(!bad.length, `${label}: ${bad.join(' | ')}`);
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(shots, `${name}-account-${label.replace(/ /g, '-')}.png`), fullPage: true });
    };
    const problem = async (page, text) => { await page.locator('.problem', { hasText: text }).waitFor({ timeout: 5000 }); };
    const toForm = async (page) => { await press(page.locator('.locker-button')); await press(page.locator('.account-panel .second-button')); await page.waitForSelector('.account form'); };
    const fill = async (page, email) => { await page.locator('.field').fill(email); for (const b of await page.locator('.tick').all()) if (!(await b.locator('input').isChecked())) await press(b); };
    const enter = async (page, email) => {
      await fill(page, email); await press(page.locator('form .main-button')); await page.waitForSelector('.code');
      await page.locator('.code').pressSequentially(mails.at(-1).code); await page.waitForSelector('.account-panel .email');
      skip += 61000;
    };
    const day = (d, score) => ({ score, rounds: buildShow(d, read('countries.json').countries, read('excluded.json'), read('players.json')).rounds.map((r, i) => ({ family: r.family, points: i ? 200 : score - 400, marks: r.questions.map((_, k) => +(k > 0)) })) });
    const blank = () => ({ days: {}, streak: { count: 0, last: null }, progress: null, theme: LOOK[name] });

    // 1. switched off, or simply not signed in: nothing goes to the server
    const phone = await device(finishDay(finishDay(blank(), '2027-01-03', day('2027-01-03', 700)), '2027-01-04', day('2027-01-04', 800)));
    const calls = [];
    phone.on('request', (r) => r.url().includes('/api/') && calls.push(r.method() + r.url()));
    await phone.goto(`${base}?date=${date}`); await phone.waitForSelector('.home'); await press(phone.locator('.locker-button')); await phone.waitForSelector('.locker');
    ok(!(await phone.locator('.account-panel, .privacy').count()), 'accounts are off by default');
    await open(phone, '.home'); await press(phone.locator('.locker-button')); await layout(phone, 'locker signed out');
    ok(!calls.length, 'no request before signing in: ' + calls);

    // 2. the form: what is missing is said, then the code arrives
    await press(phone.locator('.account-panel .second-button')); await phone.waitForSelector('.account form');
    await layout(phone, 'form');
    await phone.locator('.field').fill('nope'); await press(phone.locator('form .main-button')); await problem(phone, T.problems.email);
    await phone.locator('.field').fill('zoe@example.com'); await press(phone.locator('form .main-button')); await problem(phone, T.problems.consent);
    ok(!mails.length, 'no email without consent');
    await press(phone.locator('.privacy summary')); await layout(phone, 'privacy');
    await fill(phone, 'zoe@example.com');
    down = true; await press(phone.locator('form .main-button')); await problem(phone, T.problems.offline); down = false;
    await press(phone.locator('form .main-button')); await phone.waitForSelector('.code'); await layout(phone, 'code');
    ok(mails.length === 1 && (await phone.locator('.tagline').innerText()).includes('zoe@example.com'), 'code sent');
    ok(await phone.locator('.second-button').first().isDisabled(), 'one minute before another code');
    await phone.locator('.code').pressSequentially(mails[0].code === '111111' ? '222222' : '111111'); await problem(phone, T.problems.code);
    await phone.locator('.code').pressSequentially(mails[0].code.slice(0, 3) + ' ' + mails[0].code.slice(3)); await phone.waitForSelector('.account-panel .email');
    ok((await phone.locator('.email').innerText()) === 'zoe@example.com', 'signed in');
    ok(cloud().save.total.shows === 2 && cloud().save.streak.count === 2, 'the numbers of this browser go to the account');
    ok(!(await phone.evaluate(() => document.cookie)), 'no script can read the session');
    ok(!(await phone.locator('.locker').innerText()).includes(T.weekNote), 'no longer in this browser only');
    await layout(phone, 'locker signed in');
    skip += 61000;

    // 3. a second device gets the numbers, plays today, and the first one sees it
    const laptop = await device();
    await open(laptop, '.home'); await toForm(laptop); await enter(laptop, 'ZOE@example.com');
    ok((await laptop.locator('.tiles b').allInnerTexts()).join() === '2,800,750,2' && cloud().n === 1, 'numbers on the second device');
    ok((await laptop.evaluate(() => document.documentElement.dataset.theme)) === LOOK[name], 'and the look');
    const s = await saved(laptop);
    await laptop.evaluate((x) => localStorage.setItem('kikvsgrip.v1', JSON.stringify(x)), finishDay(s, date, day(date, 900)));
    await open(laptop, '.results');
    ok(cloud().save.total.shows === 3 && cloud().save.streak.count === 3, 'today is in the account');
    await open(phone, '.results');
    ok((await phone.locator('.score').innerText()).startsWith('900'), 'one show a day, whatever the device');

    // 4. a change made without the server is sent later; the game goes on
    down = true;
    await press(phone.locator('.locker-button')); await press(phone.locator('.switch')); await phone.waitForTimeout(1000);
    await press(phone.locator('.account-panel .second-button')); await problem(phone, T.problems.offline);
    ok(await phone.locator('.email').count(), 'still signed in without the server');
    await open(phone, '.results', date); down = false;
    ok(cloud().save.motion !== false, 'not sent yet');
    await open(phone, '.results'); await phone.waitForTimeout(100);
    ok(cloud().save.motion === false, 'sent once the server is back');
    // a real game of the menu, played to the end, reaches the account by itself
    await press(phone.locator('.after .second-button').first()); await press(phone.locator('.card[data-family=bigger]')); await press(phone.locator('.intro .main-button'));
    for (let i = 0; i < 5; i++) { await phone.waitForSelector('.game:not(.answered) .net:not(.loading)'); await press(phone.locator('.duel').first()); await phone.waitForSelector('.answered'); await press(phone.locator('.react .main-button')); }
    await phone.waitForSelector('.results'); await phone.waitForTimeout(1200);
    ok(cloud().save.extra.done.bigger, 'the menu game is in the account');

    // 5. the session ends: the numbers stay, and signing in again counts nothing twice
    skip += 181 * 86400000;
    await open(phone, '.results'); await press(phone.locator('.locker-button'));
    ok((await phone.locator('.account-panel').innerText()).includes(T.signedOut) && (await saved(phone)).total.shows === 3, 'signed out, numbers kept');
    await press(phone.locator('.account-panel .second-button')); await phone.waitForSelector('.account form');
    ok((await phone.locator('.field').inputValue()) === 'zoe@example.com', 'email remembered');
    await enter(phone, 'zoe@example.com');
    ok((await saved(phone)).total.shows === 3 && cloud().save.total.shows === 3, 'nothing counted twice');

    // 6. log out: this browser forgets, the account remembers
    await press(phone.locator('.account-panel .second-button')); await phone.waitForSelector('.home');
    ok((await phone.evaluate(() => Object.keys(localStorage).length)) === 0, 'nothing left in the browser');
    await press(phone.locator('.locker-button')); await press(phone.locator('.account-panel .second-button')); await enter(phone, 'zoe@example.com');
    ok((await phone.locator('.tiles b').first().innerText()) === '3', 'all back');

    // 7. delete: two steps, then nothing left anywhere
    await press(phone.locator('.danger button')); await layout(phone, 'delete');
    ok((await phone.evaluate(() => document.activeElement.textContent)) === T.removeNo, 'the safe answer is ready');
    await press(phone.locator('.erase')); await phone.waitForSelector('.home');
    ok(!cloud() && !db.prepare('SELECT count(*) n FROM sessions').get().n && (await phone.evaluate(() => Object.keys(localStorage).length)) === 0, 'all gone');

    ok(!errors.length, errors.join('\n'));
    console.log(`${name}: ok`);
    app.close(); server.close(); server.closeAllConnections();
  };
  await Promise.all((process.argv[2] ? [process.argv[2]] : Object.keys(PROFILES)).map(run));
  await browser.close();
  console.log('All good.');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
