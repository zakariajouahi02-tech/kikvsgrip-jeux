import { CONFIG, FAMILIES, THEMES } from './config.js';
import { T } from './text.js';
import { h, flag, picturesReady } from './dom.js';
import { kik, grip } from './characters.js';
import { buildShow, buildExtras, utcDate, msToNextShow } from './show.js';
import { assertClean } from './guard.js';
import { searcher } from './search.js';
import { questionScore, tally } from './score.js';
import { load, save, erase, addMarks, finishDay, finishDuel, streakOn, weekOf, noticeRead, readNotice } from './storage.js';
import { ROUNDS } from './rounds.js';
import { shareText, share } from './share.js';
import { merge } from './sync.js';
import { call, exchange, loadAccount, saveAccount } from './account.js';
import { readChallenge, challengeLink, marksByRound, isSame } from './challenge.js';

const app = document.getElementById('app');
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
// On a developer's machine only: ?date=2027-01-05 plays another day.
const today = () => (LOCAL && new URLSearchParams(location.search).get('date')) || utcDate();

// Accounts are switched on in config.js; on a developer's machine, ?accounts shows them.
const ACCOUNTS = CONFIG.accounts || (LOCAL && new URLSearchParams(location.search).has('accounts'));

let show, extras, byCode, search, searchPlayer, playerById, state, counts;
let match; // what is being played: the show of the day, a friend's show, or one game of the menu
let duel = null; // a friend's challenge: { show, score, marks }, marks round by round
let notice = null; // a word about the link the player came with
let leave = () => {}; // stops the timers of the current screen

document.documentElement.lang = T.lang;
document.title = T.title;

function screen(name, ...children) {
  leave();
  leave = () => {};
  document.body.dataset.screen = name;
  const main = h(`main.screen.${name}`, children);
  app.replaceChildren(main);
  scrollTo(0, 0);
  return main;
}

const bubble = (text, cls = '') => h(`p.bubble${cls}`, text);
const logo = (tag = 'p') => h(`${tag}.logo`, h('span', 'Kik'), h('small', 'vs'), h('span', 'Grip'));

/* ---------- the look, chosen by the player and kept in this browser ---------- */
const look = () => document.documentElement.dataset.theme;
function paintLook(name) {
  document.documentElement.dataset.theme = name;
  document.querySelector('meta[name=theme-color]').content = THEMES[name];
}
paintLook(look());
function paintMotion() {
  if (state.motion === false) document.documentElement.dataset.motion = 'off'; else delete document.documentElement.dataset.motion;
}
const looks = (cls = '') => {
  const names = Object.keys(THEMES);
  const choose = (name) => {
    paintLook(name);
    state.theme = name;
    save(state);
    syncSoon();
    buttons.forEach((b, i) => { b.setAttribute('aria-checked', names[i] === name); b.tabIndex = names[i] === name ? 0 : -1; });
  };
  const buttons = names.map((name, i) => h('button', {
    type: 'button', role: 'radio', 'aria-label': T.looks[name], 'aria-checked': String(name === look()), tabindex: name === look() ? 0 : -1, onclick: () => choose(name),
    onkeydown: (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const next = (i + step + names.length) % names.length;
      choose(names[next]); buttons[next].focus();
    },
  }, h(`i.${name}`), h('span', T.looks[name])));
  return h(`div.looks${cls}`, { role: 'radiogroup', 'aria-label': T.look }, buttons);
};

const topBar = () => h('div.top', looks('.small'), h('button.locker-button', { type: 'button', onclick: locker }, h('i', { html: kik('happy') }), T.locker));
const older = () => duel && duel.show !== show; // the friend played the show of another day
const played = (s) => state.days[s.date] ?? (s === show ? null : state.duels?.[s.date]);
const atRest = () => (older() ? (played(duel.show) ? duelResults() : home()) : played(show) ? results() : home()); // the page a player lands on

function openChallenge(countries, excluded, football) {
  const c = readChallenge(location.hash, show.date);
  if (!c) return;
  const s = c.gone || c.number === show.number ? show : buildShow(c.date, countries, excluded, football);
  const marks = c.gone ? null : marksByRound(c.marks, s.rounds);
  if (!marks) { notice = T.duelGone; return; }
  const mine = played(s);
  if (mine && state.sent?.includes(s.number) && isSame(mine, c)) { notice = T.duelOwn; return; }
  duel = { show: s, score: c.score, marks };
}

function closeChallenge() {
  duel = notice = null;
  history.replaceState(null, '', location.pathname + location.search);
}

/* ---------- the account: the same numbers on every device ---------- */
let account = null, syncError = null, syncing = null, syncTimer;
const signedIn = () => account && !account.out;

// Never blocks the game: without the server, everything goes on in this browser and is sent later.
function sync(first) {
  clearTimeout(syncTimer);
  if (!signedIn() && !first) return Promise.resolve();
  syncing = (syncing ?? Promise.resolve()).then(async () => {
    if (!signedIn()) return;
    const before = JSON.parse(JSON.stringify(state)), who = account;
    try {
      const r = await exchange(before, who, first);
      if (account !== who) return; // signed out in the meantime
      // Something may have been played while waiting; a game on screen keeps its own pieces.
      const playing = ['intro', 'game'].includes(document.body.dataset.screen);
      const now = merge(state, r.merged, before);
      state = playing ? { ...now, progress: state.progress, extra: state.extra, duel: state.duel } : now;
      ofToday();
      account = saveAccount(r.account);
      save(state);
      syncError = null;
      if (THEMES[state.theme]) paintLook(state.theme);
      paintMotion();
      if (document.body.dataset.screen === 'home' && !before.days[show.date] && state.days[show.date]) atRest(); // today's show was played elsewhere
    } catch (e) {
      syncError = e.code ?? 'other';
      if (e.code === 'signed-out' && account === who) account = saveAccount({ ...account, out: true });
      if (!e.code) console.error(e);
    }
  });
  return syncing;
}
function syncSoon() {
  clearTimeout(syncTimer);
  if (signedIn()) syncTimer = setTimeout(sync, 800);
}

// Back to a browser that knows nothing about the player.
function forget() {
  clearTimeout(syncTimer);
  account = saveAccount(null);
  state = erase();
  ofToday();
  notice = syncError = null;
  paintMotion();
  paintLook(Object.keys(THEMES)[0]);
}

const problem = (e) => {
  const p = T.problems[e.code] ?? T.problems.other;
  return typeof p === 'function' ? p(e.seconds) : p;
};
const privacyNote = () => h('details.panel.privacy', h('summary', T.privacy),
  h('ul', T.privacyLines.map((line) => h('li', line)), CONFIG.privacy ? h('li', T.privacyContact(CONFIG.privacy)) : null));

function signIn(email = '') {
  const field = h('input.field', { type: 'email', name: 'email', autocomplete: 'email', inputmode: 'email', autocapitalize: 'none', spellcheck: 'false', maxlength: 254, 'aria-label': T.emailLabel, placeholder: 'you@example.com' });
  field.value = email;
  const box = (text) => { const i = h('input', { type: 'checkbox' }); return [i, h('label.tick', i, h('span', text))]; };
  const [age, ageLabel] = box(T.ageBox), [consent, consentLabel] = box(T.consentBox);
  const status = h('p.problem', { role: 'alert' });
  const go = h('button.main-button', { type: 'submit' }, T.sendCode);
  screen('account',
    h('h1', T.account),
    h('p.tagline', T.accountPitch),
    h('form.panel', {
      novalidate: true,
      onsubmit: async (e) => {
        e.preventDefault();
        if (go.disabled) return;
        status.textContent = '';
        go.disabled = true; go.textContent = T.sending;
        try {
          await call('POST', 'code', { email: field.value, age: age.checked, consent: consent.checked });
          if (go.isConnected) enterCode(field.value.trim());
        } catch (e) { status.textContent = problem(e); }
        go.disabled = false; go.textContent = T.sendCode;
      },
    }, h('label.name', T.emailLabel, field), ageLabel, consentLabel, status, go),
    privacyNote(),
    h('button.second-button', { type: 'button', onclick: locker }, T.back));
}

function enterCode(email) {
  const field = h('input.field.code', { type: 'text', name: 'code', autocomplete: 'one-time-code', inputmode: 'numeric', maxlength: 6, 'aria-label': T.codeLabel, placeholder: '······' });
  const status = h('p.problem', { role: 'alert' });
  const go = h('button.main-button', { type: 'submit' }, T.codeGo);
  const again = h('button.second-button', { type: 'button', disabled: true });
  const form = h('form.panel', {
    novalidate: true,
    onsubmit: async (e) => {
      e.preventDefault();
      if (go.disabled || field.value.length < 6) return;
      status.textContent = '';
      go.disabled = true;
      try {
        const me = await call('POST', 'login', { email, code: field.value });
        if (account && account.id !== me.id) forget(); // this browser still had another player's numbers
        account = saveAccount(account?.id === me.id ? { ...account, out: false } : { id: me.id, email: me.email, version: me.version, base: null });
        await sync(me);
        locker();
      } catch (e) {
        status.textContent = problem(e);
        field.value = ''; field.focus();
        go.disabled = false;
      }
    },
  }, h('label.name', T.codeLabel, field), status, go);
  field.addEventListener('input', () => {
    field.value = field.value.replace(/\D/g, '').slice(0, 6);
    if (field.value.length === 6) form.requestSubmit();
  });
  screen('account', h('h1', T.account), h('p.tagline', T.codeSent(email)), form, again,
    h('button.second-button', { type: 'button', onclick: () => signIn(email) }, T.otherEmail));

  let id;
  const count = (seconds) => {
    const end = Date.now() + seconds * 1000;
    clearInterval(id);
    const beat = () => {
      const left = Math.ceil((end - Date.now()) / 1000);
      again.disabled = left > 0;
      again.textContent = left > 0 ? T.codeWait(left) : T.codeAgain;
      if (left <= 0) clearInterval(id);
    };
    id = setInterval(beat, 500);
    beat();
  };
  again.addEventListener('click', async () => {
    again.disabled = true; status.textContent = '';
    try { await call('POST', 'code', { email, age: true, consent: true }); count(60); } catch (e) { status.textContent = problem(e); count(e.seconds ?? 5); }
  });
  leave = () => clearInterval(id);
  count(60);
  field.focus({ preventScroll: true });
}

function accountPanel() {
  if (!ACCOUNTS) return null;
  if (!signedIn()) return h('section.panel.account-panel', h('h2', T.account), h('p', account ? T.signedOut : T.accountPitch),
    h('button.second-button', { type: 'button', onclick: () => signIn(account?.email) }, T.signIn));
  const status = h('p.problem', { role: 'alert' });
  const out = h('button.second-button', {
    type: 'button',
    onclick: async () => {
      out.disabled = true;
      await sync(); // what is new first goes to the account
      if (syncError && syncError !== 'signed-out') { status.textContent = problem({ code: 'offline' }); out.disabled = false; return; }
      try { await call('POST', 'logout'); } catch (e) { status.textContent = problem(e); out.disabled = false; return; }
      forget();
      home();
    },
  }, T.logOut);
  return h('section.panel.account-panel', h('h2', T.account), h('p.email', account.email), h('p', syncError ? T.notSynced : T.synced), status, out, h('p.note', T.logOutPitch));
}

/* ---------- start ---------- */
async function start() {
  screen('wait', h('p.loading', T.loading));
  try {
    const [data, excluded, football] = await Promise.all(['data/countries.json', 'data/excluded.json', 'data/players.json'].map(async (url) => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      return r.json();
    }));
    const { countries } = data;
    assertClean(countries.map((c) => ({ code: c.code, name: c.name, aliases: c.aliases, neighbours: c.neighbours })), excluded, 'countries.json');
    const { players, nations } = football;
    assertClean({ players, nations }, excluded, 'players.json');
    byCode = Object.fromEntries(countries.map((c) => [c.code, c]));
    for (const [code, name] of Object.entries(nations)) byCode[code] = { code, name };
    playerById = Object.fromEntries(players.map((p) => [p.id, p]));
    searchPlayer = searcher(players.map((p) => ({ ...p, code: p.id })));
    search = searcher(countries);
    show = buildShow(today(), countries, excluded, football);
    extras = buildExtras(show, countries, excluded, football);
    counts = show.rounds.map((r) => r.questions.length);
    state = load();
    ofToday();
    if (ACCOUNTS) account = loadAccount();
    // Numbers from the other devices first, but nobody waits long for them.
    if (signedIn()) await Promise.race([sync(), new Promise((ok) => setTimeout(ok, 2500))]);
    openChallenge(countries, excluded, football);
    atRest();
    cookies();
  } catch (e) {
    console.error(e);
    screen('wait', h('p.loading', T.error), h('button.main-button', { type: 'button', onclick: () => location.reload() }, T.reload));
  }
}

// Once, at the first launch: what is saved here. Nothing in the game needs a yes or a no: it has no optional cookie.
// If one is ever added (ads, statistics), it needs a real choice, Accept or Refuse, and stays off until then.
function cookies() {
  const version = ACCOUNTS ? 2 : 1;
  if (noticeRead() >= version) return;
  const box = h('dialog.cookies', { 'aria-labelledby': 'cookies-title', onclose: () => { readNotice(version); box.remove(); } },
    h('h2', { id: 'cookies-title' }, T.cookies),
    h('p', T.cookiesText), ACCOUNTS ? h('p', T.cookiesAccount) : null, h('p.note', T.cookiesMore),
    h('button.main-button', { type: 'button', onclick: () => box.close() }, T.cookiesOk));
  document.body.append(box);
  box.showModal();
}

function ofToday() {
  if (state.progress?.date !== show.date) state.progress = null;
  if (state.extra?.date !== show.date) state.extra = { date: show.date, done: {}, progress: {} };
}

/* ---------- home ---------- */
function home() {
  screen('home',
    topBar(),
    logo('h1'),
    h('p.tagline', T.tagline),
    h('div.duo',
      h('div.who', bubble(duel ? T.duelHomeKik : T.homeKik, '.left'), h('div', { html: kik('determined', [0.6, 0]) })),
      h('div.who', bubble(duel ? T.duelHomeGrip(duel.score) : T.homeGrip, '.right'), h('div', { html: grip('smug', [-0.8, 0.3]) }))),
    h('div.ticket',
      duel ? h('h2', T.duelTitle(duel.score)) : h('p.show-number', T.showNumber(show.number), h('span', T.date(show.date))),
      h('p', duel ? T.duelPitch(duel.show.number, T.date(duel.show.date)) : notice ?? T.homePitch),
      older() ? duelButton() : showButton(duel && T.duelPlay),
      older() ? todayButton('second') : menuButton()),
    weekOf(state, show.date).total > 0 ? week() : null);
}

const showButton = (text, cls = 'main') => h(`button.${cls}-button`, {
  type: 'button',
  onclick: () => {
    if (today() !== show.date) return location.reload(); // a new day has started
    if (older()) closeChallenge();
    match = {
      rounds: show.rounds, counts, tag: (round) => T.roundOf(round + 1, counts.length), quit: home, finish,
      get progress() { return (state.progress ??= { date: show.date, results: [] }); },
    };
    resume();
  },
}, state.progress?.results.length ? T.resume : text || T.play);
// From a friend's older show back to the show of the day.
const todayButton = (cls) => (played(show)
  ? h(`button.${cls}-button`, { type: 'button', onclick: () => { closeChallenge(); results(); } }, T.todayScore)
  : showButton(null, cls));
const duelButton = () => {
  const { show: s } = duel, mine = () => (state.duel?.date === s.date ? state.duel : null);
  return h('button.main-button', {
    type: 'button',
    onclick: () => {
      const counts = s.rounds.map((r) => r.questions.length);
      match = {
        rounds: s.rounds, counts, tag: (round) => T.roundOf(round + 1, counts.length), quit: home,
        finish: () => {
          state = finishDuel(state, s.date, dayOf(s, mine().results, counts), show.date, CONFIG.challengeDays);
          save(state);
          syncSoon();
          duelResults();
        },
        get progress() { return mine() ?? (state.duel = { date: s.date, results: [] }); },
      };
      resume();
    },
  }, mine()?.results.length ? T.resume : T.duelPlay);
};
const menuButton = (text = T.pick) => h('button.second-button', { type: 'button', onclick: menu }, text);

// Starts, or carries on where the player left.
function resume() {
  const { counts, progress: p } = match;
  const round = p.results.length - 1;
  if (round < 0) return intro(0);
  if (p.results[round].length >= counts[round]) return round + 1 < counts.length ? intro(round + 1) : match.finish();
  play(round, p.results[round].length);
}

/* ---------- menu: one go a day at each game ---------- */
const PICTURES = {
  reveal: () => [flag('br', ''), h('div.bits', [1, 0, 1, 0, 1, 1].map((on) => h(on ? 'i.on' : 'i')))],
  equation: () => [flag('fr', ''), h('b', '×'), flag('jp', '')],
  letters: () => [...'P?RU'].map((l) => h(l === '?' ? 'b.gap' : 'b', l)),
  bigger: () => [flag('ca', ''), flag('ch', '')],
  player: () => [h('b', '?'), h('div.lines', h('i'), h('i'), h('i'))],
};

function menu() {
  if (today() !== show.date) return location.reload(); // a new day has started
  const { done, progress } = state.extra, left = FAMILIES.some((f) => !done[f]);
  screen('menu',
    h('h1', T.pick),
    h('p.tagline', left ? T.pickPitch : T.pickDone),
    topBar(),
    h('div.cards', FAMILIES.map((family) => {
      const t = T.rounds[family], over = done[family];
      return h(`button.card${over ? '.over' : ''}`, { type: 'button', disabled: !!over, 'data-family': family, onclick: () => pick(family) },
        h(`span.picture.${family}`, { 'aria-hidden': 'true' }, PICTURES[family]()),
        h('strong', t.name), h('span.short', t.short),
        h('span.state', over ? T.doneCard(over.points) : progress[family]?.results.length ? T.resumeCard : T.playCard));
    })),
    videos(),
    h('button.second-button', { type: 'button', onclick: atRest }, T.back));
}

function pick(family) {
  if (today() !== show.date) return location.reload();
  const round = extras.find((x) => x.family === family);
  match = {
    rounds: [round], counts: [round.questions.length], tag: () => T.pickTag, quit: menu, finish: () => pickResults(family),
    get progress() { return (state.extra.progress[family] ??= { results: [] }); },
  };
  resume();
}

function pickResults(family) {
  const { results: marks } = match.progress, { total } = tally(marks, match.counts);
  state.extra.done[family] = { points: total, marks: marks[0].map((m) => +(m > 0)) };
  state.total.games = addMarks(state.total.games, family, state.extra.done[family].marks);
  delete state.extra.progress[family];
  save(state);
  syncSoon();
  screen('results',
    h('section.score-card',
      h('p.eyebrow', T.rounds[family].name),
      h('h1', T.fullTime),
      ...scoreLines(total),
      h('div.tally', marksRow(state.extra.done[family].marks))),
    h('section.after',
      FAMILIES.some((f) => !state.extra.done[f])
        ? h('button.main-button', { type: 'button', onclick: menu }, T.pickMore)
        : h('p.verdict', T.pickDone),
      state.days[show.date] ? null : showButton(),
      videos(),
      FAMILIES.some((f) => !state.extra.done[f]) ? null : menuButton(T.back)));
}

// An invitation, not a condition: YouTube forbids rewarding people for a view.
const videos = () => h('div.videos',
  h('h2', T.videosTitle), h('p', T.videosPitch),
  h('a.second-button', { href: CONFIG.longVideos, target: '_blank', rel: 'noopener' }, T.videos));

/* ---------- round intro ---------- */
function intro(round) {
  const { family } = match.rounds[round], t = T.rounds[family];
  screen('intro',
    h('p.eyebrow', match.tag(round)),
    h('h1.round-name', t.name),
    h('div.presenter', bubble(t.grip, '.down'), h('div', { html: grip('smug', [0, 0.3]) })),
    h('p.how', t.how),
    h('button.main-button', { type: 'button', onclick: () => play(round, 0) }, T.start),
    h('button.second-button', { type: 'button', onclick: () => match.quit() }, T.back)).querySelector('.main-button').focus({ preventScroll: true });
}

/* ---------- one question ---------- */
async function play(round, index) {
  const { counts } = match, { family, questions } = match.rounds[round], q = questions[index], t = T.rounds[family], game = ROUNDS[family];
  const p = match.progress;
  p.results[round] ??= [];
  const before = p.now?.round === round && p.now?.index === index ? p.now : { elapsed: 0, wrong: 0 };

  const bar = h('i');
  const timer = h('div.timer', { role: 'timer', 'aria-label': T.timeLeft }, bar);
  const say = h('p.say', { role: 'status' });
  const stamp = h('div.stamp', { 'aria-hidden': 'true' });
  const goal = h('div.net');
  const controls = h('div.controls');
  const quit = h('button.quit', { type: 'button', 'aria-label': T.quit, onclick: () => { pause(); keep(); match.quit(); } }, '✕');
  const host = h('div.host', h('div.face', { html: grip('smug', [0.8, 0.3]) }), bubble(t.ask), quit);
  const react = h('section.react.idle', { 'aria-live': 'polite' }, h('div.face', { html: kik('determined', [-0.6, 0]) }));
  const dots = questions.map((_, i) => h(`i.dot${i < index ? (p.results[round][i] > 0 ? '.good' : '.bad') : i === index ? '.now' : ''}`));
  const points = h('span.points', T.points(tally(p.results, counts).total));
  const main = screen('game',
    h('header.bar', h('h1', t.name), h('span.dots', { 'aria-label': `${index + 1} / ${questions.length}`, role: 'img' }, dots), points),
    timer, host, h('div.goal', goal, stamp), say, controls, react);
  main.dataset.family = family;

  // The clock stops while the tab is hidden.
  let base = before.elapsed, since = null, frame = 0, lastSave = 0;
  const elapsed = () => base + (since === null ? 0 : (performance.now() - since) / 1000);
  const keep = () => { if (!ctx.over) { p.now = { round, index, elapsed: elapsed(), wrong: ctx.wrong }; save(state); } };
  const pause = () => { base = elapsed(); since = null; cancelAnimationFrame(frame); };
  const run = () => { if (!ctx.over && since === null && !document.hidden) { since = performance.now(); frame = requestAnimationFrame(tick); } };
  const onVisible = () => { if (document.hidden) { pause(); keep(); } else run(); };

  const ctx = {
    goal, controls, byCode, search, playerById, searchPlayer, elapsed, wrong: before.wrong, over: false,
    say: (text) => { say.textContent = text; },
    miss: () => {
      ctx.wrong += 1;
      goal.parentElement.classList.remove('shake');
      void goal.offsetWidth; // restarts the animation
      goal.parentElement.classList.add('shake');
      keep();
      return CONFIG[family].tries - ctx.wrong;
    },
    finish: ({ correct, speed = 0, note, late }) => {
      if (ctx.over) return;
      pause();
      ctx.over = true;
      stop();
      const mark = questionScore({ correct, speed, wrong: ctx.wrong });
      const was = tally(p.results, counts).total;
      p.results[round][index] = mark;
      delete p.now;
      save(state);
      const total = tally(p.results, counts).total;
      points.textContent = T.points(total);
      dots[index].className = `dot ${correct ? 'good' : 'bad'}`;
      say.textContent = '';
      main.classList.add('answered');
      host.replaceChildren(h('div.face', { html: grip(correct ? 'panicked' : 'smug', [0.8, 0.3]) }), bubble(t.ask), quit);
      stamp.className = `stamp ${correct ? 'good' : 'bad'}`;
      stamp.replaceChildren(h('div', { html: correct ? kik('cheer') : grip('smug') }), h('b', correct ? T.goal : T.saved));
      const lines = correct ? T.kikGood : T.kikBad;
      const lastQuestion = index + 1 === questions.length, lastRound = round + 1 === counts.length;
      const next = h('button.main-button', {
        type: 'button',
        onclick: () => (!lastQuestion ? play(round, index + 1) : lastRound ? match.finish() : intro(round + 1)),
      }, !lastQuestion ? T.next : lastRound ? T.toResults : T.nextRound);
      react.className = `react ${correct ? 'good' : 'bad'}`;
      react.replaceChildren(
        h('div.face', { html: kik(correct ? (speed > 0.6 ? 'cheer' : 'happy') : 'shocked') }),
        h('div.bubble',
          h('strong', late ? T.timeUp : lines[(show.number + round * 3 + index) % lines.length]),
          h('b.gain', `+${total - was}`),
          h('span', note)),
        next);
      next.focus({ preventScroll: true });
    },
  };

  const play_ = game.mount(ctx, q);
  const tick = () => {
    if (ctx.over) return;
    const s = elapsed(), left = Math.max(0, 1 - s / game.limit);
    bar.style.transform = `scaleX(${left})`;
    timer.classList.toggle('low', left < 0.25);
    play_.tick?.();
    if (s - lastSave > 1) { lastSave = s; keep(); }
    if (left <= 0) return play_.timeout();
    frame = requestAnimationFrame(tick);
  };
  const stop = () => {
    cancelAnimationFrame(frame);
    document.removeEventListener('visibilitychange', onVisible);
    removeEventListener('pagehide', keep);
  };
  leave = () => { ctx.over = true; stop(); };
  document.addEventListener('visibilitychange', onVisible);
  addEventListener('pagehide', keep);
  bar.style.transform = `scaleX(${Math.max(0, 1 - before.elapsed / game.limit)})`;
  goal.classList.add('loading');
  await picturesReady(goal);
  goal.classList.remove('loading');
  if (ctx.over) return;
  // A keyboard that pops up by itself would hide half of a phone's screen: only focus with a mouse.
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) play_.focus?.focus({ preventScroll: true });
  run();
}

/* ---------- end ---------- */
function dayOf(s, marks, counts) {
  const { rounds, total } = tally(marks, counts);
  return { score: total, rounds: s.rounds.map((r, i) => ({ family: r.family, points: rounds[i], marks: marks[i].map((m) => +(m > 0)) })) };
}

function finish() {
  if (notice) closeChallenge(); // it has been read
  state = finishDay(state, show.date, dayOf(show, state.progress.results, counts));
  save(state);
  syncSoon();
  results();
}

const marksRow = (marks) => h('span.marks', { role: 'img', 'aria-label': T.marks(marks.filter(Boolean).length, marks.length) }, marks.map((m) => h('i', { html: m ? kik('happy') : grip('smug') })));

function scoreLines(score) {
  const well = score >= 700, badly = score < 450;
  return [
    h('div.scoreline',
      h('div', { html: kik(well ? 'cheer' : badly ? 'shocked' : 'happy') }),
      h('p.score', String(score), h('small', T.outOf)),
      h('div', { html: grip(well ? 'panicked' : badly ? 'smug' : 'grumpy') })),
    h('p.verdict', T.verdict(score))];
}

// The score of a show; next to the friend's when there is a challenge.
function scoreCard(s, day) {
  const vs = duel?.show === s ? duel : null;
  const copied = h('p.copied', { role: 'status' });
  const text = shareText(day, s.number, vs ? T.shareBackLine(day.score, vs.score) : T.shareLine, challengeLink(location.origin + location.pathname, s.number, day));
  const good = (marks) => marks.filter(Boolean).length;
  const gap = vs && day.score - vs.score;
  return h('section.score-card',
    h('p.eyebrow', `${T.showNumber(s.number)}, ${T.date(s.date)}`),
    h('h1', !vs ? T.fullTime : gap > 0 ? T.duelWin : gap === 0 ? T.duelTie : gap > -100 ? T.duelLose : T.duelLost),
    ...(vs ? [h('div.panel.versus',
      h('div.duel-score',
        h('div', { html: kik(gap > 0 ? 'cheer' : gap === 0 ? 'happy' : 'shocked') }),
        h('p', h('b', String(day.score)), h('span', T.you)),
        h('i', '–'),
        h('p', h('b', String(vs.score)), h('span', T.friend)),
        h('div', { html: grip(gap > 0 ? 'panicked' : gap === 0 ? 'grumpy' : 'smug') })),
      h('ul', day.rounds.map((r, i) => h('li',
        h('b', { 'aria-label': T.marks(good(r.marks), r.marks.length) }, `${good(r.marks)}/${r.marks.length}`),
        h('span', T.rounds[r.family].name),
        h('b', { 'aria-label': T.friendMarks(good(vs.marks[i]), r.marks.length) }, `${good(vs.marks[i])}/${r.marks.length}`)))))]
      : [...scoreLines(day.score), h('ul.rounds', day.rounds.map((r) => h('li',
        h('span.label', T.rounds[r.family].name),
        marksRow(r.marks),
        h('span.pts', T.points(r.points)))))]),
    h('button.main-button', {
      type: 'button',
      onclick: async () => {
        const how = await share(text, T.shareTitle(s.number, day.score));
        if (how === 'cancelled') return;
        state.sent = [...new Set([...(state.sent ?? []), s.number])].slice(-20); // to know this link again if the player opens it
        save(state);
        if (how === 'copied') copied.textContent = T.copied;
        if (how === 'failed') {
          const box = h('textarea.share-text', { readonly: true, rows: 9 });
          box.value = text;
          copied.replaceChildren(T.copyFailed, box);
          box.select();
        }
      },
    }, vs ? T.shareBack : T.share),
    copied);
}

// The end of a friend's older show: the score of the day stays apart.
function duelResults() {
  const s = duel.show;
  screen('results', topBar(), scoreCard(s, played(s)), h('section.after', todayButton('main'), menuButton()));
}

function results() {
  const day = state.days[show.date], streak = streakOn(state, show.date);
  const clock = h('b.clock', { role: 'timer' });
  const nextBox = h('div.next-show', h('span', T.nextShow), clock);
  screen('results',
    topBar(),
    notice ? h('p.notice', { role: 'status' }, notice) : null,
    scoreCard(show, day),
    h('section.after',
      menuButton(),
      nextBox,
      week(streak),
      h('a.second-button.youtube', { href: CONFIG.youtube, target: '_blank', rel: 'noopener' }, T.subscribe)));

  const beat = () => {
    if (today() !== show.date) {
      clearInterval(id);
      nextBox.replaceChildren(h('span', T.newShowReady), h('button.main-button', { type: 'button', onclick: () => location.reload() }, T.playNew));
      return;
    }
    const s = Math.floor(msToNextShow() / 1000);
    clock.textContent = [s / 3600, (s / 60) % 60, s % 60].map((v) => String(Math.floor(v)).padStart(2, '0')).join(':');
  };
  const id = setInterval(beat, 1000);
  leave = () => clearInterval(id);
  beat();
}

function week(streak = streakOn(state, show.date)) {
  const w = weekOf(state, show.date);
  return h('div.week',
    h('div.week-head', h('h2', T.week), h('b', T.weekTotal(w.total)), streak ? h('span.streak', T.streak(streak)) : null),
    h('ol', w.days.map((d, i) => {
      const fill = h('i');
      fill.style.height = `${(d.score ?? 0) / 10}%`;
      return h(`li${d.today ? '.today' : ''}`, h('span.val', d.score === null ? '' : String(d.score)), h('span.col', fill), h('span.day', T.weekdays[i]));
    })),
    signedIn() ? null : h('p.note', T.weekNote));
}

/* ---------- the player's own page: numbers, settings, data ---------- */
function locker() {
  if (today() !== show.date) return location.reload();
  const { total } = state, games = FAMILIES.map((f) => [f, ...(total.games[f] ?? [0, 0])]);
  const goals = games.reduce((n, [, good]) => n + good, 0), all = games.reduce((n, [, , asked]) => n + asked, 0);
  const tile = (label, value) => h('li', h('b', value), h('span', label));

  const motion = h('button.switch', {
    type: 'button', role: 'switch', 'aria-checked': String(state.motion !== false), 'aria-label': T.motion,
    onclick: () => {
      state.motion = state.motion === false;
      save(state);
      motion.setAttribute('aria-checked', state.motion);
      motion.lastChild.textContent = state.motion ? T.on : T.off;
      paintMotion();
      syncSoon();
    },
  }, h('i'), h('span', state.motion === false ? T.off : T.on));

  // Two steps, so that nobody loses a streak by accident.
  const danger = h('div.danger'), mine = signedIn();
  const ask = () => {
    const no = h('button.second-button', { type: 'button', onclick: () => { offer(); danger.firstChild.focus(); } }, mine ? T.removeNo : T.eraseNo);
    const status = h('p.problem', { role: 'alert' });
    danger.replaceChildren(h('p', { role: 'alert' }, mine ? T.removeSure : T.eraseSure), status, h('button.second-button.erase', {
      type: 'button',
      onclick: async (e) => {
        if (mine) {
          e.target.disabled = true;
          try { await call('DELETE', 'me'); } catch (err) { status.textContent = problem(err); e.target.disabled = false; return; }
        }
        forget();
        home();
      },
    }, mine ? T.removeYes : T.eraseYes), no);
    no.focus();
  };
  const offer = () => danger.replaceChildren(h('button.second-button', { type: 'button', onclick: ask }, mine ? T.remove : T.erase));
  offer();

  screen('locker',
    h('h1', T.locker),
    h('p.tagline', all ? T.lockerPitch : T.lockerEmpty),
    all ? h('section.panel.numbers',
      h('div.duel-score',
        h('div', { html: kik(goals * 2 >= all ? 'cheer' : 'determined') }),
        h('p', h('b', String(goals)), h('span', T.kikGoals)),
        h('i', '–'),
        h('p', h('b', String(all - goals)), h('span', T.gripSaves)),
        h('div', { html: grip(goals * 2 >= all ? 'grumpy' : 'smug') })),
      h('ul.tiles',
        tile(T.shows, String(total.shows)),
        tile(T.best, String(total.best)),
        tile(T.average, String(total.shows ? Math.round(total.points / total.shows) : 0)),
        tile(T.bestStreak, String(total.streak)))) : (state.days[show.date] ? null : showButton()),
    all ? h('section.panel',
      h('h2', T.myGames),
      h('ul.skills', games.map(([family, good, asked]) => {
        const fill = h('i');
        fill.style.width = `${asked ? (good / asked) * 100 : 0}%`;
        return h('li', h('span.label', T.rounds[family].name), h('span.pts', asked ? T.ofQuestions(good, asked) : T.notYet), h('span.meter', { 'aria-hidden': 'true' }, fill));
      }))) : null,
    total.shows ? week() : null,
    accountPanel(),
    h('section.panel.settings',
      h('h2', T.settings),
      h('div.setting', h('span.label', T.lookLabel), looks()),
      h('div.setting', h('span.label', T.motion), motion)),
    h('section.panel.data', h('h2', T.data), h('p', mine ? T.accountNote : T.dataNote), danger),
    ACCOUNTS ? privacyNote() : null,
    h('button.main-button', { type: 'button', onclick: atRest }, T.back));
}

/* ---------- phone keyboard: keep the flag, the box and the matches in view ---------- */
const view = window.visualViewport;
if (view) {
  const fit = () => {
    const typing = document.activeElement?.matches?.('.guess') && view.height < (innerWidth < 700 ? 560 : 760) && !matchMedia('(hover: hover) and (pointer: fine)').matches;
    document.body.classList.toggle('typing', !!typing);
    document.documentElement.style.setProperty('--view', `${view.height}px`);
    document.documentElement.style.setProperty('--view-top', `${view.offsetTop}px`);
  };
  view.addEventListener('resize', fit);
  view.addEventListener('scroll', fit);
  document.addEventListener('focusin', fit);
  document.addEventListener('focusout', () => setTimeout(fit, 50));
}

addEventListener('hashchange', () => location.reload()); // a challenge opened in a tab where the game was already running
start();
