import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createApp, cleanEmail, LIMITS } from '../server/app.js';
import { brevo, message } from '../server/mail.js';
import { merge } from '../js/sync.js';
import { finishDay, addMarks } from '../js/storage.js';
import { CONFIG, FAMILIES } from '../js/config.js';

const ORIGIN = 'https://game.example', MIN = 60000, DAY = 86400000;
async function server(t, more = {}) {
  const db = new DatabaseSync(':memory:'), sent = [], clock = { t: Date.UTC(2027, 0, 1) };
  const app = createApp({ db, origin: ORIGIN, secret: 's'.repeat(40), now: () => clock.t, sendCode: async (email, code) => { sent.push({ email, code }); }, ...more });
  const http = app.server();
  await new Promise((r) => http.listen(0, '127.0.0.1', r));
  t.after(() => { http.close(); http.closeAllConnections(); app.close(); });
  const call = async (method, what, body, { cookie, ip = '1.1.1.1', headers = {} } = {}) => {
    const r = await fetch(`http://127.0.0.1:${http.address().port}/api/${what}`, {
      method, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
      headers: { origin: ORIGIN, 'content-type': 'application/json', 'x-forwarded-for': `6.6.6.6, ${ip}`, ...(cookie && { cookie }), ...headers },
    });
    return { status: r.status, data: await r.json(), cookie: r.headers.get('set-cookie'), headers: r.headers };
  };
  const ask = (email, opt) => call('POST', 'code', { email, age: true, consent: true }, opt);
  const enter = async (email, opt) => {
    clock.t += MIN + 1;
    assert.equal((await ask(email, opt)).status, 200);
    const r = await call('POST', 'login', { email, code: sent.at(-1).code }, opt);
    assert.equal(r.status, 200);
    return { ...r, jar: r.cookie.split(';')[0] };
  };
  const rows = (table) => db.prepare(`SELECT * FROM ${table}`).all();
  return { app, db, sent, clock, call, ask, enter, rows };
}
const wrong = (code) => String((Number(code) + 1) % 1e6).padStart(6, '0');

test('sign in: code by email, session cookie, save, sign out', async (t) => {
  const s = await server(t);
  assert.equal((await s.call('GET', 'me')).status, 401);
  const a = await s.enter(' Zoe@Example.com ');
  assert.equal(s.sent[0].email, 'zoe@example.com');
  assert.match(s.sent[0].code, /^\d{6}$/);
  for (const flag of ['__Host-kikvsgrip=', 'HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) assert.ok(a.cookie.includes(flag), flag);
  assert.deepEqual([a.data.email, a.data.version, a.data.save], ['zoe@example.com', 0, null]);
  assert.equal((await s.call('PUT', 'save', { version: 0, save: { days: {}, theme: 'night' } }, { cookie: a.jar })).data.version, 1);
  const b = await s.enter('zoe@example.com'); // another device, same account
  assert.deepEqual([b.data.id, b.data.save.theme, s.rows('players').length], [a.data.id, 'night', 1]);
  assert.equal((await s.call('POST', 'logout', {}, { cookie: a.jar })).status, 200);
  assert.equal((await s.call('GET', 'me', undefined, { cookie: a.jar })).status, 401);
  assert.equal((await s.call('GET', 'me', undefined, { cookie: b.jar })).headers.get('cache-control'), 'no-store');
  s.clock.t += LIMITS.session + 1;
  assert.equal((await s.call('GET', 'me', undefined, { cookie: b.jar })).status, 401, 'a session ends');
});

test('a code: one use, ten minutes, five tries, for its own email', async (t) => {
  const s = await server(t), login = (email, code, ip) => s.call('POST', 'login', { email, code }, { ip });
  await s.ask('a@b.co');
  const { code } = s.sent[0];
  assert.equal((await login('other@b.co', code)).data.error, 'expired');
  assert.equal((await login('a@b.co', wrong(code))).data.error, 'code');
  assert.equal((await login('a@b.co', code)).status, 200);
  assert.equal((await login('a@b.co', code)).data.error, 'expired', 'only once');
  s.clock.t += MIN; await s.ask('a@b.co');
  s.clock.t += LIMITS.codeLife;
  assert.equal((await login('a@b.co', s.sent[1].code)).data.error, 'expired', 'too late');
  await s.ask('a@b.co');
  for (let i = 1; i <= 5; i++) assert.equal((await login('a@b.co', wrong(s.sent[2].code), `2.2.2.${i}`)).data.error, i < 5 ? 'code' : 'expired');
  assert.equal((await login('a@b.co', s.sent[2].code)).data.error, 'expired', 'no sixth try');
  s.clock.t += MIN; await s.ask('a@b.co'); s.clock.t += MIN; await s.ask('a@b.co');
  assert.equal((await login('a@b.co', s.sent[3].code)).data.error, 'code', 'a new code replaces the old one');
});

test('limits: per email, per visitor, per day for everyone', async (t) => {
  const s = await server(t);
  assert.equal((await s.ask('a@b.co')).status, 200);
  assert.deepEqual((await s.ask('a@b.co', { ip: '3.3.3.3' })).data, { error: 'wait', seconds: 60 });
  for (let i = 0; i < 9; i++) assert.equal((await s.ask(`p${i}@b.co`)).status, 200);
  assert.equal((await s.ask('last@b.co')).status, 429);
  assert.equal((await s.ask('last@b.co', { ip: '4.4.4.4' })).status, 200);
  let given = 1;
  for (let i = 0; i < 200; i++) { s.clock.t += 5 * MIN; given += (await s.ask('a@b.co', { ip: `5.5.5.${i}` })).status === 200; }
  assert.equal(given, LIMITS.perEmailDay, 'ten a day for one email');
  let all = 0;
  for (let i = 0; i < 300; i++) all += (await s.ask(`q${i}@b.co`, { ip: `7.7.${i}.1` })).status === 200;
  assert.ok(s.sent.length <= LIMITS.mailsPerDay && all < 300, `${s.sent.length} emails`);
  assert.equal((await s.ask('z@b.co', { ip: '8.8.8.8' })).data.error, 'busy');
  let tries = 0;
  while ((await s.call('POST', 'login', { email: 'z@b.co', code: '000000' }, { ip: '9.9.9.9' })).status !== 429) tries++;
  assert.equal(tries, LIMITS.loginsPerIpHour);
});

test('nothing without consent, a real email, or from another site', async (t) => {
  const s = await server(t);
  for (const body of [{ age: false, consent: true }, { age: true }, { age: 'true', consent: 'true' }]) assert.equal((await s.call('POST', 'code', { email: 'a@b.co', ...body })).data.error, 'consent');
  for (const email of ['', 'a', 'a@b', 'a b@c.co', 'a@b..co', 'a@b.co\nBcc: x@y.co', 'a@b.co,c@d.co', '<a@b.co>', null, 5, ['a@b.co'], 'x'.repeat(65) + '@b.co', 'a@' + 'b'.repeat(260) + '.co']) assert.equal(cleanEmail(email), null, String(email));
  for (const email of ['a@b.co', 'first.last+game@mail.example.org', 'é@exemple.fr']) assert.equal(cleanEmail(email), email);
  assert.equal((await s.call('POST', 'code', { email: 'a@b.co', age: true, consent: true }, { headers: { origin: 'https://evil.example' } })).status, 403);
  assert.equal((await s.call('POST', 'code', 'email=a@b.co', { headers: { 'content-type': 'text/plain' } })).status, 415);
  assert.equal((await s.call('POST', 'code', '{oops')).status, 400);
  assert.equal((await s.call('POST', 'code', 'null')).status, 400);
  assert.equal((await s.call('GET', 'players')).status, 404);
  assert.equal(s.sent.length + s.rows('codes').length + s.rows('players').length, 0);
});

test('a save: only its owner, never over a newer one, not too big', async (t) => {
  const s = await server(t);
  const a = await s.enter('a@b.co'), b = await s.enter('b@b.co');
  const put = (who, version, save) => s.call('PUT', 'save', { version, save }, { cookie: who.jar });
  assert.equal((await put(a, 0, { days: { x: 1 } })).status, 200);
  assert.equal((await put(a, 0, { days: { y: 1 } })).status, 409);
  assert.equal((await s.call('GET', 'me', undefined, { cookie: b.jar })).data.save, null);
  assert.equal((await put(a, 1, { days: 'x'.repeat(LIMITS.save) })).status, 413);
  assert.equal((await put(a, 1, { days: 'x'.repeat(LIMITS.save * 3) })).status, 413);
  for (const bad of [null, [], 'text', 5]) assert.equal((await put(a, 1, bad)).status, 400);
  assert.equal((await s.call('PUT', 'save', { version: 0, save: {} })).status, 401);
  assert.deepEqual((await s.call('GET', 'me', undefined, { cookie: a.jar })).data.save, { days: { x: 1 } });
});

test('deleting the account leaves nothing; an unused one goes by itself', async (t) => {
  const s = await server(t);
  const a = await s.enter('a@b.co'), twin = await s.enter('a@b.co'), b = await s.enter('b@b.co');
  assert.equal((await s.call('DELETE', 'me', {}, { cookie: a.jar })).status, 200);
  assert.equal((await s.call('GET', 'me', undefined, { cookie: twin.jar })).status, 401, 'signed out everywhere');
  assert.ok(!JSON.stringify([s.rows('players'), s.rows('sessions'), s.rows('codes')]).includes('a@b.co'));
  assert.deepEqual([s.rows('players').length, s.rows('sessions').length], [1, 1]);
  s.clock.t += LIMITS.unused - DAY; s.app.sweep(); assert.equal(s.rows('players').length, 1);
  s.clock.t += 2 * DAY; s.app.sweep(); assert.equal(s.rows('players').length + s.rows('sessions').length, 0);
  assert.ok(b);
});

test('nothing in clear in the database: codes and sessions', async (t) => {
  const s = await server(t);
  const a = await s.enter('a@b.co');
  s.clock.t += MIN; await s.ask('a@b.co');
  const all = JSON.stringify([s.rows('codes'), s.rows('sessions'), s.rows('players')]);
  assert.ok(!all.includes(s.sent.at(-1).code) && !all.includes(a.jar.split('=')[1]) && !all.includes('1.1.1.1'));
  assert.throws(() => createApp({ db: new DatabaseSync(':memory:'), origin: ORIGIN, secret: 'short', sendCode() {} }), /32/);
});

test('email: a failure is said and can be tried again at once; the request Brevo expects', async (t) => {
  let works = false;
  const s = await server(t, { sendCode: async () => { if (!works) throw new Error('down'); } });
  t.mock.method(console, 'error', () => {});
  assert.equal((await s.ask('a@b.co')).data.error, 'mail');
  assert.ok(!console.error.mock.calls.flatMap((c) => c.arguments).join().includes('a@b.co'), 'no address in the logs');
  works = true;
  assert.equal((await s.ask('a@b.co')).status, 200);
  let seen;
  const send = (ok) => brevo({ key: 'k', from: 'game@example.com', fetch: async (url, o) => { seen = { url, ...o }; return { ok, status: ok ? 201 : 401 }; } });
  await send(true)('a@b.co', '012345');
  const body = JSON.parse(seen.body);
  assert.deepEqual([seen.url, seen.headers['api-key'], body.sender.email, body.to], ['https://api.brevo.com/v3/smtp/email', 'k', 'game@example.com', [{ email: 'a@b.co' }]]);
  for (const part of ['subject', 'textContent', 'htmlContent']) assert.ok(body[part].includes('012345'), part);
  assert.deepEqual(Object.keys(message('1')), ['subject', 'textContent', 'htmlContent']);
  await assert.rejects(send(false)('a@b.co', '012345'), /401/);
});

test('accounts are only switched on with someone to write to', () => {
  assert.ok(!CONFIG.accounts || (CONFIG.privacy?.title && /@/.test(CONFIG.privacy?.email)));
});

/* ---------- bringing devices together ---------- */
const empty = () => ({ days: {}, streak: { count: 0, last: null }, progress: null, total: { shows: 0, points: 0, best: 0, streak: 0, games: {} } });
const iso = (n) => new Date(Date.UTC(2027, 0, 1) + n * DAY).toISOString().slice(0, 10);
const copy = (x) => JSON.parse(JSON.stringify(x));

test('merge: whatever the order, devices end with the true numbers', () => {
  let seed = 5;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let game = 0; game < 300; game++) {
    let cloud = null;
    const devices = [0, 1, 2].map(() => ({ state: empty(), base: null }));
    const truth = { shows: {}, extras: {} }; // what counts: the first copy that reaches the server
    const sync = (d) => {
      const merged = merge(copy(d.state), cloud, d.base);
      for (const [date, x] of Object.entries(d.state.days)) truth.shows[date] ??= x;
      for (const [f, x] of Object.entries(d.state.extra?.done ?? {})) truth.extras[`${d.state.extra.date} ${f}`] ??= x;
      cloud = copy(merged); d.state = copy(merged); d.base = copy(merged);
    };
    for (let day = 0; day < 12; day++) {
      const date = iso(day);
      for (let step = 0; step < 6; step++) {
        const d = devices[Math.floor(rnd() * 3)], marks = [rnd(), rnd(), rnd()].map((x) => +(x > 0.4)), f = FAMILIES[Math.floor(rnd() * 5)];
        if (d.state.extra?.date !== date) d.state.extra = { date, done: {}, progress: {} };
        const what = rnd();
        if (what < 0.3 && !d.state.days[date]) d.state = finishDay(d.state, date, { score: 1 + Math.floor(rnd() * 999), rounds: [{ family: f, points: 1, marks }] });
        else if (what < 0.6 && !d.state.extra.done[f]) { d.state.extra.done[f] = { points: 1, marks }; d.state.total.games = addMarks(d.state.total.games, f, marks); } else sync(d);
      }
      devices.forEach(sync); // everyone is online at the end of the day
    }
    devices.forEach(sync);
    const shows = Object.values(truth.shows), games = {};
    for (const x of shows) Object.assign(games, addMarks(games, x.rounds[0].family, x.rounds[0].marks));
    for (const [k, x] of Object.entries(truth.extras)) Object.assign(games, addMarks(games, k.split(' ')[1], x.marks));
    const played = Object.keys(truth.shows).sort();
    let run = 0, last = null;
    for (const p of played) { run = last && Date.parse(p) - Date.parse(last) === DAY ? run + 1 : 1; last = p; }
    for (const d of devices) {
      assert.equal(d.state.total.shows, shows.length, `game ${game}: shows`);
      assert.equal(d.state.total.points, shows.reduce((n, x) => n + x.score, 0), `game ${game}: points`);
      assert.deepEqual(Object.fromEntries(Object.entries(d.state.total.games).sort()), Object.fromEntries(Object.entries(games).sort()), `game ${game}: games`);
      assert.deepEqual(d.state.streak, { count: run, last }, `game ${game}: streak`);
      assert.deepEqual(d.state.days, truth.shows);
    }
  }
});

test('merge: first sign-in, long streaks, settings, games under way', () => {
  const day = (score) => ({ score, rounds: [{ family: 'reveal', points: score, marks: [1, 0, 1] }] });
  const play = (state, from, to) => { for (let n = from; n <= to; n++) state = finishDay(state, iso(n), day(500 + n)); return state; };
  const phone = play(empty(), 0, 59), same = copy(phone);
  assert.equal(merge(phone, null, null), phone, 'a new account starts with the numbers of this browser');
  assert.deepEqual(merge(copy(phone), same, same).total, phone.total, 'nothing new, nothing counted twice');
  // 60 days on the phone, then the next day on a computer that had never been played on
  const computer = merge(play(empty(), 60, 60), copy(phone), null);
  assert.deepEqual([computer.streak, computer.total.shows, computer.total.streak, computer.total.best], [{ count: 61, last: iso(60) }, 61, 61, 560]);
  assert.ok(Object.keys(computer.days).length <= 31);
  // a day missed in between: the streak starts again
  assert.equal(merge(play(empty(), 61, 61), copy(phone), null).streak.count, 1);
  // looks: a change made here wins, otherwise the account's
  assert.equal(merge({ ...empty(), theme: 'day' }, { ...empty(), theme: 'night' }, { ...empty(), theme: 'day' }).theme, 'night');
  assert.equal(merge({ ...empty(), theme: 'street' }, { ...empty(), theme: 'night' }, { ...empty(), theme: 'night' }).theme, 'street');
  assert.equal(merge({ ...empty(), motion: false }, { ...empty(), motion: true }, { ...empty(), motion: true }).motion, false);
  // a show under way here stays, unless it was finished elsewhere
  const under = { ...empty(), progress: { date: iso(3), results: [[1]] } };
  assert.deepEqual(merge(under, empty(), null).progress.results, [[1]]);
  assert.equal(merge(under, play(empty(), 3, 3), null).progress, null);
});
