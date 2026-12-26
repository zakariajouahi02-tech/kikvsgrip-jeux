// Everything stays in this browser. Nothing is sent anywhere.
const KEY = 'kikvsgrip.v1';
const DAY = 86400000;
const shift = (date, days) => new Date(Date.parse(date + 'T00:00:00Z') + days * DAY).toISOString().slice(0, 10);
let memory = null; // used when the browser blocks localStorage

export function load() {
  let raw = memory;
  try { raw = localStorage.getItem(KEY) ?? memory; } catch { /* private mode */ }
  try {
    const s = JSON.parse(raw);
    if (s && typeof s === 'object' && s.days) {
      const state = { streak: { count: 0, last: null }, progress: null, ...s };
      return { ...state, total: state.total ?? totalOf(state) };
    }
  } catch { /* damaged save: start again */ }
  return { days: {}, streak: { count: 0, last: null }, progress: null, total: totalOf({ days: {} }) };
}

// Everything the player ever did in this browser, erased.
export function erase() {
  memory = null;
  read = 0;
  try { localStorage.removeItem(KEY); localStorage.removeItem(READ); } catch { /* private mode */ }
  return load();
}

// All-time numbers. Only the last 30 days are kept in detail, so these are added up as the player goes.
export function addMarks(games, family, marks) {
  const [good, all] = games[family] ?? [0, 0];
  return { ...games, [family]: [good + marks.filter(Boolean).length, all + marks.length] };
}
const addDay = (total, day, streak) => ({
  shows: total.shows + 1,
  points: total.points + day.score,
  best: Math.max(total.best, day.score),
  streak: Math.max(total.streak, streak),
  games: day.rounds?.reduce((g, r) => addMarks(g, r.family, r.marks), total.games) ?? total.games,
});
// For players who started before these numbers existed: counted from what their browser still has.
function totalOf({ days, streak, extra }) {
  let total = { shows: 0, points: 0, best: 0, streak: streak?.count ?? 0, games: {} }, run = 0;
  for (const date of Object.keys(days).sort()) {
    run = days[shift(date, -1)] ? run + 1 : 1;
    total = addDay(total, days[date], run);
  }
  for (const [family, { marks }] of Object.entries(extra?.done ?? {})) if (marks) total.games = addMarks(total.games, family, marks);
  return total;
}

// The word about cookies at the first launch: which version of it the player has read (0: none).
const READ = 'kikvsgrip.notice';
let read = 0;
export function noticeRead() {
  try { return Number(localStorage.getItem(READ)) || read; } catch { return read; }
}
export function readNotice(version) {
  read = version;
  try { localStorage.setItem(READ, version); } catch { /* private mode */ }
}

export function save(state) {
  memory = JSON.stringify(state);
  try { localStorage.setItem(KEY, memory); } catch { /* private mode */ }
}

// A show from another day, played because a friend sent it: it counts in the numbers of each game,
// but not in the week, the streak or the shows of the day.
export function finishDuel(state, date, result, today, keepDays) {
  const oldest = shift(today, -keepDays);
  const duels = Object.fromEntries(Object.entries({ ...state.duels, [date]: result }).filter(([d]) => d >= oldest));
  const games = result.rounds.reduce((g, r) => addMarks(g, r.family, r.marks), state.total.games);
  return { ...state, duels, duel: null, total: { ...state.total, games } };
}

export function finishDay(state, date, result) {
  if (state.days[date]) return { ...state, progress: null }; // already saved, maybe by another device
  const s = state.streak;
  const count = s.last === shift(date, -1) ? s.count + 1 : 1;
  const oldest = shift(date, -30);
  const days = Object.fromEntries(Object.entries({ ...state.days, [date]: result }).filter(([d]) => d >= oldest));
  return { ...state, days, streak: { count, last: date }, progress: null, total: addDay(state.total ?? totalOf(state), result, count) };
}

// The streak is still alive if the last show played is today's or yesterday's.
export const streakOn = (state, date) =>
  [date, shift(date, -1)].includes(state.streak.last) ? state.streak.count : 0;

// Monday to Sunday (UTC).
export function weekOf(state, date) {
  const monday = shift(date, -((new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7));
  const days = [...Array(7).keys()].map((i) => {
    const d = shift(monday, i);
    return { date: d, score: state.days[d]?.score ?? null, today: d === date, future: d > date };
  });
  return { days, total: days.reduce((a, d) => a + (d.score ?? 0), 0) };
}
