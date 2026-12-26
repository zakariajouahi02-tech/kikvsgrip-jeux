// Brings together what was played on two devices. Pure functions.
// base = what this browser and the server last agreed on (null the first time).
import { addMarks } from './storage.js';

const DAY = 86400000;
const at = (date) => Date.parse(date + 'T00:00:00Z') / DAY;
const minus = (a, b) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((f) => [f, [0, 1].map((i) => (a[f]?.[i] ?? 0) - (b[f]?.[i] ?? 0))]));
const plus = (a, b) => Object.fromEntries(Object.entries(minus(a, minus({}, b))).filter(([, [, asked]]) => asked > 0));
const NONE = { shows: 0, points: 0, best: 0, streak: 0, games: {} };

// The longest run that ends on the last day played, knowing both streaks and every day of the last month.
function streakOf(days, streaks) {
  const last = [...Object.keys(days), ...streaks.map((s) => s.last)].filter(Boolean).sort().at(-1) ?? null;
  if (!last) return { count: 0, last: null };
  let count = 0;
  const has = (n) => days[new Date(n * DAY).toISOString().slice(0, 10)];
  for (let n = at(last), run = 0; ; n--, run++) {
    for (const s of streaks) if (s.last && at(s.last) === n) count = Math.max(count, run + s.count);
    if (!has(n)) return { count: Math.max(count, run), last };
  }
}

export function merge(local, remote, base) {
  if (!remote) return local;
  const lt = local.total ?? NONE, rt = remote.total ?? NONE, bt = base?.total ?? NONE;
  // What was played here since the last time...
  let shows = lt.shows - bt.shows, points = lt.points - bt.points, games = minus(lt.games, bt.games);
  const drop = (family, marks) => { if (marks) games = minus(games, addMarks({}, family, marks)); };
  // ...without what the other device has already counted: one try a day, the first one saved is kept.
  for (const [date, day] of Object.entries(local.days)) {
    if (!remote.days[date] || base?.days[date]) continue;
    shows -= 1; points -= day.score;
    day.rounds?.forEach((r) => drop(r.family, r.marks));
  }
  for (const [date, day] of Object.entries(local.duels ?? {})) if (remote.duels?.[date] && !base?.duels?.[date]) day.rounds.forEach((r) => drop(r.family, r.marks));
  const sameDay = local.extra && remote.extra && local.extra.date === remote.extra.date;
  if (sameDay) for (const [family, x] of Object.entries(local.extra.done)) {
    if (remote.extra.done[family] && !(base?.extra?.date === local.extra.date && base.extra.done[family])) drop(family, x.marks);
  }

  const days = { ...local.days, ...remote.days };
  const streak = streakOf(days, [local.streak, remote.streak]);
  const oldest = streak.last ? at(streak.last) - 30 : 0;
  for (const date of Object.keys(days)) if (at(date) < oldest) delete days[date];
  const duels = { ...local.duels, ...remote.duels };
  const extra = sameDay
    ? { ...local.extra, done: { ...local.extra.done, ...remote.extra.done }, progress: Object.fromEntries(Object.entries(local.extra.progress ?? {}).filter(([f]) => !remote.extra.done[f])) }
    : [local.extra, remote.extra].filter(Boolean).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  // A setting changed here wins, otherwise the one of the account.
  const pick = (key) => (local[key] !== undefined && local[key] !== base?.[key] ? local[key] : remote[key] ?? local[key]);
  const out = {
    ...remote, ...local, days, streak, duels, extra, theme: pick('theme'), motion: pick('motion'),
    sent: [...new Set([...(remote.sent ?? []), ...(local.sent ?? [])])].slice(-20),
    progress: [local.progress, remote.progress].find((p) => p && !days[p.date]) ?? null,
    duel: [local.duel, remote.duel].find((d) => d && !days[d.date] && !duels[d.date]) ?? null,
    total: {
      shows: rt.shows + shows, points: rt.points + points, games: plus(rt.games, games),
      best: Math.max(rt.best, lt.best), streak: Math.max(rt.streak, lt.streak, streak.count),
    },
  };
  return JSON.parse(JSON.stringify(out)); // no shared pieces, no undefined
}
