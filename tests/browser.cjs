// Plays whole shows in Chromium, on phones, tablets and a computer.  node tests/browser.cjs [phone|small|tablet|tabletside|computer]
const { chromium, devices } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const shots = path.join(__dirname, 'screens');
fs.mkdirSync(shots, { recursive: true });
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2' };
const server = http.createServer((q, r) => {
  // served under a folder, like GitHub Pages does
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/^\/kikvsgrip-jeux/, '').replace(/\/$/, '/index.html'));
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPES[path.extname(f).slice(1)] ?? 'application/octet-stream' });
  r.end(fs.readFileSync(f));
});
const PROFILES = {
  phone: { ...devices['iPhone 13'], defaultBrowserType: undefined },
  small: { viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  tablet: { ...devices['iPad (gen 7)'], defaultBrowserType: undefined },
  tabletside: { ...devices['iPad (gen 7) landscape'], defaultBrowserType: undefined },
  computer: { viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 },
};
const ok = (c, m) => { if (!c) throw new Error(m); };

async function layout(page, label) {
  const bad = await page.evaluate(() => {
    const W = document.documentElement.clientWidth, out = [];
    if (document.documentElement.scrollWidth > W) out.push(`page wider than the screen: ${document.documentElement.scrollWidth} > ${W}`);
    for (const el of document.querySelectorAll('button,input,.bubble,h1,.flag,.slot,.matches li,.clubs li,.player-name')) {
      const r = el.getBoundingClientRect();
      if (r.width && (r.left < -1 || r.right > W + 1)) out.push(`${el.className || el.tagName} sticks out`);
      if (el.scrollWidth > el.clientWidth + 2 && el.tagName !== 'INPUT' && el.clientWidth) out.push(`${el.className || el.tagName} text is cut: ${el.textContent}`);
      if (el.matches('button:not(.gap),input,.matches li') && r.height && r.height < 44) out.push(`${el.className} too small to tap: ${r.height}`);
    }
    return out;
  });
  ok(!bad.length, `${label}: ${bad.join(' | ')}`);
}
// The main thing to press has to be visible without scrolling.
async function visible(page, selector, label) {
  const r = await page.evaluate((s) => {
    const els = [...document.querySelectorAll(s)].map((e) => e.getBoundingClientRect());
    return { bottom: Math.max(...els.map((x) => x.bottom)), h: innerHeight, n: els.length };
  }, selector);
  ok(r.n && r.bottom <= r.h + 1, `${label}: ${selector} below the fold (${Math.round(r.bottom)} > ${r.h})`);
}

// Every player of the list is tried in the card, answered or not: names and clubs of all lengths have to fit.
async function everyPlayer(page, players, selector, label) {
  const bad = await page.evaluate(({ players, selector }) => {
    const ol = document.querySelector('.clubs ol'), title = document.querySelector('.player-name');
    const note = document.querySelector('.game.answered') && [...document.querySelectorAll('.react .bubble *')].find((e) => /^It’s /.test(e.textContent));
    const kept = [[...ol.childNodes], title.textContent, note?.textContent], out = [];
    for (const p of players) {
      if (note) { title.textContent = p.name; note.textContent = `It’s ${p.name}.`; }
      ol.replaceChildren(...p.clubs.map((c) => { const li = document.createElement('li'); li.className = 'open'; li.textContent = c; return li; }));
      const end = Math.max(...[...document.querySelectorAll(selector)].map((e) => e.getBoundingClientRect().bottom));
      if (end > innerHeight + 1) out.push(`${p.name}: ${Math.round(end)} > ${innerHeight}`);
      if ([title, ...ol.children].some((e) => e.scrollWidth > e.clientWidth + 2)) out.push(`${p.name}: text is cut`);
    }
    ol.replaceChildren(...kept[0]); title.textContent = kept[1]; if (note) note.textContent = kept[2];
    return { out, note: !!note };
  }, { players, selector });
  ok(!bad.out.length, `${label}: ${bad.out.length} players do not fit: ${bad.out.slice(0, 12).join(' | ')}`);
  return bad.note;
}

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/kikvsgrip-jeux/`;
  const { buildShow, buildExtras } = await import(path.join(root, 'js/show.js'));
  const { THEMES } = await import(path.join(root, 'js/config.js'));
  const { T } = await import(path.join(root, 'js/text.js'));
  const { countries } = JSON.parse(fs.readFileSync(path.join(root, 'data/countries.json')));
  const excluded = JSON.parse(fs.readFileSync(path.join(root, 'data/excluded.json')));
  const football = JSON.parse(fs.readFileSync(path.join(root, 'data/players.json')));
  const by = Object.fromEntries(countries.map((c) => [c.code, c]));
  const names = excluded.names.map((n) => new RegExp(`\\b${n}\\b`, 'i'));
  // two days that together contain the five games
  const all = [...Array(30).keys()].map((i) => new Date(Date.UTC(2026, 11, 23 + i)).toISOString().slice(0, 10));
  const games = Object.fromEntries(all.map((d) => [d, buildShow(d, countries, excluded, football).rounds.map((r) => r.family)]));
  const first = all.find((d) => games[d].includes('player') && games[d].includes('reveal'));
  const days = [first, all.find((d) => new Set([...games[first], ...games[d]]).size === 5)];
  const browser = await chromium.launch();
  const wanted = process.argv[2] ? [process.argv[2]] : Object.keys(PROFILES);

  await Promise.all(wanted.map(async (name) => {
    const context = await browser.newContext({ ...PROFILES[name], permissions: ['clipboard-read', 'clipboard-write'] });
    await context.addInitScript(() => localStorage.setItem('kikvsgrip.notice', '2')); // has already read the word about cookies
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('request', (r) => { if (!r.url().startsWith(base) && !r.url().startsWith('data:')) errors.push('outside request: ' + r.url()); });
    const snap = (n) => page.screenshot({ path: path.join(shots, `${name}-${n}.png`) });
    const touch = name !== 'computer';
    const press = (l) => (touch ? l.tap() : l.click());

    for (const [day, date] of days.entries()) {
      let d = day;
      const perfect = d === 0;
      const show = buildShow(date, countries, excluded, football);
      await page.goto(`${base}?date=${date}`);
      await page.waitForSelector('.home');
      await page.evaluate(() => document.fonts.ready);
      if (d === 0) { // the three looks, each kept after a reload; then the whole show in one of them
        const look = () => page.evaluate(() => [document.documentElement.dataset.theme, document.querySelector('meta[name=theme-color]').content, localStorage.getItem('kikvsgrip.v1') && JSON.parse(localStorage.getItem('kikvsgrip.v1')).theme]);
        ok((await look())[0] === 'day', 'starts in the day look');
        const mine = { phone: 'day', small: 'night', computer: 'street', tablet: 'street', tabletside: 'day' }[name];
        for (const t of [...Object.keys(THEMES).filter((x) => x !== mine), mine]) {
          await press(page.locator('.looks button', { hasText: T.looks[t] }));
          ok((await look()).join() === [t, THEMES[t], t].join(), `look ${t}: ${await look()}`);
          ok((await page.locator('.looks [aria-checked=true]').innerText()) === T.looks[t], `${t} is marked as chosen`);
          await page.reload(); await page.waitForSelector('.home');
          ok((await look()).join() === [t, THEMES[t], t].join(), `look ${t} after a reload`);
          await layout(page, 'home ' + t);
        }
        if (!touch) {
          await page.locator('.looks [aria-checked=true]').focus(); await page.keyboard.press('ArrowRight');
          ok((await look())[0] === 'day' && (await page.evaluate(() => document.activeElement.textContent)) === 'Day', 'arrow keys change the look');
          await page.keyboard.press('ArrowLeft');
        }
      }
      ok((await page.evaluate(() => document.documentElement.dataset.theme)) === { phone: 'day', small: 'night', computer: 'street', tablet: 'street', tabletside: 'day' }[name], 'the look stays');
      await layout(page, 'home'); await visible(page, '.main-button', 'home'); await snap(`${d}-home`);
      await press(page.locator('.main-button'));
      const playRound = async (round, r) => {
        const f = round.family, quick = d === 'menu';
        await page.waitForSelector('.intro');
        await layout(page, 'intro ' + f); await visible(page, '.main-button,.second-button', 'intro ' + f); await snap(`${d}-${f}-intro`);
        if (r !== 2) { // changed your mind: back, nothing is lost, and the game can be opened again
          await press(page.locator('.intro .second-button')); await page.waitForSelector(quick ? '.menu' : '.home');
          const again = quick ? page.locator(`.card[data-family=${f}]`) : page.locator('.ticket .main-button');
          ok((await again.innerText()).includes(!quick && r ? T.resume : quick ? T.playCard : T.play), `back from ${f}: ${await again.innerText()}`);
          await press(again); await page.waitForSelector('.intro');
        }
        await press(page.locator('.intro .main-button'));
        for (const [i, q] of round.questions.entries()) {
          await page.waitForSelector(`.game[data-family=${f}] .net:not(.loading)`);
          const miss = !perfect && i === 1 && f !== 'reveal'; // on the second day, the second question of each round is missed
          await layout(page, `${f} ${i}`);
          await visible(page, { reveal: '.guess', equation: '.choice', letters: '.tile', bigger: '.duel', player: '.guess' }[f], `${f} ${i}`);
          if (i === 0) { await page.waitForTimeout(250); await snap(`${d}-${f}-play`); } // once faded in
          if (f === 'player' && i === 0) await everyPlayer(page, football.players, '.guess', 'playing');
          if (f === 'player') {
            const box = page.locator('.guess'), p = football.players.find((x) => x.id === q.id);
            const wrong = football.players.filter((x) => x.id !== q.id && x.level === 1).slice(0, 3);
            ok(!(await page.locator('.player-card').innerText()).includes(p.name), 'player name given away');
            const type = async (name) => { await box.fill(name); if (touch) await press(page.locator('.matches li').first()); else await box.press('Enter'); };
            if (miss) for (const w of wrong) await type(w.name);
            else {
              if (i === 0) {
                await type(wrong[0].name);
                ok(/tries left/.test(await page.locator('.say').textContent()), 'no wrong guess message');
                ok((await page.locator('.clubs li.open').count()) > 1 || p.clubs.length < 2, 'a wrong guess opens the next clue');
                if (touch) { // with the keyboard open
                  const size = page.viewportSize();
                  await box.tap(); await page.setViewportSize({ width: size.width, height: Math.round(size.height * 0.52) });
                  await box.pressSequentially('ma'); await page.waitForTimeout(150);
                  await layout(page, 'typing a player'); await visible(page, '.guess,.matches li,.player-card', 'typing a player');
                  await everyPlayer(page, football.players, '.guess,.matches li,.player-card', 'typing'); await snap(`${d}-player-typing`);
                  await page.setViewportSize(size);
                } else { await box.fill('ma'); await snap(`${d}-player-typing`); }
              }
              await type(p.name);
            }
          } else if (f === 'reveal') {
            const box = page.locator('.guess');
            if (i === 0) {
              // wrong guess first, then the right one
              await box.fill(q.code === 'fr' ? 'ital' : 'franc'); await press(page.locator('.matches li').first());
              ok(/tries left/.test(await page.locator('.say').textContent()), 'no wrong guess message');
              await page.waitForTimeout(2500);
              if (touch) { // same page with a keyboard covering the bottom
                const size = page.viewportSize();
                await box.tap(); await page.setViewportSize({ width: size.width, height: Math.round(size.height * 0.52) });
                await box.pressSequentially('un'); await page.waitForTimeout(150);
                ok(await page.evaluate(() => document.body.classList.contains('typing')), 'typing mode off');
                await layout(page, 'typing'); await visible(page, '.guess,.matches li,.hidden-flag', 'typing'); await snap(`${d}-reveal-typing`);
                await page.setViewportSize(size);
              } else { await box.fill('un'); await snap(`${d}-reveal-typing`); }
            }
            await box.fill(by[q.code].name);
            if (touch) await press(page.locator('.matches li').first()); else await box.press('Enter');
          } else if (f === 'equation') {
            await press(page.locator('.choice').nth(q.choices.findIndex((c) => (c === q.answer) !== miss)));
          } else if (f === 'bigger') {
            await press(page.locator('.duel').nth(q.codes.findIndex((c) => (c === q.answer) !== miss)));
          } else {
            const word = by[q.code].name.toUpperCase(), need = q.missing.map((k) => word[k]);
            const put = async (l) => { if (touch || i) await press(page.locator('.tile:not(:disabled)').filter({ hasText: new RegExp(`^${l}$`) }).first()); else await page.keyboard.press(l); };
            if (miss) {
              const decoy = q.bank.find((l) => !need.includes(l));
              for (let t = 0; t < 3; t++) {
                await put(decoy);
                for (const l of need.slice(1)) await put(l).catch(() => {});
                await page.waitForTimeout(750);
                if (await page.locator('.answered').count()) break;
                // right letters stay in place after a miss: only the gap has to be filled again
                need.length = 1;
              }
            } else for (const l of need) await put(l);
          }
          await page.waitForSelector('.game.answered');
          const good = await page.locator('.react.good').count();
          ok(!!good === !miss, `${f} ${i}: wrong verdict`);
          if (i < 2 && !quick) await page.waitForTimeout(i === 0 && r === 0 ? 300 : 1350);
          await layout(page, `${f} ${i} answered`); await visible(page, '.react .main-button', `${f} ${i} answered`);
          if (f === 'player' && i === 0) ok(await everyPlayer(page, football.players, '.react .main-button', 'answered'), 'no answer in the bubble');
          if (i < 2) await snap(`${d}-${f}-${good ? 'good' : 'bad'}`);
          const text = await page.evaluate(() => document.body.innerText);
          ok(!names.some((n) => n.test(text)), 'excluded name on screen');
          if (r === 1 && i === 0) { // leaving in the middle must not lose or replay anything
            const before = await page.locator('.points').textContent();
            if (d) { await press(page.locator('.quit')); await page.waitForSelector('.home'); }
            await page.reload(); await page.waitForSelector('.home');
            await press(page.locator('.main-button')); await page.waitForSelector('.game');
            ok((await page.locator('.points').textContent()) === before, 'points lost after reload');
            ok((await page.locator('.dot.good').count()) === 1, 'question replayed after reload');
          } else if (touch) await press(page.locator('.react .main-button')); else await page.keyboard.press('Enter');
        }
      };
      for (const [r, round] of show.rounds.entries()) await playRound(round, r);
      await page.waitForSelector('.results');
      const total = parseInt(await page.locator('.score').textContent(), 10);
      const sum = (await page.locator('.pts').allTextContents()).reduce((a, t) => a + parseInt(t, 10), 0);
      ok(total === sum && total > (perfect ? 850 : 400) && total <= 1000, `score ${total}, rounds ${sum}`);
      await layout(page, 'results'); await page.waitForTimeout(100);
      await page.screenshot({ path: path.join(shots, `${name}-${d}-results.png`), fullPage: true });
      ok((await page.locator('.youtube').getAttribute('href')) === 'https://www.youtube.com/@kikvsgrip?sub_confirmation=1', 'YouTube link');
      if (!touch) {
        await page.locator('.score-card .main-button').click();
        await page.waitForSelector('.copied:not(:empty)');
        const t = await page.evaluate(() => navigator.clipboard.readText());
        ok(t.includes(`${total}/1000`) && t.includes('⚽') && t.includes(base), 'shared text: ' + t);
        if (d) console.log(t);
      }
      await page.reload(); await page.waitForSelector('.results'); // no second try the same day
      if (day) { // the menu: one go at each game
        d = 'menu';
        await press(page.locator('.after .second-button').first()); await page.waitForSelector('.menu');
        const extras = buildExtras(show, countries, excluded, football);
        ok((await page.locator('.card:not(:disabled)').count()) === 5, 'five games to pick');
        for (const [k, round] of extras.entries()) {
          await layout(page, `menu ${k}`);
          if (k === 0 || k === 2) { await page.evaluate(() => scrollTo(0, 0)); await page.screenshot({ path: path.join(shots, `${name}-menu-${k}.png`), fullPage: true }); }
          await press(page.locator(`.card[data-family=${round.family}]`));
          if (k === 1) { // stop in the middle, then carry on
            await press(page.locator('.intro .main-button')); await page.waitForSelector('.net:not(.loading)');
            await press(page.locator('.choice').first()); await page.waitForSelector('.answered');
            await press(page.locator('.react .main-button')); await page.waitForSelector('.game:not(.answered)');
            await press(page.locator('.quit')); await page.waitForSelector('.menu');
            ok(/Keep playing/.test(await page.locator('.card[data-family=equation]').innerText()), 'game to carry on');
            await press(page.locator('.card[data-family=equation]'));
            for (let i = 1; i < 3; i++) {
              await page.waitForSelector('.game:not(.answered) .net:not(.loading)');
              ok((await page.locator('.dot.now').count()) === 1, 'dots');
              await press(page.locator('.choice').first()); await page.waitForSelector('.answered');
              await press(page.locator('.react .main-button'));
            }
          } else await playRound(round, 9);
          await page.waitForSelector('.results');
          await layout(page, 'menu results ' + k); await page.screenshot({ path: path.join(shots, `${name}-menu-results.png`), fullPage: true });
          ok((await page.locator('.videos a').getAttribute('href')) === 'https://www.youtube.com/@kikvsgrip/videos', 'long videos link');
          if (k === 4) { await press(page.locator('.after > .second-button')); await page.waitForSelector('.menu'); }
          await page.reload(); await page.waitForSelector('.results');
          await press(page.locator('.after .second-button').first()); await page.waitForSelector('.menu');
          ok((await page.locator('.card:disabled').count()) === k + 1, 'a finished game cannot be played again');
        }
        ok(/tomorrow/.test(await page.locator('.tagline').textContent()), 'all played');

        // the player's own page: the numbers are those of what was just played
        await press(page.locator('.locker-button')); await page.waitForSelector('.locker');
        await layout(page, 'locker'); await page.screenshot({ path: path.join(shots, `${name}-locker.png`), fullPage: true });
        const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('kikvsgrip.v1')));
        ok(saved.total.shows === 2 && saved.total.best === Math.max(...Object.values(saved.days).map((x) => x.score)), 'shows and best score');
        const sum = {};
        const add = (f, marks) => { sum[f] ??= [0, 0]; sum[f][0] += marks.filter(Boolean).length; sum[f][1] += marks.length; };
        for (const x of Object.values(saved.days)) for (const r of x.rounds) add(r.family, r.marks);
        for (const [f, x] of Object.entries(saved.extra.done)) add(f, x.marks);
        const lines = await page.locator('.skills .pts').allInnerTexts();
        ok(lines.join() === extras.map((r) => sum[r.family].join(' / ')).join(), `my games: ${lines} / ${JSON.stringify(sum)}`);
        ok((await page.locator('.tiles b').first().innerText()) === '2', 'two shows shown');
        const motion = page.locator('.switch'), off = () => page.evaluate(() => document.documentElement.dataset.motion ?? 'on');
        await press(motion); ok((await off()) === 'off' && (await motion.innerText()) === 'Off', 'effects off');
        await page.reload(); await page.waitForSelector('.results'); ok((await off()) === 'off', 'effects still off after a reload');
        await press(page.locator('.locker-button')); await page.waitForSelector('.locker');
        await press(page.locator('.switch')); ok((await off()) === 'on', 'effects on again');
        await press(page.locator('.danger button')); await layout(page, 'locker, erase');
        ok(await page.evaluate(() => document.activeElement.textContent === 'Keep my numbers'), 'the safe answer is ready');
        await press(page.locator('.danger button', { hasText: 'Keep' }));
        ok((await page.evaluate(() => localStorage.getItem('kikvsgrip.v1'))).includes('"shows":2'), 'kept');
        await press(page.locator('.danger button')); await press(page.locator('.erase')); await page.waitForSelector('.home');
        ok((await page.evaluate(() => localStorage.getItem('kikvsgrip.v1'))) === null && (await page.evaluate(() => document.documentElement.dataset.theme)) === 'day', 'all erased');
        await page.reload(); await page.waitForSelector('.home');
        await press(page.locator('.locker-button')); await page.waitForSelector('.locker');
        await layout(page, 'empty locker'); await page.screenshot({ path: path.join(shots, `${name}-locker-empty.png`), fullPage: true });
        ok((await page.locator('.numbers').count()) === 0, 'no numbers yet');
        await press(page.locator('.locker > .main-button').last()); await page.waitForSelector('.home');
      }
      console.log(`${name}: ${date} (${show.rounds.map((x) => x.family).join(', ')}) score ${total}`);
    }
    ok(!errors.length, `${name}: ${errors.join('\n')}`);
    await context.close();
  }));
  await browser.close();
  server.close();
  console.log('All good.');
})().catch((e) => { console.error(e); process.exit(1); });
