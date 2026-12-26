// Builds the show of the day. Pure functions: same date + same data = same show for everyone.
import { CONFIG, FAMILIES } from './config.js';
import { rng } from './rng.js';
import { assertClean } from './guard.js';

const DAY = 86400000;
export const utcDate = (ms = Date.now()) => new Date(ms).toISOString().slice(0, 10);
export const dayIndex = (date) => Math.round((Date.parse(date + 'T00:00:00Z') - Date.parse(CONFIG.firstShow + 'T00:00:00Z')) / DAY);
export const msToNextShow = (ms = Date.now()) => DAY - (ms % DAY);

// Deals `count` cards a day from a shuffled deck, so an answer does not come back before the deck is used up.
function deal(pool, count, day, salt) {
  const daysPerDeck = Math.max(1, Math.floor(pool.length / count));
  const deckNumber = Math.floor(day / daysPerDeck);
  const deck = rng(`${salt}:${deckNumber}`).shuffle(pool);
  const at = (((day % daysPerDeck) + daysPerDeck) % daysPerDeck) * count;
  return deck.slice(at, at + count);
}

const byCode = (list) => list.map((c) => c.code).sort();
const known = (c) => c.level <= 2;

function revealRound(countries, day, r) {
  const { cols, rows } = CONFIG.reveal;
  const pool = countries.filter((c) => !c.twin);
  const codes = [
    ...deal(byCode(pool.filter((c) => c.level === 1)), 2, day, 'reveal1'),
    ...deal(byCode(pool.filter((c) => c.level === 2)), 1, day, 'reveal2'),
  ];
  const tiles = [...Array(cols * rows).keys()];
  return codes.map((code) => ({ code, tiles: r.shuffle(tiles) }));
}

function equationRound(countries, day, r) {
  const pool = countries.filter((c) => known(c) && c.colors !== null);
  const value = Object.fromEntries(pool.map((c) => [c.code, c.colors]));
  const flags = deal(byCode(pool), 8, day, 'equation');
  // Multiplication always comes first, so reading left to right gives the right answer too.
  const shapes = [['+'], r.pick([['×'], ['+', '+']]), r.pick([['×', '+'], ['×', '−']])];
  let used = 0;
  const total = (codes, ops) => codes.slice(1).reduce((sum, code, i) =>
    ops[i] === '×' ? sum * value[code] : ops[i] === '−' ? sum - value[code] : sum + value[code], value[codes[0]]);
  return shapes.map((shape) => {
    const codes = flags.slice(used, (used += shape.length + 1));
    // No zero or negative answers: subtract only when something is left.
    const ops = total(codes, shape) > 0 ? shape : shape.map((op) => (op === '−' ? '+' : op));
    const answer = total(codes, ops);
    return { codes, ops, answer, choices: choices(answer, r) };
  });
}

function choices(answer, r) {
  const first = answer - r.int(0, Math.min(3, answer - 1));
  return [0, 1, 2, 3].map((i) => first + i);
}

const spellable = (c) => /^[A-Za-z ]+$/.test(c.name) && c.name.length >= 4 && c.name.length <= 14 &&
  c.name.split(' ').every((w) => w.length <= 9);

function lettersRound(countries, day, r, taken) {
  const pool = countries.filter((c) => spellable(c) && !taken.has(c.code));
  const codes = [
    ...deal(byCode(pool.filter((c) => c.level === 1)), 2, day, 'letters1'),
    ...deal(byCode(pool.filter((c) => c.level === 2)), 1, day, 'letters2'),
  ];
  const name = Object.fromEntries(countries.map((c) => [c.code, c.name]));
  return codes.map((code, i) => {
    const word = name[code].toUpperCase();
    const spots = [...word].map((ch, k) => (ch === ' ' ? -1 : k)).filter((k) => k >= 0);
    const count = Math.min(5, Math.max(2, Math.round(spots.length * [0.35, 0.45, 0.5][i])));
    const missing = r.shuffle(spots).slice(0, count).sort((a, b) => a - b);
    const bank = missing.map((k) => word[k]);
    const others = r.shuffle([...'ABCDEFGHIJKLMNOPRSTUVWYZ'].filter((l) => !bank.includes(l)));
    while (bank.length < CONFIG.letters.bank) bank.push(others.pop());
    return { code, missing, bank: r.shuffle(bank) };
  });
}

// A pair is fair only if both sources give the same winner, by a clear margin.
export function fairPair(a, b, min, max = Infinity) {
  const ratios = ['cia', 'wikipedia'].map((s) => a.area[s] / b.area[s]);
  const up = ratios.every((x) => x >= min && x <= max);
  const down = ratios.every((x) => 1 / x >= min && 1 / x <= max);
  return up || down;
}

function biggerRound(countries, r, taken) {
  let pool = r.shuffle(countries.filter((c) => known(c) && c.area.ok && !taken.has(c.code)).sort((a, b) => (a.code < b.code ? -1 : 1)));
  // From an easy gap to a tight one.
  const gaps = [[3, 9], [2.3, 6], [1.8, 4], [1.5, 2.8], [CONFIG.bigger.minRatio, 2.1]];
  return gaps.slice(0, CONFIG.bigger.questions).map(([min, max]) => {
    for (const a of pool) {
      const b = pool.find((c) => c !== a && fairPair(a, c, min, max));
      if (!b) continue;
      pool = pool.filter((c) => c !== a && c !== b);
      return { codes: [a.code, b.code], answer: a.area.cia > b.area.cia ? a.code : b.code };
    }
    throw new Error('No fair pair found');
  });
}

function playerRound(players, day) {
  const ids = (level) => players.filter((p) => p.level === level).map((p) => p.id).sort();
  const nation = Object.fromEntries(players.map((p) => [p.id, p.nation]));
  return [...deal(ids(1), 2, day, 'player1'), ...deal(ids(2), 1, day, 'player2')].map((id) => ({ id, code: nation[id] }));
}

// data: { players, nations } from players.json; nations are football teams that are not countries of their own (England...).
export function buildShow(date, countries, excluded, { players, nations }) {
  const day = dayIndex(date);
  const r = rng('kikvsgrip:' + date);
  const families = r.shuffle(FAMILIES).slice(0, CONFIG.roundsPerShow);
  // Built in a fixed order. A country whose flag must be recognised in one round is not shown with its name in another.
  const made = {};
  if (families.includes('reveal')) made.reveal = revealRound(countries, day, r);
  const taken = new Set((made.reveal ?? []).map((q) => q.code));
  if (families.includes('letters')) made.letters = lettersRound(countries, day, r, taken);
  (made.letters ?? []).forEach((q) => taken.add(q.code));
  if (families.includes('equation')) made.equation = equationRound(countries, day, r);
  if (families.includes('bigger')) made.bigger = biggerRound(countries, r, taken);
  if (families.includes('player')) made.player = playerRound(players, day);
  const rounds = families.map((family) => ({ family, questions: made[family] }));
  check(rounds, countries, excluded, { players, nations });
  return { date, number: day + 1, rounds };
}

// The games of the menu: one of each family a day, the same for everyone, with other answers than the show of the day.
export function buildExtras(show, countries, excluded, { players, nations }) {
  const day = dayIndex(show.date);
  const r = (family) => rng(`extra:${family}:${show.date}`);
  const inShow = (family) => show.rounds.filter((x) => x.family === family).flatMap((x) => x.questions);
  // Other decks than the show's; if a card is already used today, look in the next deck.
  const fresh = (make, isTaken) => {
    for (let k = 1; k < 200; k++) {
      const questions = make(day + k * 100000);
      if (!questions.some(isTaken)) return questions;
    }
    throw new Error('No fresh questions found');
  };
  const taken = new Set(['reveal', 'letters', 'bigger'].flatMap(inShow).flatMap((q) => q.codes ?? [q.code]));
  const use = (questions) => { questions.forEach((q) => (q.codes ?? [q.code]).forEach((c) => taken.add(c))); return questions; };
  const sums = new Set(inShow('equation').flatMap((q) => q.codes)), ids = new Set(inShow('player').map((q) => q.id));
  const made = {
    reveal: use(fresh((d) => revealRound(countries, d, r('reveal')), (q) => taken.has(q.code))),
    letters: use(lettersRound(countries, day + 100000, r('letters'), taken)),
    bigger: use(biggerRound(countries, r('bigger'), taken)),
    equation: fresh((d) => equationRound(countries, d, r('equation')), (q) => q.codes.every((c) => sums.has(c))),
    player: fresh((d) => playerRound(players, d), (q) => ids.has(q.id)),
  };
  const rounds = FAMILIES.map((family) => ({ family, questions: made[family] }));
  check(rounds, countries, excluded, { players, nations });
  return rounds;
}

function check(rounds, countries, excluded, { players, nations }) {
  // Last line of defence: every country is known to the game and none is excluded, by code or by name.
  const names = new Map([...countries.map((c) => [c.code, c.name]), ...Object.entries(nations)]);
  const codes = rounds.flatMap((x) => x.questions.flatMap((q) => q.codes ?? [q.code]));
  codes.forEach((c) => { if (!names.has(c)) throw new Error(`Unknown country "${c}"`); });
  const shown = rounds.filter((x) => x.family === 'player').flatMap((x) => x.questions.map((q) => players.find((p) => p.id === q.id)));
  assertClean({ codes, names: codes.map((c) => names.get(c)), players: shown }, excluded);
}
