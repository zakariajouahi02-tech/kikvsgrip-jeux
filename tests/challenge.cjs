// A player challenges a friend by link, on several screens.  node tests/challenge.cjs [phone|small|tablet|computer]
const { chromium, devices } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const shots = path.join(__dirname, 'screens');
fs.mkdirSync(shots, { recursive: true });
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2' };
const server = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPES[path.extname(f).slice(1)] ?? 'application/octet-stream' });
  r.end(fs.readFileSync(f));
});
const PROFILES = {
  phone: { ...devices['iPhone 13'], defaultBrowserType: undefined },
  small: { viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  tablet: { ...devices['iPad (gen 7)'], defaultBrowserType: undefined },
  computer: { viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 },
};
const LOOK = { phone: 'day', small: 'night', tablet: 'street', computer: 'day' };
const ok = (c, m) => { if (!c) throw new Error(m); };

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`;
  const load = (f) => import(path.join(root, 'js', f));
  const { buildShow } = await load('show.js'), { finishDay } = await load('storage.js'), { challengeLink, dateOfShow } = await load('challenge.js'), { T } = await load('text.js');
  const read = (f) => JSON.parse(fs.readFileSync(path.join(root, 'data', f)));
  const { countries } = read('countries.json'), football = read('players.json'), excluded = read('excluded.json');
  const by = Object.fromEntries(countries.map((c) => [c.code, c]));
  const browser = await chromium.launch();

  const run = async (name) => {
    const touch = name !== 'computer', errors = [];
    const press = (l) => (touch ? l.tap() : l.click());
    const player = async () => {
      const context = await browser.newContext({ ...PROFILES[name], permissions: ['clipboard-read', 'clipboard-write'] });
      const page = await context.newPage();
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
      page.on('request', (r) => { if (!r.url().startsWith(base) && !r.url().startsWith('data:')) errors.push('outside request: ' + r.url()); });
      await page.goto(base + 'assets/icon.svg');
      await page.evaluate((theme) => localStorage.setItem('kikvsgrip.v1', JSON.stringify({ days: {}, theme })), LOOK[name]);
      await page.evaluate(() => localStorage.setItem('kikvsgrip.notice', '2')); // has already read the word about cookies
      return page;
    };
    const open = async (page, date, hash, wait) => { await page.goto('about:blank'); await page.goto(`${base}?date=${date}${hash}`); await page.waitForSelector(wait); await page.evaluate(() => document.fonts.ready); };
    const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('kikvsgrip.v1')));
    const layout = async (page, label) => {
      const bad = await page.evaluate(() => {
        const W = document.documentElement.clientWidth, out = [];
        if (document.documentElement.scrollWidth > W) out.push('page wider than the screen');
        for (const el of document.querySelectorAll('button,.bubble,h1,h2,.panel,.versus li *,.notice,.duel-score *,.score-card p')) {
          const r = el.getBoundingClientRect();
          if (r.width && (r.left < -1 || r.right > W + 1)) out.push(`${el.className || el.tagName} sticks out`);
          if (el.scrollWidth > el.clientWidth + 2 && el.clientWidth) out.push(`${el.className || el.tagName} text is cut: ${el.textContent}`);
          if (el.matches('button') && r.height && r.height < 44) out.push(`${el.className} too small to tap`);
        }
        return out;
      });
      ok(!bad.length, `${label}: ${bad.join(' | ')}`);
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(shots, `${name}-vs-${label.replace(/ /g, '-')}.png`), fullPage: true });
    };
    const send = async (page) => {
      await press(page.locator('.score-card .main-button')); await page.waitForSelector('.copied:not(:empty)');
      const text = await page.evaluate(() => navigator.clipboard.readText());
      return { text, hash: new URL(text.split('\n').pop()).hash };
    };
    const answer = async (page, { family: f, questions }, miss) => {
      for (const [i, q] of questions.entries()) {
        await page.waitForSelector(`.game[data-family=${f}]:not(.answered) .net:not(.loading)`);
        const wrong = miss && i === 0 && ['equation', 'bigger'].includes(f);
        if (f === 'reveal' || f === 'player') {
          await page.locator('.guess').fill(f === 'reveal' ? by[q.code].name : football.players.find((p) => p.id === q.id).name);
          if (touch) await press(page.locator('.matches li').first()); else await page.locator('.guess').press('Enter');
        } else if (f === 'equation') await press(page.locator('.choice').nth(q.choices.findIndex((c) => (c === q.answer) !== wrong)));
        else if (f === 'bigger') await press(page.locator('.duel').nth(q.codes.findIndex((c) => (c === q.answer) !== wrong)));
        else for (const k of q.missing) await press(page.locator('.tile:not(:disabled)').filter({ hasText: new RegExp(`^${by[q.code].name.toUpperCase()[k]}$`) }).first());
        await page.waitForSelector('.game.answered');
        await press(page.locator('.react .main-button'));
      }
    };
    const playAll = async (page, show, midway) => {
      for (const [r, round] of show.rounds.entries()) {
        await page.waitForSelector('.intro');
        if (r === 1) await midway?.();
        await press(page.locator('.intro .main-button'));
        await answer(page, round, true);
      }
      await page.waitForSelector('.results');
    };
    const score = async (page) => (await page.locator('.duel-score b').allInnerTexts()).map(Number);

    const number = 12, date = dateOfShow(number), next = dateOfShow(number + 1), show = buildShow(date, countries, excluded, football);
    const theirs = { score: 640, rounds: show.rounds.map((r, i) => ({ family: r.family, points: [220, 210, 210][i], marks: r.questions.map((_, k) => +(k !== 1)) })) };

    // 1. a player has finished the show and sends a challenge
    const zoe = await player();
    await zoe.evaluate((s) => localStorage.setItem('kikvsgrip.v1', JSON.stringify(s)), { ...finishDay({ days: {}, streak: { count: 0, last: null } }, date, theirs), theme: LOOK[name] });
    await open(zoe, date, '', '.results');
    ok((await zoe.locator('.score-card .main-button').innerText()) === T.share, 'challenge button');
    if (touch) { // the phone's own share menu: closed without sending, then used
      const menu = async (works) => {
        await zoe.evaluate((w) => { Object.defineProperty(navigator, 'share', { configurable: true, value: async (d) => { window.given = d; if (!w) throw new DOMException('', 'AbortError'); } }); }, works);
        await press(zoe.locator('.score-card .main-button')); await zoe.waitForFunction(() => window.given); await zoe.waitForTimeout(50);
        return [(await saved(zoe)).sent, await zoe.evaluate(() => { const g = window.given; delete window.given; return g; })];
      };
      ok(!(await menu(false))[0], 'closing the share menu sends nothing');
      const [list, given] = await menu(true);
      ok(list.join() === String(number) && /#vs=12-640-/.test(given.text) && given.title.includes('640'), 'share menu');
      await zoe.evaluate(() => Object.defineProperty(navigator, 'share', { configurable: true, value: undefined }));
    }
    const sent = await send(zoe);
    ok(sent.text.includes('640/1000') && sent.text.includes(T.shareLine) && sent.text.includes('⚽🧤'), 'text: ' + sent.text);
    if (name === 'computer') console.log(sent.text);
    await open(zoe, date, sent.hash, '.results');
    ok((await zoe.locator('.notice').innerText()) === T.duelOwn && !(await zoe.locator('.versus').count()), 'own link recognised');
    await layout(zoe, 'own link');

    // 2. the friend opens it the same day, plays, and sees both scores
    const max = await player();
    await open(max, date, sent.hash, '.home');
    ok((await max.locator('.ticket').innerText()).includes('640'), 'score to beat');
    ok(!/\d\/\d|⚽/.test(await max.locator('body').innerText()), 'the friend’s marks stay hidden before playing');
    await layout(max, 'home');
    ok(await max.evaluate(() => document.querySelector('.ticket .main-button').getBoundingClientRect().bottom <= innerHeight), 'the button is in view');
    await press(max.locator('.ticket .main-button')); await press(max.locator('.intro .second-button')); await max.waitForSelector('.home');
    ok((await max.locator('.ticket .main-button').innerText()) === T.duelPlay, 'back from the challenge');
    await press(max.locator('.ticket .main-button'));
    await playAll(max, show, async () => { await max.reload(); await max.waitForSelector('.home'); await press(max.locator('.ticket .main-button')); });
    let [mine, other] = await score(max);
    ok(other === 640 && mine > 640 && (await max.locator('h1').innerText()) === T.duelWin, `win: ${mine} to ${other}`);
    ok((await max.locator('.versus li b').allInnerTexts()).filter((_, i) => i % 2).join() === theirs.rounds.map((r) => `${r.marks.filter(Boolean).length}/${r.marks.length}`).join(), 'the friend’s rounds');
    ok((await saved(max)).days[date].score === mine && (await saved(max)).streak.count === 1, 'it is the show of the day');
    await layout(max, 'win');
    await max.reload(); await max.waitForSelector('.versus');
    const back = await send(max);
    ok(back.text.includes(`I beat your 640!`), 'answer: ' + back.text);

    // 3. the answer goes back to the first player, whose game is still open in a tab
    await open(zoe, date, '', '.results');
    await zoe.evaluate((h) => { location.hash = h; }, back.hash); await zoe.waitForSelector('.versus');
    ok((await score(zoe)).join() === [640, mine].join() && [T.duelLose, T.duelLost].includes(await zoe.locator('h1').innerText()), 'the first player sees the result');
    await layout(zoe, 'lost');

    // 4. a friend who opens it the day after plays yesterday's show; today's stays apart
    const lea = await player();
    await open(lea, next, sent.hash, '.home');
    ok((await lea.locator('.ticket').innerText()).includes(`#${number}`) && (await lea.locator('.ticket .second-button').innerText()) === T.play, 'yesterday’s show is offered, and today’s');
    await layout(lea, 'next day');
    await press(lea.locator('.ticket .main-button')); await press(lea.locator('.intro .second-button')); await lea.waitForSelector('.home');
    ok((await lea.locator('.ticket .main-button').innerText()) === T.duelPlay, 'back from the older challenge');
    await press(lea.locator('.ticket .main-button'));
    await playAll(lea, show, async () => {
      await press(lea.locator('.intro .main-button')); await lea.waitForSelector('.game .net:not(.loading)'); await press(lea.locator('.quit')); await lea.waitForSelector('.home');
      await lea.reload(); await lea.waitForSelector('.home');
      ok((await lea.locator('.ticket .main-button').innerText()) === T.resume, 'can be carried on');
      await press(lea.locator('.ticket .main-button'));
      if (await lea.locator('.game').count()) { // the round had started: finish it from here
        await press(lea.locator('.quit')); await lea.waitForSelector('.home');
        await lea.evaluate(() => { const s = JSON.parse(localStorage.getItem('kikvsgrip.v1')); s.duel.results.length = 1; delete s.duel.now; localStorage.setItem('kikvsgrip.v1', JSON.stringify(s)); });
        await lea.reload(); await lea.waitForSelector('.home'); await press(lea.locator('.ticket .main-button'));
      }
      await lea.waitForSelector('.intro');
    });
    ok((await score(lea))[1] === 640, 'both scores the day after');
    await lea.reload(); await lea.waitForSelector('.versus'); // one try only
    await layout(lea, 'next day result');
    let s = await saved(lea);
    ok(!Object.keys(s.days).length && s.total.shows === 0 && s.streak.count === 0 && s.duels[date].score === (await score(lea))[0], 'the week and the streak are untouched');
    ok(Object.values(s.total.games).reduce((n, [, a]) => n + a, 0) === show.rounds.flatMap((r) => r.questions).length, 'the games are counted once');
    await press(lea.locator('.locker-button')); await lea.waitForSelector('.locker'); await press(lea.locator('.locker > .main-button').last()); await lea.waitForSelector('.versus');
    await press(lea.locator('.after .main-button')); await lea.waitForSelector('.intro');
    ok(!new URL(lea.url()).hash, 'the challenge is put away');
    await playAll(lea, buildShow(next, countries, excluded, football));
    ok(!(await lea.locator('.versus').count()) && (await saved(lea)).days[next], 'today’s show ends as usual');
    await open(lea, next, sent.hash, '.versus');
    await press(lea.locator('.after .main-button')); await lea.waitForSelector('.week'); ok(!(await lea.locator('.versus').count()), 'back to today’s score');

    // 5. links that no longer work: the game still opens
    const old = new URL(challengeLink(base, 1, theirs)).hash, future = new URL(challengeLink(base, 40, theirs)).hash;
    const noa = await player();
    for (const [label, hash] of [['old', old], ['future', future], ['damaged', sent.hash.slice(0, -2)], ['text', '#vs=<b>hi</b>']]) {
      await open(noa, date, hash, '.home');
      ok((await noa.locator('.ticket').innerText()).includes(T.duelGone) && (await noa.locator('.ticket .main-button').innerText()) === T.play, `${label} link`);
    }
    await layout(noa, 'gone');
    ok(!errors.length, errors.join('\n'));
    console.log(`${name}: ok (${mine} to ${other})`);
  };
  await Promise.all((process.argv[2] ? [process.argv[2]] : Object.keys(PROFILES)).map(run));
  await browser.close();
  server.close();
  console.log('All good.');
})().catch((e) => { console.error(e); process.exit(1); });
