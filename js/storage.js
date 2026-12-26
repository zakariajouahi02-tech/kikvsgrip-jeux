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
    if (s && typeof s === 'object' && s.days) return { streak: { count: 0, last: null }, progress: null, ...s };
  } catch { /* damaged save: start again */ }
  return { days: {}, streak: { count: 0, last: null }, progress: null };
}

export function save(state) {
  memory = JSON.stringify(state);
  try { localStorage.setItem(KEY, memory); } catch { /* private mode */ }
}

export function finishDay(state, date, result) {
  if (state.days[date]) return state;
  const s = state.streak;
  const count = s.last === shift(date, -1) ? s.count + 1 : 1;
  const oldest = shift(date, -30);
  const days = Object.fromEntries(Object.entries({ ...state.days, [date]: result }).filter(([d]) => d >= oldest));
  return { ...state, days, streak: { count, last: date }, progress: null };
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
